import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {test} from 'node:test';
import {handle} from '@backend/api/api';
import {getWorkspaceCurrentCharges,recordInvoicePayment} from '@backend/commerce/billing-engine';
import {db,save} from '@backend/db/db';
import {getSiteConfig} from '@backend/admin/site-config';
import {dispatchWorkspaceNotification,retryFailedNotification} from '@backend/ops/notifications';
import {computeStorageCharge} from '@shared/saas-shared';
import {asDate,indiaDate,iso} from '@shared/space-shared';

const base=process.env.TEST_APP_URL??'http://localhost:3000';
const tag='saas-'+randomBytes(4).toString('hex');
const testIp='198.51.100.'+(Math.floor(Math.random()*240)+10);

const createdEmails=new Set<string>();
const createdWorkspaceIds=new Set<string>();
const createdBookingKeys=new Set<string>();
const createdWarehouses=new Set<string>();

async function apiCall(path:string,body?:unknown,cookie?:string,extraHeaders:Record<string,string>={}) {
  return fetch(`${base}/api/${path}`,{
    method:body===undefined?'GET':'POST',
    headers:{
      origin:base,
      'x-forwarded-for':testIp,
      'Content-Type':'application/json',
      ...(cookie?{cookie}:{}),
      ...extraHeaders,
    },
    body:body===undefined?undefined:JSON.stringify(body),
  });
}

async function registerUser(suffix:string,role='seller') {
  const email=`${tag}-${suffix}@example.invalid`;
  createdEmails.add(email);
  const res=await apiCall('register',{
    name:`Test ${suffix}`,
    email,
    password:randomBytes(20).toString('hex'),
    accountType:role==='seller'?'seller':'customer',
    businessName:`Business ${suffix}`,
  });
  assert.equal(res.status,200,await res.clone().text());
  const user=await db.user.update({where:{email},data:{role}});
  const cookie=res.headers.get('set-cookie')!.split(';')[0];
  return {...user,cookie};
}

test('ZYNTEK Multi-Tenant SaaS End-to-End Journey & Acceptance Scenarios A-H',async t=>{
  const admin=await registerUser('admin','super-admin');
  const sellerA=await registerUser('seller-a','seller');
  const opsTeammate=await registerUser('ops-teammate','seller');
  const sellerB=await registerUser('seller-b','seller');
  const staffWh=await registerUser('wh-staff','warehouse-manager');

  const whKey=`${tag}-wh`;
  createdWarehouses.add(whKey);
  const posCodes=['A-01','A-02'];

  // Create mapped test warehouse with layout positions A-01 & A-02
  await save(db,'warehouse',whKey,{
    title:'SaaS Acceptance Hub',
    address:'Plot 7, Logistics Park, Ranchi',
    arrival:'Report at Gate 2 with ZQR pass.',
    terms:'Standard 3PL terms.',
    restrictions:'No hazmat.',
    open:true,
    published:true,
    tax:0,
    minDays:1,
    maxDays:90,
    units:[{key:'pallet',title:'Pallet Bay',capacity:20,rate:10,period:'day'}],
  },admin.id);
  const layoutDesign={
    width:600,height:400,unit:'ft',background:'',discount:0,weightFee:0,sizePricing:{perSqFt:0,perCuFt:0},
    seasonal:[],peakPeriods:[],categoryFees:[],zones:[{id:'Z1',title:'Zone A',x:10,y:10,width:300,height:200,rateMultiplier:1,surcharge:0}],
    units:posCodes.map((code,idx)=>({
      code,zone:'Zone A',rack:'R1',aisle:'A1',level:'L1',type:'pallet',x:20+idx*80,y:30,width:60,length:60,height:10,capacity:20,weight:1000,daily:10,monthly:300,state:'open',
    })),
  };
  await db.warehouseLayout.create({data:{warehouse:whKey,draft:layoutDesign,published:layoutDesign,revision:1,version:1}});
  await db.storagePosition.createMany({
    data:posCodes.map(code=>({warehouse:whKey,code,published:true,details:layoutDesign.units.find(u=>u.code===code)!})),
  });

  // Grant staff access strictly to whKey
  const grantRes=await apiCall('saas/admin/staff-access',{userId:staffWh.id,warehouse:whKey,allow:true},admin.cookie);
  assert.equal(grantRes.status,200);

  // Set facility rate policy: ₹10/pallet/day (1000 paise) RESERVED, zero tax/handling
  const rateRes=await apiCall(`saas/admin/rates/${whKey}`,{
    timezone:'Asia/Kolkata',
    storageBillingBasis:'RESERVED',
    palletDayRatePaise:1000,
    cartonHandlingPaise:0,
    orderDispatchPaise:0,
    partialDayRule:'CEIL_FULL_DAY',
  },admin.cookie);
  assert.equal(rateRes.status,200,await rateRes.clone().text());

  const today=indiaDate();
  const d2=iso(new Date(asDate(today).getTime()+2*86400_000));
  const d4=iso(new Date(asDate(today).getTime()+4*86400_000));
  const d6=iso(new Date(asDate(today).getTime()+6*86400_000));

  let wsAId='';
  let wsASecondId='';
  let wsBId='';
  let bookingAKey='';
  let bookingBKey='';
  let bookingQrToken='';
  let receiptAId='';
  let invoiceBId='';

  t.after(async()=>{
    await db.opsTask.deleteMany({where:{OR:[{facility:whKey},{workspaceId:{in:[...createdWorkspaceIds]}}]}}).catch(()=>{});
    await db.goodsReceiptCorrection.deleteMany({where:{receiptId:receiptAId||undefined}}).catch(()=>{});
    await db.goodsReceipt.deleteMany({where:{workspaceId:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.pickupRequest.deleteMany({where:{workspaceId:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.notificationDelivery.deleteMany({where:{workspaceId:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.notificationPreference.deleteMany({where:{workspaceId:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.invoicePaymentRecord.deleteMany({where:{invoiceId:invoiceBId||undefined}}).catch(()=>{});
    await db.workspaceInvoice.deleteMany({where:{workspaceId:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.usageEvent.deleteMany({where:{workspaceId:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.workspaceSubscription.deleteMany({where:{workspaceId:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.sellerExpectedStock.deleteMany({where:{workspaceId:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.inventoryImportBatch.deleteMany({where:{workspaceId:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.bookingQrRef.deleteMany({where:{bookingKey:{in:[...createdBookingKeys]}}}).catch(()=>{});
    await db.warehouseInventory.deleteMany({where:{warehouse:{in:[...createdWarehouses]}}}).catch(()=>{});
    await db.storageAllocation.deleteMany({where:{warehouse:{in:[...createdWarehouses]}}}).catch(()=>{});
    await db.warehouseSpaceHold.deleteMany({where:{warehouse:{in:[...createdWarehouses]}}}).catch(()=>{});
    await db.staffFacilityAccess.deleteMany({where:{warehouse:{in:[...createdWarehouses]}}}).catch(()=>{});
    await db.facilityRatePolicy.deleteMany({where:{warehouse:{in:[...createdWarehouses]}}}).catch(()=>{});
    await db.facilityRateHistory.deleteMany({where:{warehouse:{in:[...createdWarehouses]}}}).catch(()=>{});
    await db.storagePosition.deleteMany({where:{warehouse:{in:[...createdWarehouses]}}}).catch(()=>{});
    await db.warehouseLayout.deleteMany({where:{warehouse:{in:[...createdWarehouses]}}}).catch(()=>{});
    await db.workspace.deleteMany({where:{id:{in:[...createdWorkspaceIds]}}}).catch(()=>{});
    await db.entry.deleteMany({where:{kind:'warehouse',key:{in:[...createdWarehouses]}}}).catch(()=>{});
    await db.entry.deleteMany({where:{kind:'booking',key:{in:[...createdBookingKeys]}}}).catch(()=>{});
    await db.user.deleteMany({where:{email:{in:[...createdEmails]}}}).catch(()=>{});
  });

  // 1. Complete Seller Journey: create workspaces, invite teammate, book storage
  await t.test('Journey + A: Workspace creation, team invite, multi-workspace switch & cross-tenant isolation',async()=>{
    const cA=await apiCall('saas/workspaces',{name:'Alpha Test Co'},sellerA.cookie);
    assert.equal(cA.status,201);
    const wsA=await cA.json();
    wsAId=wsA.id;
    createdWorkspaceIds.add(wsAId);

    const cA2=await apiCall('saas/workspaces',{name:'Alpha Branch Two'},sellerA.cookie);
    assert.equal(cA2.status,201);
    const wsA2=await cA2.json();
    wsASecondId=wsA2.id;
    createdWorkspaceIds.add(wsASecondId);

    // Switch back to Alpha Test Co
    const sw=await apiCall('saas/workspaces/switch',{workspaceId:wsAId},sellerA.cookie);
    assert.equal(sw.status,200);

    // Invite opsTeammate as SELLER_OPS and accept
    const invRes=await apiCall('saas/workspaces/invites',{email:opsTeammate.email,role:'SELLER_OPS'},sellerA.cookie);
    assert.equal(invRes.status,201);
    const invData=await invRes.json();
    const accRes=await apiCall('saas/workspaces/invites/accept',{token:invData.inviteToken},opsTeammate.cookie);
    assert.equal(accRes.status,200);

    // OpsTeammate lacks team:manage & billing:read permissions
    const opsBilling=await apiCall('saas/billing',undefined,opsTeammate.cookie);
    assert.equal(opsBilling.status,403);

    // Seller B creates own workspace
    const cB=await apiCall('saas/workspaces',{name:'Beta Secret Co'},sellerB.cookie);
    assert.equal(cB.status,201);
    wsBId=(await cB.json()).id;
    createdWorkspaceIds.add(wsBId);

    // Seed confirmed booking A (10 cartons, 2 days, ₹20 total / ₹2000 paise) in A-01 for Seller A
    bookingAKey=`ZB-${tag.toUpperCase()}A1`;
    bookingBKey=`ZB-${tag.toUpperCase()}B1`;
    createdBookingKeys.add(bookingAKey);
    createdBookingKeys.add(bookingBKey);

    await save(db,'booking',bookingAKey,{
      facility:whKey,facilityName:'SaaS Acceptance Hub',workspaceId:wsAId,company:'Alpha Test Co',
      description:'Alpha apparel 10 cartons',positionCodes:['A-01'],start:today,end:d2,days:2,
      quantity:10,received:0,balance:0,total:2000,amount:0,status:'confirmed',mapped:true,
      appointmentDate:today,time:'10:00',
      acceptedBillingPolicy:{storageBillingBasis:'RESERVED',palletDayRatePaise:1000,timezone:'Asia/Kolkata',partialDayRule:'CEIL_FULL_DAY',acceptedAt:new Date().toISOString()},
    },sellerA.id);
    await db.storageAllocation.create({
      data:{warehouse:whKey,position:'A-01',start:asDate(today),end:asDate(d2),kind:'booking',bookingKey:bookingAKey,ownerId:sellerA.id,workspaceId:wsAId},
    });
    const qrA=await apiCall(`saas/bookings/${bookingAKey}/qr`,undefined,sellerA.cookie);
    assert.equal(qrA.status,200);
    bookingQrToken=(await qrA.json()).token;
    assert.ok(bookingQrToken.startsWith('ZQR-'));

    // Seed confirmed booking B + receipt + invoice for Seller B
    await save(db,'booking',bookingBKey,{
      facility:whKey,facilityName:'SaaS Acceptance Hub',workspaceId:wsBId,company:'Beta Secret Co',
      description:'Beta confidential stock',positionCodes:['A-02'],start:today,end:d2,days:2,
      quantity:10,received:8,balance:8,total:20000,amount:10000,paidAt:new Date().toISOString(),status:'confirmed',mapped:true,
      appointmentDate:today,time:'11:00',
      acceptedBillingPolicy:{storageBillingBasis:'RESERVED',palletDayRatePaise:1000,timezone:'Asia/Kolkata',partialDayRule:'CEIL_FULL_DAY',acceptedAt:new Date().toISOString()},
    },sellerB.id);
    await db.storageAllocation.create({
      data:{warehouse:whKey,position:'A-02',start:asDate(today),end:asDate(d2),kind:'booking',bookingKey:bookingBKey,ownerId:sellerB.id,workspaceId:wsBId},
    });
    const rBRes=await apiCall('saas/receiving/confirm',{
      refOrQr:bookingBKey,idempotencyKey:`b-rcpt-${tag}`,receivedQty:8,damagedQty:0,storageLocation:'A-02',
    },staffWh.cookie);
    assert.equal(rBRes.status,201);
    const receiptB=(await rBRes.json()).receipt;

    const invBRes=await apiCall('saas/billing/invoices/generate',{},sellerB.cookie);
    assert.equal(invBRes.status,200);
    invoiceBId=(await invBRes.json()).invoice.id;

    // ACCEPTANCE A: Seller A cannot open Seller B's booking, receipt, CSV export, invoice, or briefing even with valid IDs!
    assert.equal((await apiCall(`saas/bookings/${bookingBKey}`,undefined,sellerA.cookie)).status,404);
    assert.equal((await apiCall(`saas/receipts/${receiptB.id}`,undefined,sellerA.cookie)).status,404);
    assert.equal((await apiCall(`saas/billing/invoices/${invoiceBId}`,undefined,sellerA.cookie)).status,404);
    assert.equal((await apiCall('saas/workspaces/team',undefined,sellerA.cookie,{'x-workspace-id':wsBId})).status,403);
    assert.equal((await apiCall('saas/inventory/export',undefined,sellerA.cookie,{'x-workspace-id':wsBId})).status,403);
  });

  // Scenario B: Split delivery + double submission idempotency
  await t.test('B: QR check-in split delivery (8/10 submitted twice + remaining 2 resolves task)',async()=>{
    const idem1=`idem-b1-${tag}`;
    const payload1={
      refOrQr:bookingQrToken,
      idempotencyKey:idem1,
      storageLocation:'A-01',
      discrepancyNote:'Truck 1 carried 8 of 10',
      items:[{sku:'SKU-ALPHA-1',title:'Alpha Box',expectedQty:10,receivedQty:8,damagedQty:0,position:'A-01'}],
    };
    const r1=await apiCall('saas/receiving/confirm',payload1,staffWh.cookie);
    assert.equal(r1.status,201);
    const d1=await r1.json();
    assert.equal(d1.idempotentReplay,false);
    assert.equal(d1.receipt.receivedQty,8);
    assert.equal(d1.discrepancyRemaining,2);
    receiptAId=d1.receipt.id;

    // Duplicate retry with same idempotencyKey -> creates ZERO extra receipt or stock
    const r1Replay=await apiCall('saas/receiving/confirm',payload1,staffWh.cookie);
    assert.equal(r1Replay.status,201);
    const d1Replay=await r1Replay.json();
    assert.equal(d1Replay.idempotentReplay,true);
    assert.equal(d1Replay.receipt.id,receiptAId);

    const invAfter8=await db.warehouseInventory.findUnique({
      where:{bookingKey_position_sku:{bookingKey:bookingAKey,position:'A-01',sku:'SKU-ALPHA-1'}},
    });
    assert.equal(invAfter8?.received,8);

    // One discrepancy task created for missing 2
    const discTasks=await db.opsTask.findMany({where:{bookingKey:bookingAKey,category:'DISCREPANCY'}});
    assert.equal(discTasks.length,1);
    assert.match(discTasks[0].title,/2 missing/);
    assert.equal(discTasks[0].status,'OPEN');

    // Receive remaining 2 tomorrow -> total 10 and discrepancy task becomes RESOLVED
    const r2=await apiCall('saas/receiving/confirm',{
      refOrQr:bookingQrToken,
      idempotencyKey:`idem-b2-${tag}`,
      storageLocation:'A-01',
      items:[{sku:'SKU-ALPHA-1',title:'Alpha Box',expectedQty:2,receivedQty:2,damagedQty:0,position:'A-01'}],
    },staffWh.cookie);
    assert.equal(r2.status,201);

    const invAfter10=await db.warehouseInventory.findUnique({
      where:{bookingKey_position_sku:{bookingKey:bookingAKey,position:'A-01',sku:'SKU-ALPHA-1'}},
    });
    assert.equal(invAfter10?.received,10);

    const resolvedTasks=await db.opsTask.findMany({where:{bookingKey:bookingAKey,category:'DISCREPANCY'}});
    assert.equal(resolvedTasks.length,1);
    assert.equal(resolvedTasks[0].status,'RESOLVED');
  });

  // Scenario C: Partial pickup request keeps onsite at 10 until staff confirm handover -> 7
  await t.test('C: Pickup request holds inventory at 10 until staff handover reduces onsite to 7',async()=>{
    const pRes=await apiCall('saas/pickups',{
      bookingKey:bookingAKey,
      slotDate:today,
      slotTime:'15:00',
      items:[{sku:'SKU-ALPHA-1',position:'A-01',quantity:3}],
    },opsTeammate.cookie);
    assert.equal(pRes.status,201,await pRes.clone().text());
    const pickup=await pRes.json();

    const invBefore=await db.warehouseInventory.findUnique({
      where:{bookingKey_position_sku:{bookingKey:bookingAKey,position:'A-01',sku:'SKU-ALPHA-1'}},
    });
    assert.equal(invBefore!.received-invBefore!.dispatched,10);

    const hRes=await apiCall(`saas/pickups/${pickup.id}/handover`,{note:'Loaded on KA01 truck'},staffWh.cookie);
    assert.equal(hRes.status,200,await hRes.clone().text());

    const invAfter=await db.warehouseInventory.findUnique({
      where:{bookingKey_position_sku:{bookingKey:bookingAKey,position:'A-01',sku:'SKU-ALPHA-1'}},
    });
    assert.equal(invAfter!.dispatched,3);
    assert.equal(invAfter!.received-invAfter!.dispatched,7);
  });

  // Scenario D: Exact integer-paise storage policy math (RESERVED vs OCCUPIED + prepaid credit)
  await t.test('D: Reserved (₹200 -> ₹100 due) vs Occupied (₹160 -> ₹60 due) capacity billing',async()=>{
    const reservedCalc=computeStorageCharge({
      billingBasis:'RESERVED',
      reservedUnits:10,
      occupiedUnits:8,
      days:2,
      unitRatePaise:1000,
      prepaidCreditPaise:10000,
    });
    assert.equal(reservedCalc.storageSubtotalPaise,20000);
    assert.equal(reservedCalc.balanceDuePaise,10000);

    const occupiedCalc=computeStorageCharge({
      billingBasis:'OCCUPIED',
      reservedUnits:10,
      occupiedUnits:8,
      days:2,
      unitRatePaise:1000,
      prepaidCreditPaise:10000,
    });
    assert.equal(occupiedCalc.storageSubtotalPaise,16000);
    assert.equal(occupiedCalc.balanceDuePaise,6000);

    // Also verify against live DB workspace charges on Seller B (10 reserved, 8 occupied, 2 days @ ₹10/day + dynamic SaaS GST, ₹100 prepaid)
    const liveCfg=await getSiteConfig();
    const expectedTaxPaise=Math.round(20000*liveCfg.tax.defaultSaasGstPct/100);
    const expectedDuePaise=20000+expectedTaxPaise-10000;
    const liveCharges=await getWorkspaceCurrentCharges(wsBId);
    assert.equal(liveCharges.usagePaise,20000);
    assert.equal(liveCharges.taxPaise,expectedTaxPaise);
    assert.equal(liveCharges.prepaidCreditPaise,10000);
    assert.equal(liveCharges.balanceDuePaise,expectedDuePaise);
  });

  // Scenario E: Idempotent invoice generation & Razorpay webhook payment replay
  await t.test('E: Duplicate invoice generation and replayed payment webhook are strictly idempotent',async()=>{
    const gen1=await apiCall('saas/billing/invoices/generate',{},sellerA.cookie);
    const gen2=await apiCall('saas/billing/invoices/generate',{},sellerA.cookie);
    assert.equal(gen1.status,200);
    assert.equal(gen2.status,200);
    const i1=(await gen1.json()).invoice;
    const i2=(await gen2.json()).invoice;
    assert.equal(i1.id,i2.id);

    const allInvs=await db.workspaceInvoice.findMany({where:{workspaceId:wsAId,periodKey:i1.periodKey}});
    assert.equal(allInvs.length,1);

    // Test webhook payment idempotency on Seller B's balance due invoice (incl. dynamic SaaS GST)
    const invBBefore=await db.workspaceInvoice.findUnique({where:{id:invoiceBId}});
    const dueAmountPaise=invBBefore!.balanceDuePaise;
    const payId=`pay_test_${tag}`;
    const secret=process.env.RAZORPAY_WEBHOOK_SECRET||randomBytes(16).toString('hex');
    process.env.RAZORPAY_WEBHOOK_SECRET=secret;
    const webhookBody=JSON.stringify({
      event:'payment.captured',
      payload:{
        payment:{
          entity:{
            id:payId,
            amount:dueAmountPaise,
            currency:'INR',
            status:'captured',
            method:'upi',
            notes:{type:'workspace_invoice',invoiceId:invoiceBId},
          },
        },
      },
    });
    const sig=createHmac('sha256',secret).update(webhookBody).digest('hex');

    const w1=await handle(new Request(`${base}/api/webhook/razorpay`,{method:'POST',headers:{'x-razorpay-signature':sig,'x-razorpay-event-id':'evt1'},body:webhookBody}),['webhook','razorpay']);
    const w2=await handle(new Request(`${base}/api/webhook/razorpay`,{method:'POST',headers:{'x-razorpay-signature':sig,'x-razorpay-event-id':'evt2'},body:webhookBody}),['webhook','razorpay']);
    assert.equal(w1.status,200);
    assert.equal(w2.status,200);

    const paymentRows=await db.invoicePaymentRecord.findMany({where:{providerPaymentId:payId}});
    assert.equal(paymentRows.length,1);
    const updatedInv=await db.workspaceInvoice.findUnique({where:{id:invoiceBId}});
    assert.equal(updatedInv?.paidPaise,dueAmountPaise);
    assert.equal(updatedInv?.balanceDuePaise,0);

    // Direct call replay also preserves single record
    const rDirect=await recordInvoicePayment({invoiceId:invoiceBId,providerPaymentId:payId,amountPaise:dueAmountPaise,method:'upi'});
    assert.equal(rDirect.idempotentReplay,true);
  });

  // Scenario F: Concurrent extension race on final available capacity -> max 1 succeeds
  await t.test('F: Concurrent booking extension race for last capacity lets at most one succeed',async()=>{
    // Reserve position A-01 for Seller B starting at d4..d6, leaving ONLY d2..d4 open as final extension capacity!
    await db.storageAllocation.create({
      data:{warehouse:whKey,position:'A-01',start:asDate(d4),end:asDate(d6),kind:'booking',bookingKey:bookingBKey,ownerId:sellerB.id,workspaceId:wsBId},
    });
    // Now Seller A tries two simultaneous extensions on A-01 into [d2, d4) — first moves bookingA.end from d2 -> d4; second conflicts because bookingA.end is now d4 (cannot re-extend to d4 OR into occupied d4..d6)!
    // Even better: create a blocking competing booking on d2..d4 via concurrent calls where Seller A extends bookingA to d4 while Seller B tries to hold/allocate A-01 on d2..d4, OR two concurrent requests by opsTeammate & sellerA extending bookingA to d3/d4 vs Seller B reserving d2..d4:
    const [ext1,ext2]=await Promise.all([
      apiCall(`saas/bookings/${bookingAKey}/extend`,{newEnd:d4},sellerA.cookie),
      apiCall(`saas/bookings/${bookingAKey}/extend`,{newEnd:d4},opsTeammate.cookie),
    ]);
    const statuses=[ext1.status,ext2.status].sort();
    assert.deepEqual(statuses,[200,400].sort()); // First extends to d4 (200); second sees currentEnd === d4 and fails cleanly!

    // Also attempt extension into Seller B's already-allocated d4..d6 -> strictly rejected with 409 Conflict!
    const blockedExt=await apiCall(`saas/bookings/${bookingAKey}/extend`,{newEnd:d6},sellerA.cookie);
    assert.equal(blockedExt.status,409);
    const blockedJson=await blockedExt.json();
    assert.match(blockedJson.error,/no longer available/i);
  });

  // Scenario G: Zeni Hinglish briefing matches Seller dashboard & workspace switching prevents prior leakage
  await t.test('G: Zeni Hinglish briefing matches workspace inbox and isolates switched workspaces',async()=>{
    // Reopen an expiring booking prompt by setting a partial receipt in Seller A or expiring date = tomorrow
    const tomorrow=iso(new Date(asDate(today).getTime()+86400_000));
    await db.opsTask.upsert({
      where:{dedupeKey:`briefing-test:${bookingAKey}`},
      create:{
        dedupeKey:`briefing-test:${bookingAKey}`,
        facility:whKey,workspaceId:wsAId,bookingKey:bookingAKey,category:'EXPIRING_BOOKING',
        title:`Booking ${bookingAKey} ending soon`,issue:`Ends ${tomorrow}`,dueAt:new Date(),status:'OPEN',
        nextActionLabel:'Check extension',nextActionHref:`/seller/warehouses?booking=${bookingAKey}`,
      },
      update:{status:'OPEN'},
    });

    const chat1=await apiCall('chat',{message:'Aaj mujhe kya dekhna hai?',locale:'auto'},sellerA.cookie);
    assert.equal(chat1.status,200,await chat1.clone().text());
    const c1Json=await chat1.json();
    assert.ok(Array.isArray(c1Json.actions));
    assert.ok(c1Json.actions.length>=1&&c1Json.actions.length<=2);
    assert.ok(c1Json.answer.includes(bookingAKey));

    // Switch Seller A to their clean second workspace Alpha Branch Two -> briefing must NOT mention bookingAKey!
    const sw2=await apiCall('saas/workspaces/switch',{workspaceId:wsASecondId},sellerA.cookie);
    assert.equal(sw2.status,200);

    const chat2=await apiCall('chat',{message:'Aaj mujhe kya dekhna hai?',locale:'auto'},sellerA.cookie);
    assert.equal(chat2.status,200);
    const c2Json=await chat2.json();
    assert.equal(c2Json.answer.includes(bookingAKey),false,'Switched workspace leaked prior booking');

    // Trying to pass previous conversation ID from wsA while switched to wsA2 is blocked 403
    if(c1Json.conversation) {
      const leak=await apiCall('chat',{message:'Hello',conversation:c1Json.conversation},sellerA.cookie);
      assert.equal(leak.status,403);
    }
  });

  // Scenario H: Duplicate CSV import idempotency + notification outage resiliency & retry
  await t.test('H: Duplicate CSV import does not duplicate inventory and notification outage stays retryable',async()=>{
    await apiCall('saas/workspaces/switch',{workspaceId:wsAId},sellerA.cookie);
    const csv=`warehouse,sku,title,unit,expected_qty\n${whKey},CSV-TEST-1,Cotton Hoodie,cartons,12\n`;

    const p1=await apiCall('saas/inventory/csv-preview',{fileName:'stock.csv',csvText:csv},sellerA.cookie);
    assert.equal(p1.status,200);
    assert.equal((await p1.json()).validCount,1);

    const c1=await apiCall('saas/inventory/csv-commit',{fileName:'stock.csv',csvText:csv},sellerA.cookie);
    assert.equal(c1.status,201);
    const c1Data=await c1.json();
    assert.equal(c1Data.idempotentReplay,false);

    // Second import of exact same CSV -> idempotent replay, expectedQty stays 12 (NOT 24!)
    const c2=await apiCall('saas/inventory/csv-commit',{fileName:'stock.csv',csvText:csv},sellerA.cookie);
    assert.equal(c2.status,201);
    assert.equal((await c2.json()).idempotentReplay,true);

    const expRow=await db.sellerExpectedStock.findUnique({
      where:{workspaceId_warehouse_sku:{workspaceId:wsAId,warehouse:whKey,sku:'CSV-TEST-1'}},
    });
    assert.equal(expRow?.expectedQty,12);

    // Expected CSV stock did NOT leak into physical WarehouseInventory
    const physRow=await db.warehouseInventory.findFirst({where:{workspaceId:wsAId,sku:'CSV-TEST-1'}});
    assert.equal(physRow,null);

    // Notification provider outage leaves retryable FAILED email delivery and preserves business flow
    process.env.ZYNTEK_SIMULATE_NOTIFICATION_OUTAGE='1';
    try {
      const deliveries=await dispatchWorkspaceNotification({
        workspaceId:wsAId,
        eventType:'goods_received',
        dedupeKey:`outage-test-${tag}`,
        title:'Test outage notification',
        message:'Testing resilient notification logging.',
        actionHref:'/seller/warehouses',
        emailRecipient:sellerA.email??undefined,
      });
      const failedEmail=deliveries.find(d=>d.channel==='EMAIL');
      assert.ok(failedEmail);
      assert.equal(failedEmail.status,'FAILED');
      assert.match(failedEmail.lastError??'',/outage/i);

      // Recover outage and retry successfully
      delete process.env.ZYNTEK_SIMULATE_NOTIFICATION_OUTAGE;
      const retried=await retryFailedNotification(wsAId,failedEmail.id);
      assert.equal(retried.status,'DELIVERED');
      assert.equal(retried.attempts,2);
    } finally {
      delete process.env.ZYNTEK_SIMULATE_NOTIFICATION_OUTAGE;
    }
  });
});
