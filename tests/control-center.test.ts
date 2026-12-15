import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {test} from 'node:test';
import {buildAuditDiff,schemas} from '@backend/admin/admin';
import {db,get} from '@backend/db/db';
import {PRODUCT_GALLERY_MEDIA,PRODUCT_MEDIA_KEYS} from '@shared/media-manifest';
import {EXTENDED_CATALOG_PRODUCTS} from '@shared/product-catalog-seed';
import {services} from '@shared/seed-data';
import {calculateWarehousePreview,emptyLayout,newPosition,standardAddons,type Layout} from '@shared/space-shared';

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

test('schemas accept media arrays, nullable optional prices, empty dates/redirects, and mapped warehouses without units',()=>{
  for(const raw of EXTENDED_CATALOG_PRODUCTS){
    const {photoTheme:_t,packBadge:_b,dimensionSpec:_d,...rest}=raw;
    const gallery=PRODUCT_GALLERY_MEDIA[raw.key]??[];
    const hydrated={
      ...rest,
      thumbnailMedia:PRODUCT_MEDIA_KEYS[raw.key],
      media:gallery.map(g=>g.mediaKey),
      images:gallery.map(({url,alt,label})=>({url,alt,label})),
      scheduledAt:'',
      scheduledPrice:null,
      variants:(rest as {variants?:Record<string,unknown>[]}).variants?.map(v=>({...v,imageMedia:''})),
    };
    assert.equal(schemas.product.safeParse(hydrated).success,true,`product schema failed for ${raw.key}`);
  }

  for(const svc of services){
    assert.equal(
      schemas.service.safeParse({...svc,media:[svc.fallbackMedia],price:(svc as {price?:number|null}).price??null}).success,
      true,
      `service schema failed for ${svc.key}`,
    );
  }

  assert.equal(
    schemas.warehouse.safeParse({
      title:'Mapped Warehouse Hub',
      description:'Mapped facility without legacy units array',
      open:true,
      published:true,
      address:'Plot 14, Kokar Industrial Area',
      terms:'Standard SLA terms',
      restrictions:'Non-hazardous packaged inventory only',
      arrival:'Gate 1 with QR pass',
      tax:18,
      handling:null,
      inboundRate:null,
      skuRate:null,
      depositPercent:30,
      galleryMedia:['unique-warehouse-ranchi-hub'],
      media:['unique-warehouse-ranchi-hub'],
      addons:[...standardAddons],
    }).success,
    true,
  );

  for(const [kind,sample] of [
    ['blog',{title:'Blog title',body:'Body copy',media:['stock-growth']}],
    ['testimonial',{title:'Jane Doe',company:'Acme D2C',rating:5,quote:'Great fulfillment.',media:['stock-growth']}],
    ['category',{title:'Fulfillment',media:['stock-fulfillment']}],
    ['faq',{title:'How long does onboarding take?',answer:'48 hours.',media:['stock-support']}],
    ['legal',{title:'Privacy Policy',body:'Terms body.',media:['stock-compliance']}],
    ['seo',{seoTitle:'SEO Title',seoDescription:'Meta desc',redirect:'',media:['stock-growth']}],
    ['coupon',{type:'percent',value:10,minimum:0,applies:'all',expires:'',published:true}],
    ['coupon',{type:'fixed',value:500,expires:null,published:false}],
  ] as const){
    assert.equal(schemas[kind].safeParse(sample).success,true,`schema failed for ${kind}`);
  }
});

test('Control Center patch mutations, warehouse unit overrides, RBAC and audit diffs work end-to-end',async()=>{
  const admin=await createAccount('admin','super-admin');
  const contentMgr=await createAccount('content','content-manager');
  const support=await createAccount('support','support-agent');

  const productKey=`${tag}-prod`;
  const productMediaKey=`${tag}-prod-media`;
  const serviceKey=`${tag}-svc`;
  const warehouseKey=`${tag}-wh`;
  const mappedWarehouseKey=`${tag}-wh-mapped`;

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

    // Product with seeded-style media array + thumbnailMedia + images (regression for 422 "expected string, received array")
    const seededGallery=[{url:'/stock/brand.webp',alt:'Carton view',label:'Front'}];
    const prodWithMediaArr=await api('admin/product',{
      key:productMediaKey,
      data:{
        title:'Seeded Style Carton Pack',
        sku:`SKU-${tag}-M`,
        category:'Packaging Supplies',
        priceType:'fixed',
        price:1499,
        salePrice:null,
        stock:50,
        checkout:true,
        quotes:true,
        published:true,
        description:'Seeded-style product with gallery media array',
        thumbnailMedia:'unique-product-cartons-main',
        media:['unique-product-cartons-main','unique-product-cartons-side'],
        images:seededGallery,
      },
    },admin.cookie);
    assert.equal(prodWithMediaArr.status,200,await prodWithMediaArr.clone().text());

    const mediaArrPatch=await api('admin/product',{key:productMediaKey,patch:true,data:{price:1999,stock:120}},admin.cookie);
    assert.equal(mediaArrPatch.status,200,await mediaArrPatch.clone().text());
    const patchedMediaProd=await get('product',productMediaKey);
    assert.equal(patchedMediaProd?.price,1999);
    assert.equal(patchedMediaProd?.stock,120);
    assert.deepEqual(patchedMediaProd?.media,['unique-product-cartons-main','unique-product-cartons-side']);
    assert.equal(patchedMediaProd?.thumbnailMedia,'unique-product-cartons-main');

    const svcCreate=await api('admin/service',{
      key:serviceKey,
      data:{
        title:'Control Center Listing Service',
        group:'marketplace-management',
        description:'Catalog setup and optimization',
        priceType:'quote',
        price:null,
        media:['unique-service-amazon'],
        published:true,
      },
    },admin.cookie);
    assert.equal(svcCreate.status,200,await svcCreate.clone().text());

    const svcMediaPatch=await api('admin/service',{key:serviceKey,patch:true,data:{priceType:'starting',price:4999}},admin.cookie);
    assert.equal(svcMediaPatch.status,200,await svcMediaPatch.clone().text());
    const patchedMediaSvc=await get('service',serviceKey);
    assert.equal(patchedMediaSvc?.price,4999);
    assert.deepEqual(patchedMediaSvc?.media,['unique-service-amazon']);

    // Mapped warehouse without legacy units array + galleryMedia array
    const mappedWhCreate=await api('admin/warehouse',{
      key:mappedWarehouseKey,
      data:{
        title:'Mapped Regression Hub',
        address:'Ranchi Hub Sector 2',
        description:'Mapped facility without units array',
        open:true,
        published:true,
        terms:'Standard terms',
        restrictions:'Non-hazardous only',
        arrival:'Dock 1 with QR pass',
        tax:18,
        handling:200,
        depositPercent:30,
        galleryMedia:['unique-warehouse-ranchi-hub'],
      },
    },admin.cookie);
    assert.equal(mappedWhCreate.status,200,await mappedWhCreate.clone().text());
    const mappedWhPatch=await api('admin/warehouse',{key:mappedWarehouseKey,patch:true,data:{handling:350}},admin.cookie);
    assert.equal(mappedWhPatch.status,200,await mappedWhPatch.clone().text());
    const patchedMappedWh=await get('warehouse',mappedWarehouseKey);
    assert.equal(patchedMappedWh?.handling,350);
    assert.deepEqual(patchedMappedWh?.galleryMedia,['unique-warehouse-ranchi-hub']);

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
    await db.storagePosition.deleteMany({where:{warehouse:{in:[warehouseKey,mappedWarehouseKey]}}});
    await db.warehouseLayoutVersion.deleteMany({where:{warehouse:{in:[warehouseKey,mappedWarehouseKey]}}});
    await db.warehouseLayout.deleteMany({where:{warehouse:{in:[warehouseKey,mappedWarehouseKey]}}});
    await db.entry.deleteMany({where:{kind:{in:['product','service','warehouse']},key:{in:[productKey,productMediaKey,serviceKey,warehouseKey,mappedWarehouseKey]}}});
    if(admin.email)await db.entry.deleteMany({where:{kind:'audit',data:{path:['actor'],equals:admin.email}}});
    if(contentMgr.email)await db.entry.deleteMany({where:{kind:'audit',data:{path:['actor'],equals:contentMgr.email}}});
    const emails=[admin.email,contentMgr.email,support.email].filter((e):e is string=>Boolean(e));
    if(emails.length)await db.user.deleteMany({where:{email:{in:emails}}});
  }
});
