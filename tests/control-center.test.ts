import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {test} from 'node:test';
import {buildAuditDiff} from '../lib/admin';
import {db,get} from '../lib/db';
import {calculateWarehousePreview,emptyLayout,newPosition,type Layout} from '../lib/space-shared';

const origin=process.env.TEST_APP_URL??'http://localhost:3000';
const tag='cc-'+randomBytes(4).toString('hex');
const headers={'content-type':'application/json',origin};

async function api(route:string,body?:unknown,cookie?:string) {
  return fetch(origin+'/api/'+route,{
    method:body===undefined?'GET':'POST',
    headers:{...headers,...(cookie?{cookie}:{})},
    body:body===undefined?undefined:JSON.stringify(body),
  });
}

async function createAccount(name:string,role:string) {
  const email=`${tag}-${name}@example.invalid`;
  const password=randomBytes(16).toString('hex');
  const res=await api('register',{name,email,password});
  assert.equal(res.status,200,await res.clone().text());
  const cookie=res.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const user=await db.user.update({where:{email},data:{role}});
  return {...user,cookie};
}

test('buildAuditDiff and calculateWarehousePreview produce accurate diffs and totals',()=>{
  const diff=buildAuditDiff('product',{price:4999,salePrice:null,stock:10,published:true},{price:5499,salePrice:4999,stock:25,published:true});
  assert.ok(diff.summary.includes('Price updated from ₹4,999 to ₹5,499'));
  assert.ok(diff.summary.includes('Stock updated from 10 to 25'));
  assert.equal(diff.changes.length,3);

  const preview=calculateWarehousePreview({
    dailyRate:150,
    monthlyRate:3600,
    billing:'daily',
    duration:10,
    unitCount:2,
    addonsTotal:250,
    handling:200,
    discountPercent:10,
    taxPercent:18,
    depositPercent:30,
  });
  // base: 150*10*2 = 3000 + addons 250 + handling 200 = 3450; 10% disc = 345 -> subtotal 3105; 18% tax = 558.9 -> total 3663.9
  assert.equal(preview.baseAmount,3000);
  assert.equal(preview.discountAmount,345);
  assert.equal(preview.subtotal,3105);
  assert.equal(preview.taxAmount,558.9);
  assert.equal(preview.total,3663.9);
  assert.equal(preview.depositAmount,1099.17);
});

test('Control Center patch mutations, warehouse unit overrides, RBAC and audit diffs work end-to-end',async()=>{
  const admin=await createAccount('admin','super-admin');
  const contentMgr=await createAccount('content','content-manager');
  const support=await createAccount('support','support-agent');

  const productKey=`${tag}-prod`;
  const serviceKey=`${tag}-svc`;
  const warehouseKey=`${tag}-wh`;

  try {
    // 1. Create product & service
    const prodCreate=await api('admin/product',{
      key:productKey,
      data:{
        title:'Control Center Carton',
        sku:`SKU-${tag}`,
        category:'Packaging',
        priceType:'fixed',
        price:4999,
        salePrice:null,
        stock:12,
        checkout:true,
        quotes:true,
        published:true,
        description:'Heavy duty corrugated boxes',
        variants:[{key:'std',title:'Standard Pack',sku:`SKU-${tag}-STD`,stock:12,price:4999}],
      },
    },admin.cookie);
    assert.equal(prodCreate.status,200,await prodCreate.clone().text());

    const svcCreate=await api('admin/service',{
      key:serviceKey,
      data:{
        title:'Control Center Listing Service',
        group:'marketplace-management',
        description:'Catalog setup and optimization',
        priceType:'starting',
        price:2999,
        published:true,
      },
    },admin.cookie);
    assert.equal(svcCreate.status,200,await svcCreate.clone().text());

    // 2. Patch product inline (preserves description & variants) + reject salePrice > price
    const badPatch=await api('admin/product',{key:productKey,patch:true,data:{salePrice:7500}},admin.cookie);
    assert.equal(badPatch.status,422);

    const goodPatch=await api('admin/product',{key:productKey,patch:true,data:{price:5499,stock:25}},admin.cookie);
    assert.equal(goodPatch.status,200,await goodPatch.clone().text());
    const savedProd=await get('product',productKey);
    assert.equal(savedProd?.price,5499);
    assert.equal(savedProd?.stock,25);
    assert.equal(savedProd?.description,'Heavy duty corrugated boxes');
    assert.equal(savedProd?.variants?.length,1);

    // Verify human-readable audit log entry was written
    const audits=await db.entry.findMany({where:{kind:'audit'}});
    const matchingAudit=audits.find(a=>(a.data as any)?.reference===productKey&&(a.data as any)?.action==='update');
    assert.ok(matchingAudit);
    assert.ok(String((matchingAudit.data as any).summary).includes('Price updated from ₹4,999 to ₹5,499'));

    // 3. Create mapped warehouse + publish unit layout + test /units override
    const whRes=await api('admin/warehouse',{
      key:warehouseKey,
      data:{
        title:'Control Center Hub',
        address:'Ranchi Industrial Area',
        description:'Test hub',
        open:true,
        published:true,
        terms:'Standard SLA terms',
        restrictions:'No hazardous goods',
        arrival:'Dock 1',
        tax:18,
        depositPercent:30,
        units:[{key:'pallet',title:'Pallet Bay',capacity:20,rate:120}],
      },
    },admin.cookie);
    assert.equal(whRes.status,200,await whRes.clone().text());

    const layout:Layout={
      ...emptyLayout,
      units:[{...newPosition('A-01',60,60,'pallet'),zone:'Zone A',daily:120,monthly:3200,capacity:10,state:'open'}],
    };
    const draftRes=await api(`warehouses/${warehouseKey}/layout`,{action:'draft',revision:0,layout},admin.cookie);
    assert.equal(draftRes.status,200,await draftRes.clone().text());
    const pubRes=await api(`warehouses/${warehouseKey}/layout`,{action:'publish',revision:1,layout},admin.cookie);
    assert.equal(pubRes.status,200,await pubRes.clone().text());

    const unitOverride=await api(`warehouses/${warehouseKey}/units`,{
      updates:[{code:'A-01',daily:165,monthly:4100,capacity:14,state:'maintenance'}],
      publish:true,
    },admin.cookie);
    assert.equal(unitOverride.status,200,await unitOverride.clone().text());
    const overrideJson=await unitOverride.json();
    assert.ok(String(overrideJson.summary).includes('A-01: Daily ₹120 → ₹165'));

    const storedPos=await db.storagePosition.findUnique({where:{warehouse_code:{warehouse:warehouseKey,code:'A-01'}}});
    assert.equal((storedPos?.details as any)?.daily,165);
    assert.equal((storedPos?.details as any)?.state,'maintenance');

    // 4. RBAC permission enforcement
    assert.equal((await api('admin/product',{key:productKey,patch:true,data:{price:6000}},support.cookie)).status,403);
    assert.equal((await api(`warehouses/${warehouseKey}/units`,{updates:[{code:'A-01',daily:99}]},contentMgr.cookie)).status,403);
    const contentSvc=await api('admin/service',{key:serviceKey,patch:true,data:{price:3499}},contentMgr.cookie);
    assert.equal(contentSvc.status,200,await contentSvc.clone().text());
  } finally {
    await db.storagePosition.deleteMany({where:{warehouse:warehouseKey}});
    await db.warehouseLayoutVersion.deleteMany({where:{warehouse:warehouseKey}});
    await db.warehouseLayout.deleteMany({where:{warehouse:warehouseKey}});
    await db.entry.deleteMany({where:{kind:{in:['product','service','warehouse']},key:{in:[productKey,serviceKey,warehouseKey]}}});
    if(admin.email)await db.entry.deleteMany({where:{kind:'audit',data:{path:['actor'],equals:admin.email}}});
    if(contentMgr.email)await db.entry.deleteMany({where:{kind:'audit',data:{path:['actor'],equals:contentMgr.email}}});
    const emails=[admin.email,contentMgr.email,support.email].filter((e):e is string=>Boolean(e));
    if(emails.length)await db.user.deleteMany({where:{email:{in:emails}}});
  }
});
