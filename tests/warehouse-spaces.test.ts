import assert from 'node:assert/strict';
import {test} from 'node:test';
import {unlink} from 'node:fs/promises';
import {createHmac,randomBytes} from 'node:crypto';
import {db,get} from '@backend/db/db';
import {handle} from '@backend/api/api';
import {openMappedCheckout,verifyCheckout} from '@backend/commerce/commerce';
import {verifyRazorpayHmac} from '@backend/commerce/razorpay-server';
import {signGatePass,verifyGatePassToken} from '@backend/warehouse/gate-pass';
import {computeGstBreakdown,receiptPdf} from '@backend/commerce/receipt-pdf';
import {computeRestockAndCapacityAlerts,parseMarketplaceCsv} from '@backend/warehouse/marketplace-sync';
import {asDate,calculateVolumetricSpace,emptyLayout,indiaDate,iso,newPosition,palletFillCount,projectLayoutUnitTo3D,recommendContiguousSlots,resolveUnitHierarchy} from '@shared/space-shared';

const base=process.env.TEST_APP_URL??'http://localhost:3000';
const key='spaces-'+randomBytes(5).toString('hex'),warehouse=key+'-facility',slot=key+'-receiving';
const created=new Set<string>(),auditReferences=new Set<string>([warehouse,slot]);
const dates={start:iso(new Date(asDate(indiaDate()).getTime()+2*86400_000)),end:iso(new Date(asDate(indiaDate()).getTime()+7*86400_000))};
const testIp=`198.51.111.${10+(randomBytes(1)[0]%230)}`;
const api=(path:string,body?:unknown,cookie?:string,signal?:AbortSignal)=>fetch(base+'/api/'+path,{
  method:body===undefined?'GET':'POST',headers:{origin:base,'x-forwarded-for':testIp,'Content-Type':'application/json',...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body),signal,
});
const expectStatus=async(response:Response,status:number)=>{
  assert.equal(response.status,status,await response.clone().text());
  return response.json();
};
async function register(suffix:string,role='customer'){
  const email=key+'-'+suffix+'@example.invalid';
  created.add(email);
  const response=await api('register',{name:suffix,email,password:randomBytes(24).toString('hex')});
  assert.equal(response.status,200,await response.clone().text());
  const owner=await db.user.update({where:{email},data:{role}});
  return {...owner,cookie:response.headers.get('set-cookie')!.split(';')[0]};
}
const selection=(...codes:string[])=>({...dates,billing:'daily',codes,count:0,weight:0,category:''});
function signedEvent(payload:unknown,valid=true) {
  const raw=JSON.stringify(payload);
  const signature=createHmac('sha256',process.env.RAZORPAY_WEBHOOK_SECRET!).update(raw).digest('hex');
  return handle(new Request(base+'/api/webhook/razorpay',{method:'POST',headers:{'x-razorpay-signature':valid?signature:'0'.repeat(64)},body:raw}),['webhook','razorpay']);
}
test('mapped warehouse allocation, real-time updates and verified payment lifecycle',async t=>{
  const netFetch=globalThis.fetch;
  const serverRazorpaySecret=process.env.RAZORPAY_KEY_SECRET;
  let orderNo=0;
  Object.assign(process.env,{RAZORPAY_MODE:'test',RAZORPAY_KEY_ID:'rzp_test_warehouse_fixture',RAZORPAY_KEY_SECRET:randomBytes(24).toString('hex'),
    RAZORPAY_WEBHOOK_SECRET:randomBytes(24).toString('hex')});
  globalThis.fetch=(input,init)=>{
    if(input==='https://api.razorpay.com/v1/orders')return Promise.resolve(Response.json({id:'order_'+key.replace('-','')+(++orderNo),...JSON.parse(String(init?.body??'{}'))}));
    return netFetch(input,init);
  };
  const streamController=new AbortController();
  try{
    const [admin,first,second]=await Promise.all([register('admin','super-admin'),register('customer-a'),register('customer-b')]);
    const facility={title:'Position test warehouse',address:'Fictional test facility',contact:'+910000000000',terms:'Test only',arrival:'Test reception',restrictions:'Test cartons',open:true,published:true,
      tax:18,dailyArrivals:12,depositPercent:30,addons:[{key:'label',title:'Labelling',price:50}],units:[{key:'cartons',title:'Cartons',capacity:50,rate:5}]};
    await expectStatus(await api('admin/warehouse',{key:warehouse,data:facility},admin.cookie),200);
    await expectStatus(await api('admin/slot',{key:slot,data:{facility:warehouse,date:dates.start,time:'10:00',capacity:14,published:true}},admin.cookie),200);
    const design={...emptyLayout,units:['A-01','A-02','A-03'].map((code,index)=>({...newPosition(code,45+index*70,60),daily:100,monthly:1500,capacity:10,zone:'Zone A'}))};
    await t.test('drafts, floor-plan images, publishing, restore and permissions',async()=>{
      await expectStatus(await api('warehouses/'+warehouse+'/layout',{action:'draft',revision:0,layout:design},first.cookie),403);
      const saved=await expectStatus(await api('warehouses/'+warehouse+'/layout',{action:'draft',revision:0,layout:design},admin.cookie),200);
      assert.equal(saved.revision,1);
      await expectStatus(await api('warehouses/'+warehouse+'/layout'),404);
      const file=new FormData();
      file.set('file',new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250"><rect width="390" height="240" x="5" y="5" fill="#e3e6ef"/></svg>'],{type:'image/svg+xml'}),'floor.svg');
      const uploaded=await expectStatus(await fetch(base+'/api/warehouses/'+warehouse+'/floor-plan',{method:'POST',headers:{origin:base,cookie:admin.cookie},body:file}),201);
      auditReferences.add(uploaded.key);design.background=uploaded.key;
      assert.equal((await fetch(base+'/api/media-file/'+uploaded.key+'/desktop')).status,404);
      await expectStatus(await api('warehouses/'+warehouse+'/layout',{action:'publish',revision:1,layout:design},admin.cookie),200);
      assert.equal((await fetch(base+'/api/media-file/'+uploaded.key+'/desktop')).status,200);
      assert.equal((await expectStatus(await api('warehouses/'+warehouse+'/layout'),200)).version,1);
      await expectStatus(await api('warehouses/'+warehouse+'/layout',{action:'draft',revision:1,layout:design},admin.cookie),409);
      const restored=await expectStatus(await api('warehouses/'+warehouse+'/layout',{action:'restore',revision:2,version:1},admin.cookie),200);
      assert.equal(restored.draft.units.length,3);
    });
    let liveHold:{id:string;expiresAt:string};
    await t.test('overlapping customers race for one position, and both see the committed hold via SSE',async()=>{
      const params=new URLSearchParams(dates);
      const stream=await api('warehouses/'+warehouse+'/stream?'+params,undefined,undefined,streamController.signal);
      assert.equal(stream.status,200);
      const reader=stream.body!.getReader();
      const decoder=new TextDecoder();
      assert.match(decoder.decode((await reader.read()).value),/"A-01":"available"/);
      const [p1,p2]=await Promise.all([api('warehouses/'+warehouse+'/hold',{selection:selection('A-01')},first.cookie),api('warehouses/'+warehouse+'/hold',{selection:selection('A-01')},second.cookie)]);
      assert.deepEqual([p1.status,p2.status].sort(),[200,409]);
      const winner=p1.ok?first:second;
      liveHold=await (p1.ok?p1:p2).json();if(winner.email)created.add(winner.email);
      assert.ok(Date.parse(liveHold.expiresAt)-Date.now()>590000);
      assert.match(decoder.decode((await reader.read()).value),/"A-01":"held"/);
      await reader.cancel();
      streamController.abort();
      await assert.rejects(db.storageAllocation.create({data:{warehouse,position:'A-01',start:asDate(dates.start),end:asDate(dates.end),kind:'reserved'}}),/exclusion|StorageAllocation/i);
      assert.equal((await api('warehouses/holds/'+liveHold.id,undefined,p1.ok?second.cookie:first.cookie)).status,404);
    });
    await t.test('expired holds reopen automatically and admins can reserve or reopen dates',async()=>{
      await db.warehouseSpaceHold.update({where:{id:liveHold.id},data:{expiresAt:new Date(Date.now()-1000)}});
      const view=await expectStatus(await api('warehouses/'+warehouse+'/availability?'+new URLSearchParams(dates)),200);
      assert.equal(view.states['A-01'],'available');
      const block=await expectStatus(await api('warehouses/'+warehouse+'/block',{...dates,codes:['A-03'],kind:'maintenance',note:'Test inspection'},admin.cookie),200);
      const blocked=await expectStatus(await api('warehouses/'+warehouse+'/availability?'+new URLSearchParams(dates)),200);
      assert.equal(blocked.states['A-03'],'maintenance');
      await expectStatus(await api('warehouses/'+warehouse+'/hold',{selection:selection('A-03')},first.cookie),409);
      await expectStatus(await api('warehouses/'+warehouse+'/block/'+block.blockKey,{},admin.cookie),200);
    });
    const review={slot,addons:['label'],deposit:true};
    async function checkout(owner:typeof first,...codes:string[]){
      const hold=await expectStatus(await api('warehouses/'+warehouse+'/hold',{selection:selection(...codes)},owner.cookie),200);
      const priced=await expectStatus(await api('warehouses/holds/'+hold.id+'/price',review,owner.cookie),200);
      assert.equal(priced.quote.total,(500*codes.length+50)*118);
      const req={review,token:priced.quote.token,customer:{name:'Booking fixture',company:'Fixture Co',email:owner.email,phone:'+910000000001',billingAddress:'Test billing address'}};
      const order=await openMappedCheckout(hold.id,owner.id,req);
      auditReferences.add(order.reference);
      return {hold,order};
    }
    let receipt:string,reference:string;
    await t.test('checkout callback leaves positions held until an authenticated, idempotent capture',async()=>{
      const {order}=await checkout(first,'A-01','A-02');
      reference=order.reference;
      const payment={id:'pay_'+key.replace('-','')+'capture',order_id:order.order,amount:order.amount,currency:'INR',status:'captured'};
      const callback=createHmac('sha256',process.env.RAZORPAY_KEY_SECRET!).update(order.order+'|'+payment.id).digest('hex');
      assert.equal((await verifyCheckout(first.id,order.order,payment.id,callback)).status,'payment_started');
      const frame=()=>api('warehouses/'+warehouse+'/availability?'+new URLSearchParams(dates)).then(result=>result.json());
      assert.equal((await frame()).states['A-01'],'held');
      const event={event:'payment.captured',payload:{payment:{entity:payment}}};
      assert.equal((await signedEvent(event,false)).status,400);
      const duplicate=await Promise.all([signedEvent(event),signedEvent(event)]);
      assert.deepEqual(duplicate.map(result=>result.status),[200,200]);
      assert.equal((await frame()).states['A-02'],'occupied');
      const confirmed=await get('booking',order.reference);
      assert.equal(confirmed?.status,'confirmed');
      assert.equal(await db.storageAllocation.count({where:{bookingKey:order.reference,kind:'booking'}}),2);
      receipt=confirmed!.receipt;
      const invoice=await api('download/invoice/'+receipt,undefined,first.cookie);
      assert.equal(invoice.status,200,await invoice.clone().text());
      assert.equal(Buffer.from(await invoice.arrayBuffer()).toString('ascii',0,5),'%PDF-');
      assert.equal((await api('download/invoice/'+receipt,undefined,second.cookie)).status,404);
    });
    await t.test('signed payment failure and customer cancellation release the leased positions',async()=>{
      const {order}=await checkout(second,'A-03');
      const fail={event:'payment.failed',payload:{payment:{entity:{id:'pay_'+key.replace('-','')+'failed',order_id:order.order,amount:order.amount,currency:'INR'}}}};
      assert.equal((await signedEvent(fail)).status,200);
      assert.equal((await get('booking',order.reference))?.status,'payment_failed');
      assert.equal(await db.storageAllocation.count({where:{bookingKey:order.reference}}),0);
      await expectStatus(await api('warehouses/'+warehouse+'/booking/'+reference+'/cancel',{},second.cookie),404);
      await expectStatus(await api('warehouses/'+warehouse+'/booking/'+reference+'/cancel',{},first.cookie),200);
      assert.equal(await db.storageAllocation.count({where:{bookingKey:reference}}),0);
      assert.equal((await get('booking',reference))?.status,'cancelled');
      assert.equal((await get('booking',reference))?.receipt,receipt);
    });
    await t.test('late captures enter payment review without reclaiming an expired position',async()=>{
      const {order,hold}=await checkout(first,'A-01');
      await expectStatus(await api('warehouses/'+warehouse+'/booking/'+order.reference+'/manage',{action:'approve'},admin.cookie),200);
      assert.equal((await get('booking',order.reference))?.status,'payment_started');
      await db.warehouseSpaceHold.update({where:{id:hold.id},data:{expiresAt:new Date(Date.now()-100)}});
      const newHold=await expectStatus(await api('warehouses/'+warehouse+'/hold',{selection:selection('A-01')},second.cookie),200);
      const capture={event:'payment.captured',payload:{payment:{entity:{id:'pay_'+key.replace('-','')+'late',order_id:order.order,amount:order.amount,currency:'INR',status:'captured'}}}};
      assert.equal((await signedEvent(capture)).status,200);
      assert.equal((await get('booking',order.reference))?.status,'resolution');
      assert.equal(await db.storageAllocation.count({where:{bookingKey:order.reference,kind:'booking'}}),0);
      assert.equal(await db.storageAllocation.count({where:{holdId:newHold.id,kind:'hold'}}),1);
    });
    await t.test('all mapped page entry points use the published layout and staff permissions',async()=>{
      for(const route of ['/warehouses','/warehouses/'+warehouse,'/warehouse-booking/'+warehouse+'/map']){
        const page=await fetch(base+route);assert.equal(page.status,200,route);assert.match(await page.text(),/Position test warehouse/);
      }
      const forbidden=await fetch(base+'/admin/warehouses/'+warehouse+'/layout',{headers:{cookie:first.cookie}});
      assert.doesNotMatch(await forbidden.text(),/Floor plan editor/);
      for(const page of ['', '/layout','/pricing','/availability','/bookings']) {
        const staff=await fetch(base+'/admin/warehouses/'+warehouse+page,{headers:{cookie:admin.cookie}});
        assert.equal(staff.status,200,await staff.clone().text());
        assert.match(await staff.text(),/Position test warehouse/);
      }
      const cal=await fetch(base+'/admin/booking-calendar',{headers:{cookie:admin.cookie}});
      assert.equal(cal.status,200);
      assert.match(await cal.text(),/Booking &amp; receiving calendar/);
    });
    await t.test('admin pricing engine rules, requirements validation, holds and admin discount work end-to-end',async()=>{
      const adminHolds=await expectStatus(await api('warehouses/'+warehouse+'/holds',undefined,admin.cookie),200);
      assert.ok(Array.isArray(adminHolds)&&adminHolds.length>=1);
      const reqHold=await expectStatus(await api('warehouses/'+warehouse+'/hold',{selection:{...selection('A-02'),requirements:{pallets:2,bins:0,shelves:0,lockers:0,racks:0,sqft:0,cuft:0}}},first.cookie),200);
      const pricedReq=await expectStatus(await api('warehouses/holds/'+reqHold.id+'/price',{},first.cookie),200);
      assert.equal(pricedReq.quote.size.sufficient,false);
      await expectStatus(await api('warehouses/holds/'+reqHold.id+'/release',{},first.cookie),200);
      await expectStatus(await api('warehouses/'+warehouse+'/booking/'+reference+'/manage',{action:'discount',discountAmount:25,note:'Fixture courtesy credit'},admin.cookie),200);
      assert.equal((await get('booking',reference))?.adminDiscount,2500);
      const pricingSave=await expectStatus(await api('warehouses/'+warehouse+'/pricing',{
        facility:{tax:18,handling:0,inboundRate:0,skuRate:0,depositPercent:30,minDays:1,maxDays:365,addons:[{key:'label',title:'Labelling',price:50}]},
        rules:{
          seasonal:[],
          peakPeriods:[{label:'Peak test',start:dates.start,end:dates.end,multiplier:1.2}],
          zoneRules:[{zone:'Zone A',multiplier:1.1,surcharge:10}],
          typeRules:[{type:'pallet',daily:null,monthly:null,multiplier:1}],
          sizePricing:{perSqFt:1,perCuFt:0},
          categoryFees:[],weightFee:0,discount:0,
        },
        publish:true,
      },admin.cookie),200);
      assert.ok(pricingSave.version>=2);
      const sim=await expectStatus(await api('warehouses/'+warehouse+'/pricing/quote',{selection:selection('A-02'),review:{addons:['label'],deposit:false}},admin.cookie),200);
      assert.ok(sim.baseAmount>50000);
      assert.equal(sim.addonAmount,5000);
    });
    let logisticsBookingKey='';
    await t.test('Razorpay warehouse order creation (+10m hold extension), HMAC verification and idempotent confirmation',async()=>{
      // Verify real HMAC-SHA256 cryptographic helper rejects tampered payloads and accepts valid ones
      const sampleOrder='order_rzp_hmac_check',samplePay='pay_rzp_hmac_check';
      const validSig=createHmac('sha256',process.env.RAZORPAY_KEY_SECRET!).update(`${sampleOrder}|${samplePay}`).digest('hex');
      assert.equal(verifyRazorpayHmac(`${sampleOrder}|${samplePay}`,validSig,process.env.RAZORPAY_KEY_SECRET),true);
      assert.equal(verifyRazorpayHmac(`${sampleOrder}|${samplePay}`,'0'.repeat(64),process.env.RAZORPAY_KEY_SECRET),false);

      // Acquire hold on vacant unit A-03 and test /api/warehouses/bookings/razorpay-order + razorpay-verify
      const holdRes=await expectStatus(await api('warehouses/'+warehouse+'/hold',{selection:selection('A-03')},second.cookie),200);
      // Force hold expiry to 2 minutes from now to verify +10 minute checkout extension
      const shortExpiry=new Date(Date.now()+2*60_000);
      await db.warehouseSpaceHold.update({where:{id:holdRes.id},data:{expiresAt:shortExpiry}});
      const pricedHold=await expectStatus(await api('warehouses/holds/'+holdRes.id+'/price',review,second.cookie),200);
      const orderRes=await expectStatus(await api('warehouses/bookings/razorpay-order',{
        holdId:holdRes.id,
        review,
        token:pricedHold.quote.token,
        customer:{name:'Rzp Verifier',company:'Rzp Logistics',email:second.email,phone:'+919800000002',billingAddress:'Suite 4B Industrial Park'},
      },second.cookie),200);
      auditReferences.add(orderRes.bookingKey);
      assert.equal(orderRes.amount,pricedHold.quote.amount);
      assert.ok(Date.parse(orderRes.expiresAt)>=shortExpiry.getTime()+7*60_000,'Hold must extend +10m during payment start');

      const testPaymentId=orderRes.sandboxPaymentId??`pay_whspace_${Date.now().toString(36)}`;
      const testSignature=orderRes.sandboxSignature??createHmac('sha256',serverRazorpaySecret||process.env.RAZORPAY_KEY_SECRET!).update(`${orderRes.razorpayOrderId}|${testPaymentId}`).digest('hex');

      // Invalid signature rejected with 400
      await expectStatus(await api('warehouses/bookings/razorpay-verify',{
        bookingKey:orderRes.bookingKey,
        razorpay_order_id:orderRes.razorpayOrderId,
        razorpay_payment_id:testPaymentId,
        razorpay_signature:'f'.repeat(64),
      },second.cookie),400);

      // Valid signature confirms idempotently and allocates bay
      const verified=await expectStatus(await api('warehouses/bookings/razorpay-verify',{
        bookingKey:orderRes.bookingKey,
        razorpay_order_id:orderRes.razorpayOrderId,
        razorpay_payment_id:testPaymentId,
        razorpay_signature:testSignature,
      },second.cookie),200);
      assert.equal(verified.status,'confirmed');
      assert.equal(verified.razorpayPaymentId,testPaymentId);

      // Duplicate verify replay stays 200 idempotent without duplicating payments
      const duplicate=await expectStatus(await api('warehouses/bookings/razorpay-verify',{
        bookingKey:orderRes.bookingKey,
        razorpay_order_id:orderRes.razorpayOrderId,
        razorpay_payment_id:testPaymentId,
        razorpay_signature:testSignature,
      },second.cookie),200);
      assert.equal(duplicate.receipt,verified.receipt);

      const confirmedBooking=await get('booking',orderRes.bookingKey);
      assert.equal(confirmedBooking?.status,'confirmed');
      assert.equal(confirmedBooking?.razorpayPaymentId,testPaymentId);
      assert.equal(await db.storageAllocation.count({where:{bookingKey:orderRes.bookingKey,kind:'booking'}}),1);
      const updatedHold=await db.warehouseSpaceHold.findUnique({where:{id:holdRes.id}});
      assert.equal(updatedHold?.state,'confirmed');

      const pdfRes=await api('download/invoice/'+verified.receipt,undefined,second.cookie);
      assert.equal(pdfRes.status,200);
      assert.equal(Buffer.from(await pdfRes.arrayBuffer()).toString('ascii',0,5),'%PDF-');
      logisticsBookingKey=orderRes.bookingKey;
    });

    await t.test('ASNs atomically increment bay stock, dock appointments prevent overlaps, QR gate pass & marketplace sync work end-to-end',async()=>{
      assert.ok(logisticsBookingKey,'Expected confirmed booking from previous step');

      // 1. Dock appointment conflict prevention & check-in/out lifecycle
      const dockDate=dates.start;
      const firstDock=await expectStatus(await api('warehouses/'+warehouse+'/docks',{
        dock:'Dock 1',date:dockDate,startTime:'10:00',durationMinutes:60,direction:'inbound',vehicleNumber:'JH01TEST11',company:'Rzp Logistics',
      },second.cookie),200);
      auditReferences.add(firstDock.key);
      assert.equal(firstDock.endTime,'11:00');

      // Overlapping 10:30-11:30 on Dock 1 must fail with 409
      await expectStatus(await api('warehouses/'+warehouse+'/docks',{
        dock:'Dock 1',date:dockDate,startTime:'10:30',durationMinutes:60,direction:'inbound',vehicleNumber:'JH01TEST22',company:'Overlap Carrier',
      },second.cookie),409);

      // Adjacent 11:00-12:00 on Dock 1 succeeds
      const adjacentDock=await expectStatus(await api('warehouses/'+warehouse+'/docks',{
        dock:'Dock 1',date:dockDate,startTime:'11:00',durationMinutes:60,direction:'outbound',vehicleNumber:'JH01TEST33',company:'Rzp Logistics',
      },second.cookie),200);
      auditReferences.add(adjacentDock.key);

      // Staff check-in -> check-out
      const checkedIn=await expectStatus(await api('warehouses/'+warehouse+'/docks/'+firstDock.key+'/status',{status:'CHECKED_IN'},admin.cookie),200);
      assert.equal(checkedIn.status,'CHECKED_IN');
      const checkedOut=await expectStatus(await api('warehouses/'+warehouse+'/docks/'+firstDock.key+'/status',{status:'CHECKED_OUT'},admin.cookie),200);
      assert.equal(checkedOut.status,'CHECKED_OUT');

      // 2. Inbound ASN creation + atomic WarehouseInventory increment with batch/expiry + double-receive guard
      const asnCreated=await expectStatus(await api('warehouses/asns',{
        warehouse,
        bookingKey:logisticsBookingKey,
        cartonCount:10,
        vehicleNumber:'JH01TEST44',
        expectedArrival:dates.start,
        items:[{sku:'SKU-104',title:'Running Shoes',expectedQty:90,cartons:10,position:'A-03',batchCode:'BATCH-99',expiryDate:'2027-12-31'}],
        dockSlot:{dock:'Dock 2',date:dates.start,startTime:'14:00',durationMinutes:60},
      },second.cookie),200);
      auditReferences.add(asnCreated.key);
      if(asnCreated.dockKey)auditReferences.add(asnCreated.dockKey);
      assert.equal(asnCreated.status,'SCHEDULED');
      assert.ok(asnCreated.gatePass?.token.startsWith('ZGP1.'));

      // Admin gate verification succeeds on live booking & ASN token
      const gateVerifyBooking=await expectStatus(await api('warehouses/gate-pass/verify',{token:logisticsBookingKey},admin.cookie),200);
      assert.equal(gateVerifyBooking.valid,true);
      assert.equal(gateVerifyBooking.status,'authorized');
      const gateVerifyAsn=await expectStatus(await api('warehouses/gate-pass/verify',{token:asnCreated.gatePass.token},admin.cookie),200);
      assert.equal(gateVerifyAsn.valid,true);

      // Staff receives ASN -> atomically upserts WarehouseInventory with batchCode & expiryDate
      const receivedAsn=await expectStatus(await api('warehouses/'+warehouse+'/asns/'+asnCreated.key+'/receive',{
        status:'RECEIVED',verifiedCartons:10,verifiedItems:[{sku:'SKU-104',receivedQty:90,position:'A-03',batchCode:'BATCH-99',expiryDate:'2027-12-31'}],
      },admin.cookie),200);
      assert.equal(receivedAsn.status,'RECEIVED');

      // Double-receive guard rejects with 409
      await expectStatus(await api('warehouses/'+warehouse+'/asns/'+asnCreated.key+'/receive',{status:'RECEIVED'},admin.cookie),409);

      const invRow=await db.warehouseInventory.findUnique({where:{bookingKey_position_sku:{bookingKey:logisticsBookingKey,position:'A-03',sku:'SKU-104'}}});
      assert.equal(invRow?.received,90);
      assert.equal(invRow?.batchCode,'BATCH-99');
      assert.equal(invRow?.expiryDate,'2027-12-31');

      // 3. Marketplace CSV deduction + velocity & capacity expansion overview
      const syncRes=await expectStatus(await api('warehouses/channel-sync',{
        channel:'Flipkart',
        warehouse,
        csv:'sku,quantity,order_id,order_date\nSKU-104,80,FK-9001,'+indiaDate(),
        source:'csv',
      },second.cookie),200);
      assert.equal(syncRes.totalDeducted,80);

      const sellerOps=await expectStatus(await api('warehouses/seller-ops',undefined,second.cookie),200);
      const skuRow=sellerOps.inventory.find((r:{sku:string})=>r.sku==='SKU-104');
      assert.equal(skuRow?.available,10);
      assert.ok(sellerOps.restockAlerts.some((a:{sku:string;topChannel:string})=>a.sku==='SKU-104'&&a.topChannel==='Flipkart'));

      // Check outbound dispatch request for remaining units
      const disp=await expectStatus(await api('warehouses/dispatches',{
        warehouse,
        bookingKey:logisticsBookingKey,
        destinationType:'Amazon FBA',
        courier:'Bluedart Surface',
        items:[{sku:'SKU-104',position:'A-03',quantity:5}],
      },second.cookie),200);
      auditReferences.add(disp.key);
      assert.equal(disp.destinationType,'Amazon FBA');
    });
  }finally{
    streamController.abort();globalThis.fetch=netFetch;
    await db.warehouseInventory.deleteMany({where:{warehouse}});
    await db.storageAllocation.deleteMany({where:{warehouse}});
    await db.warehouseSpaceHold.deleteMany({where:{warehouse}});
    await db.storagePosition.deleteMany({where:{warehouse}});
    await db.warehouseLayout.deleteMany({where:{warehouse}});
    const accounts=await db.user.findMany({where:{email:{in:[...created]}},select:{id:true}});
    const photos=await db.entry.findMany({where:{kind:'media',key:{in:[...auditReferences]}}});
    if(!process.env.S3_BUCKET)await Promise.all(photos.flatMap(photo=>{const revision=(photo.data as {revision?:string}).revision;return revision?['desktop','mobile','original'].map(variant=>unlink((process.env.ZYNTEK_MEDIA_DIR||'data/media')+'/'+revision+'.'+variant).catch(()=>{})):[];}));
    await db.entry.deleteMany({where:{OR:[{key:{in:[...auditReferences]}},{ownerId:{in:accounts.map(row=>row.id)}},{data:{path:['warehouse'],equals:warehouse}},
      ...[...auditReferences].map(reference=>({data:{path:['reference'],equals:reference}}))]}});
    await db.user.deleteMany({where:{email:{in:[...created]}}});
    await db.$disconnect();
  }
});

test('3D warehouse projection, hierarchy formatting and proportional pallet fill counts',()=>{
  const layout={
    ...emptyLayout,
    width:900,
    height:600,
    areas:[
      {id:'zone-a',kind:'zone' as const,label:'Zone A · Cold & Ambient',color:'#dde2fd',x:20,y:20,w:420,h:240,rotation:0},
      {id:'aisle-1',kind:'aisle' as const,label:'North Handling Aisle',color:'#f0f0f4',x:20,y:270,w:860,h:60,rotation:0},
    ],
    units:[
      {...newPosition('A-01',60,70,'pallet'),zone:'Zone A',rack:'Rack R2',capacity:12,height:6},
      {...newPosition('B-04',520,380,'bin'),capacity:8},
    ],
  };
  const h1=resolveUnitHierarchy(layout,layout.units[0],'Ranchi Hub');
  assert.equal(h1.zone,'Zone A');
  assert.equal(h1.rack,'Rack R2');
  assert.equal(h1.aisle,'North Handling Aisle');
  assert.equal(h1.bay,'Bay A-01');
  assert.equal(h1.path,'Ranchi Hub • Zone A • North Handling Aisle • Rack R2 • Bay A-01');

  const h2=resolveUnitHierarchy(layout,layout.units[1]);
  assert.equal(h2.rack,'Rack B');
  assert.equal(h2.bay,'Bay B-04');

  const box1=projectLayoutUnitTo3D(layout,layout.units[0]);
  assert.ok(box1.cx<0&&box1.cz<0);
  assert.ok(box1.width>=0.85&&box1.depth>=0.85&&box1.height>=1.8);
  assert.equal(box1.tiers,3);

  assert.equal(palletFillCount(0,12,6),0);
  assert.equal(palletFillCount(3,12,6),2);
  assert.equal(palletFillCount(9,12,6),5);
  assert.equal(palletFillCount(15,12,6),6);
});

test('volumetric space calculator and contiguous bay recommender prioritize matching adjacent slots',()=>{
  const cmCalc=calculateVolumetricSpace({length:60,width:40,height:40,unit:'cm',quantity:20,stackable:true});
  assert.equal(cmCalc.totalVolumeM3,1.92);
  assert.equal(cmCalc.bufferedVolumeM3,2.208);
  assert.equal(cmCalc.palletsRequired,2);
  assert.equal(cmCalc.recommendedBays,1);

  const inCalc=calculateVolumetricSpace({length:23.62,width:15.75,height:15.75,unit:'in',quantity:20,stackable:false});
  assert.ok(inCalc.palletsRequired>=cmCalc.palletsRequired);

  const layout={
    ...emptyLayout,
    width:900,
    height:600,
    areas:[
      {id:'za',kind:'zone' as const,label:'Zone A',color:'#dde2fd',x:20,y:20,w:400,h:500,rotation:0},
      {id:'zb',kind:'zone' as const,label:'Zone B',color:'#e0e7ff',x:450,y:20,w:400,h:500,rotation:0},
    ],
    units:[
      {...newPosition('A-01',50,60,'pallet'),zone:'Zone A',rack:'Rack 1',daily:200,monthly:5000},
      {...newPosition('A-02',50,150,'pallet'),zone:'Zone A',rack:'Rack 1',daily:200,monthly:5000},
      {...newPosition('B-01',480,60,'pallet'),zone:'Zone B',rack:'Rack 1',daily:200,monthly:5000},
      {...newPosition('B-02',480,150,'pallet'),zone:'Zone B',rack:'Rack 1',daily:200,monthly:5000},
    ],
  };
  const states={ 'A-01':'available' as const, 'A-02':'available' as const, 'B-01':'available' as const, 'B-02':'available' as const };
  const pickedB=recommendContiguousSlots(layout,states,2,{preferredZone:'Zone B',billing:'daily'});
  assert.deepEqual(pickedB.map(u=>u.code),['B-01','B-02']);
});

test('QR Gate Pass HMAC signing, GST CGST/SGST vs IGST split, CSV parsing and velocity/capacity alerts',async()=>{
  const today=indiaDate();
  const nextWeek=iso(new Date(asDate(today).getTime()+5*86400_000));
  const payload={
    id:'GP-ZB-TEST1',
    type:'booking' as const,
    ref:'ZB-TEST1',
    warehouse:'ranchi-hub',
    warehouseName:'Ranchi Hub',
    holder:'Acme Sellers',
    bays:['A-01','A-02'],
    validFrom:today,
    validUntil:nextWeek,
  };
  const token=signGatePass(payload);
  const ok=verifyGatePassToken(token,today);
  assert.equal(ok.ok,true);
  assert.equal(ok.payload?.ref,'ZB-TEST1');

  const tampered=token.slice(0,-4)+'abcd';
  assert.equal(verifyGatePassToken(tampered,today).ok,false);

  const intra=computeGstBreakdown(18000,'20AAICZ9412K1Z5','20BBBCS1234F1Z2');
  assert.equal(intra.mode,'CGST_SGST');
  assert.equal(intra.cgst,9000);
  assert.equal(intra.sgst,9000);
  assert.equal(intra.sacCode,'996729');

  const inter=computeGstBreakdown(18000,'20AAICZ9412K1Z5','29BBBCS1234F1Z2');
  assert.equal(inter.mode,'IGST');
  assert.equal(inter.igst,18000);

  const pdfBytes=await receiptPdf({
    key:'pay_test_gst',
    kind:'payment',
    ownerId:null,
    createdAt:'',
    updatedAt:'',
    receipt:'ZR-TEST1',
    reference:'ZB-TEST1',
    amount:118000,
    paidAt:new Date().toISOString(),
    invoice:{
      number:'ZI-TEST1',
      merchant:'ZYNTEK',
      merchantGST:'20AAICZ9412K1Z5',
      customer:'Acme Sellers',
      customerGST:'29BBBCS1234F1Z2',
      subtotal:100000,
      tax:18000,
      total:118000,
      deposit:25000,
      facilityName:'Ranchi Hub',
      positionCodes:['A-01','A-02'],
      lines:[{label:'Bay Storage',amount:100000}],
    },
  },'invoice');
  assert.equal(Buffer.from(pdfBytes).toString('ascii',0,5),'%PDF-');

  const parsed=parseMarketplaceCsv('sku,quantity,order_id\nSKU-201,12,ORD-1\n"SKU-202",8,ORD-2');
  assert.deepEqual(parsed.map(r=>[r.sku,r.quantity]),[['SKU-201',12],['SKU-202',8]]);

  const layout={
    ...emptyLayout,
    units:[{...newPosition('B-01',480,60,'pallet'),zone:'Zone B',rack:'Rack 1',capacity:100}],
  };
  const {restockAlerts,capacityAlerts}=computeRestockAndCapacityAlerts({
    inventory:[{
      id:'inv-1',warehouse:'ranchi-hub',bookingKey:'ZB-TEST1',position:'B-01',ownerId:'user-1',workspaceId:null,reconciliationRequired:false,
      sku:'SKU-104',title:'Winter Jacket',category:null,media:null,
      received:188,returned:0,dispatched:100,damaged:0,reorder:10,batchCode:null,expiryDate:null,updatedAt:new Date(),
    }],
    ledger:[{
      key:'SL-1',kind:'stock_ledger',warehouse:'ranchi-hub',sku:'SKU-104',direction:'outbound',channel:'Flipkart',
      quantity:450,occurredAt:new Date().toISOString(),ownerId:'user-1',createdAt:'',updatedAt:'',status:'active',
    }],
    layoutsByWarehouse:new Map([['ranchi-hub',layout]]),
    warehousesByKey:new Map([['ranchi-hub','Ranchi Hub']]),
  });
  assert.equal(restockAlerts.length,1);
  assert.match(restockAlerts[0].message,/Flipkart velocity/);
  assert.equal(capacityAlerts.length,1);
  assert.equal(capacityAlerts[0].utilizationPct,88);
  assert.match(capacityAlerts[0].deepLink,/\/warehouse-booking\/ranchi-hub\/map\?recommendZone=Zone%20B&recommendCount=1/);
});
