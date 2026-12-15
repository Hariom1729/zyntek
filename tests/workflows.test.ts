import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes,createHmac} from 'node:crypto';
import {db,get,list,save} from '@backend/db/db';
import {getSiteConfig} from '@backend/admin/site-config';
import {applyRefundUpdate,dayInIndia,openCheckout,quoteBooking,quoteCart,quoteToken,refundPayment} from '@backend/commerce/commerce';
import {handle} from '@backend/api/api';
import {analytics} from '@backend/admin/admin';
const origin=process.env.TEST_APP_URL??'http://localhost:3000';
const tag='check-'+randomBytes(5).toString('hex');
const json={'content-type':'application/json',origin};
const identity=new Set<string>();
const references=new Set<string>();
const scope=new Set<string>();
const captured=new Set<string>();
const timer=(days:number)=>dayInIndia(new Date(Date.now()+days*86400_000));
async function api(route:string,body?:unknown,cookie?:string) {
  return fetch(origin+'/api/'+route,{method:body===undefined?'GET':'POST',headers:{...json,...(cookie?{cookie}:{})},
    body:body===undefined?undefined:JSON.stringify(body)});
}
async function account(name:string,role='customer') {
  const email=tag+'-'+name+'@example.invalid';
  const password=randomBytes(18).toString('hex');
  identity.add(email);
  const result=await api('register',{name,email,password});
  assert.equal(result.status,200,await result.clone().text());
  const cookie=result.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const record=await db.user.update({where:{email},data:{role}});
  return {...record,cookie};
}
async function admin(cookie:string,type:string,key:string,data:unknown) {
  scope.add(key);
  const result=await api('admin/'+type,{key,data},cookie);
  assert.equal(result.status,200,await result.clone().text());
  return result.json();
}
test('ZYNTEK operational workflows against PostgreSQL and the running app',async t=>{
  const initialFetch=globalThis.fetch;
  const provider={RAZORPAY_MODE:'test',RAZORPAY_KEY_ID:'rzp_test_unit_workflows',RAZORPAY_KEY_SECRET:randomBytes(32).toString('hex'),RAZORPAY_WEBHOOK_SECRET:randomBytes(32).toString('hex')};
  Object.assign(process.env,provider);
  let nextProvider=0;
  const refundRequests=new Map<string,Record<string,any>>();
  globalThis.fetch=(...args)=>{
    if(String(args[0])==='https://api.razorpay.com/v1/orders') return Promise.resolve(Response.json({id:'order_fixture'+tag.replace('-','')+(++nextProvider)}));
    const path=String(args[0]);
    if(path.startsWith('https://api.razorpay.com/v1/payments/')&&path.endsWith('/refund')) {
      const key=new Headers(args[1]?.headers).get('x-refund-idempotency');
      assert.ok(key);
      const refund={id:'rfnd_'+tag.replace('-','')+refundRequests.size,payment_id:path.split('/').at(-2),status:'pending',...JSON.parse(String(args[1]?.body))};
      refundRequests.set(key,refund);
      scope.add(refund.id);
      return Promise.resolve(Response.json(refund));
    }
    return initialFetch(...args);
  };
  const paid=async (order:{order:string;amount:number},label:string)=>{
    const id='pay_'+tag.replace('-','')+label;
    captured.add(id);
    const raw=JSON.stringify({event:'payment.captured',payload:{payment:{entity:{id,amount:order.amount,order_id:order.order,currency:'INR',status:'captured'}}}});
    const signature=createHmac('sha256',provider.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex');
    const endpoint=(sign:string)=>handle(new Request(origin+'/api/webhook/razorpay',{method:'POST',headers:{'x-razorpay-signature':sign,'x-razorpay-event-id':'event-'+id},body:raw}),['webhook','razorpay']);
    const invalid=await endpoint('0'.repeat(64));assert.equal(invalid.status,400);
    const [first,second]=await Promise.all([endpoint(signature),endpoint(signature)]);
    assert.equal(first.status,200,await first.clone().text());assert.equal(second.status,200,await second.clone().text());
    const payment=await get('payment',id);
    assert.ok(payment?.receipt);
    scope.add(payment.receipt);
    return payment;
  };
  try {
    const [owner,first,second]=await Promise.all([account('owner','super-admin'),account('seller'),account('other')]);
    const productKey=tag+'-product', warehouseKey=tag+'-warehouse', slotKey=tag+'-slot';
    const product={title:'Workflow test carton',sku:tag,category:'Test packaging',description:'Disposable acceptance fixture.',priceType:'fixed',
      price:100,stock:5,checkout:true,quotes:true,published:true,featured:false};
    await t.test('admin publishes and reprices products, preserving captured receipt prices',async()=>{
      await admin(owner.cookie,'product',productKey,product);
      const published=await fetch(origin+'/products/'+productKey);
      assert.equal(published.status,200);
      assert.match(await published.text(),/100\.00/);
      const input={items:[{product:productKey,quantity:1}],address:'Test delivery address'};
      const quote=await quoteCart(db,input);
      const order=await openCheckout('order',first.id,input,quoteToken(quote));references.add(order.reference);scope.add(order.order);
      await paid(order,'product');
      await admin(owner.cookie,'product',productKey,{...product,price:125,stock:4});
      const liveCfg=await getSiteConfig();
      const expectedRepricedTotal=12500+Math.round(12500*liveCfg.tax.defaultProductGstPct/100);
      assert.equal((await quoteCart(db,input)).amount,expectedRepricedTotal);
      assert.equal((await get('order',order.reference))?.items[0].unitPrice,10000);
      assert.equal((await get('payment','pay_'+tag.replace('-','')+'product'))?.invoice.lines[0].amount,10000);
      assert.equal((await api('admin/product',{key:productKey,data:product},first.cookie)).status,403);
      assert.equal((await db.entry.findMany({where:{kind:'audit',data:{path:['reference'],equals:productKey}}})).length,2);
    });
    const start=timer(2),end=timer(8),receiving=timer(3);
    await admin(owner.cookie,'warehouse',warehouseKey,{title:'Workflow test facility',address:'Fictional test receiving address',description:'Disposable fixture',open:true,published:true,terms:'Test only',restrictions:'Test cartons only',arrival:'Test receiving entrance',units:[{key:'carton',title:'Carton',capacity:10,rate:5}]});
    await admin(owner.cookie,'slot',slotKey,{facility:warehouseKey,date:receiving,time:'10:00',capacity:1,published:true});
    const input={facility:warehouseKey,unit:'carton',slot:slotKey,start,end,quantity:10,company:'Test business',phone:'+910000000000',description:'Ten cartons'};
    let booking:{reference:string;order:string;amount:number};
    await t.test('only one concurrent checkout gets the last receiving slot and capacity',async()=>{
      const quote=await quoteBooking(db,input);
      const firstResult=openCheckout('booking',first.id,input,quoteToken(quote));
      await new Promise(resolve=>setTimeout(resolve,15));
      const result=await Promise.allSettled([firstResult,openCheckout('booking',second.id,input,quoteToken(quote))]);
      assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
      assert.equal(result[0].status,'fulfilled');
      booking=result[0].value;references.add(booking.reference);scope.add(booking.order);
      assert.equal((await get('booking',booking.reference))?.status,'pending');
    });
    await t.test('authenticated webhook confirms closed-browser checkout once with a single receipt',async()=>{
      const payment=await paid(booking,'booking');
      const stored=await get('booking',booking.reference);
      assert.equal(stored?.status,'confirmed');
      assert.equal(stored?.receipt,payment.receipt);
      assert.equal((await list('payment',db,first.id)).filter(p=>p.reference===booking.reference).length,1);
      assert.equal((await list('notification',db,first.id)).filter(n=>n.reference===booking.reference).length,1);
      assert.equal(stored?.received??0,0);
      const confirmation=await api('download/booking/'+booking.reference,undefined,first.cookie);
      assert.equal(confirmation.status,200,await confirmation.clone().text());
      assert.equal(confirmation.headers.get('content-type'),'application/pdf');
      assert.match(Buffer.from(await confirmation.arrayBuffer()).toString('ascii',0,5),/^%PDF-/);
      assert.equal((await api('download/booking/'+booking.reference,undefined,second.cookie)).status,404);
      const receipt=await api('download/payment/'+payment.receipt,undefined,first.cookie);
      assert.equal(receipt.status,200);
      assert.equal(receipt.headers.get('content-type'),'application/pdf');
    });
    await t.test('staff receive eight, release three and the customer account shows five',async()=>{
      const path='admin/booking/'+booking.reference;
      const incoming=await api(path,{action:'receive',quantity:8,note:'Two cartons missing',location:'A-01',closeInbound:true},owner.cookie);
      assert.equal(incoming.status,200,await incoming.clone().text());
      const outgoing=await api(path,{action:'release',quantity:3},owner.cookie);
      assert.equal(outgoing.status,200,await outgoing.clone().text());
      const inventory=await api('account/booking/'+booking.reference,undefined,first.cookie);
      const row=await inventory.json();
      assert.deepEqual([row.quantity,row.received,row.balance],[10,8,5]);
      assert.ok(row.history.some((event:{note?:string})=>event.note==='Two cartons missing'));
      const portal=await fetch(origin+'/account/bookings',{headers:{cookie:first.cookie}});
      assert.match(await portal.text(),/In storage/);
    });
    await t.test('private account, admin and chatbot routes enforce ownership',async()=>{
      assert.equal((await api('account/booking/'+booking.reference,undefined,second.cookie)).status,404);
      assert.equal((await api('account/booking/'+booking.reference)).status,401);
      const accountPage=await fetch(origin+'/account/bookings',{headers:{cookie:second.cookie}});
      assert.ok(!(await accountPage.text()).includes(booking.reference));
      for(const mode of ['text','avatar']) {
        const answer=await api('chat',{message:'My booking '+booking.reference,mode},second.cookie);
        assert.match((await answer.json()).answer,/couldn’t find/);
      }
      const valid=await api('chat',{message:'My booking '+booking.reference},first.cookie);
      assert.match((await valid.json()).answer,/active/);
    });
    await t.test('assistant uses availability and creates prefilled booking links',async()=>{
      const another=tag+'-next';await admin(owner.cookie,'slot',another,{facility:warehouseKey,date:timer(4),time:'10:00',capacity:1,published:true});
      const result=await api('chat',{message:'Check warehouse storage',facility:warehouseKey,start,end,quantity:5},first.cookie);
      assert.equal(result.status,200,await result.clone().text());
      const data=await result.json(),link=new URL(data.link,origin);
      assert.match(data.answer,/currently available/);
      assert.equal(link.searchParams.get('quantity'),'5');
      assert.equal(link.searchParams.get('facility'),warehouseKey);
      assert.equal(link.searchParams.get('slot'),another);
    });
    await t.test('an expired hold that lost availability creates a resolution after capture',async()=>{
      const third=tag+'-late';
      await admin(owner.cookie,'slot',third,{facility:warehouseKey,date:timer(5),time:'10:00',capacity:1,published:true});
      const late={...input,quantity:5,slot:third};
      const quote=await quoteBooking(db,late);
      const expired=await openCheckout('booking',first.id,late,quoteToken(quote));scope.add(expired.order);references.add(expired.reference);
      const existing=await get('booking',expired.reference);
      await save(db,'booking',expired.reference,{...existing,expiresAt:new Date(0).toISOString(),status:'expired'},first.id);
      const replacement=await openCheckout('booking',second.id,late,quoteToken(quote));scope.add(replacement.order);references.add(replacement.reference);
      await paid(expired,'late');
      assert.equal((await get('booking',expired.reference))?.status,'resolution');
      assert.ok((await list('ticket',db,first.id)).some(ticket=>ticket.reference===expired.reference));
      assert.equal((await get('booking',replacement.reference))?.status,'pending');
    });
    await t.test('provider refund states reconcile once after a partial refund',async()=>{
      const id='pay_'+tag.replace('-','')+'product';
      await refundPayment(id,2000);
      assert.equal((await get('payment',id))?.refunded,0);
      const remote=[...refundRequests.values()][0];
      await Promise.all([applyRefundUpdate({...remote,status:'processed'}),applyRefundUpdate({...remote,status:'processed'})]);
      const payment=await get('payment',id);
      assert.equal(payment?.refunded,2000);
      assert.equal(payment?.status,'partially refunded');
    });
    await t.test('analytics reconcile captured amounts and warehouse balances',async()=>{
      const report=await analytics();
      const source=report.records.find(r=>r.key===booking.reference);
      assert.equal(source?.balance,5);
      assert.equal(report.capacity.find(r=>r.title==='Workflow test facility')?.onsite,5);
      assert.equal(report.counts.revenue,report.records.filter(r=>r.kind==='payment').reduce((sum,payment)=>sum+payment.amount,0));
      const offline=await api('admin/milestone/'+first.id,{title:'Listings completed',quantity:12,unit:tag+' listings',service:'product-listing-and-catalog-management',performedOn:dayInIndia()},owner.cookie);
      assert.equal(offline.status,201,await offline.clone().text());
      const milestone=await offline.json();
      scope.add(milestone.key);
      assert.equal((await api('account/milestone/'+milestone.key,undefined,second.cookie)).status,404);
      assert.equal((await analytics()).delivered.find(([unit])=>unit===tag+' listings')?.[1],12);
    });
  }finally {
    globalThis.fetch=initialFetch;
    const accounts=await db.user.findMany({where:{email:{in:[...identity]}},select:{id:true}});
    await db.entry.deleteMany({where:{OR:[{key:{in:[...scope,...references,...captured]}},{ownerId:{in:accounts.map(a=>a.id)}},
      ...[...scope,...references].map(reference=>({kind:'audit',data:{path:['reference'],equals:reference}}))]}});
    await db.user.deleteMany({where:{email:{in:[...identity]}}});
    await db.$disconnect();
  }
});
