import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {db,get} from '@backend/db/db';
import {
  getRazorpayDiagnostics,
  signLocalSandboxPayment,
  testRazorpayConnection,
  verifyLocalSandboxPayment,
  verifyRazorpayHmac,
} from '@backend/commerce/razorpay-server';
import {
  buildOrderOrBookingWhatsAppMessage,
  buildProductWhatsAppMessage,
  buildWarehouseWhatsAppMessage,
  buildWhatsAppUrl,
  formatWhatsAppE164,
  normalizeWhatsAppDigits,
} from '@shared/whatsapp-shared';
import {sendWhatsAppMessage} from '@backend/ops/whatsapp-server';

const origin=process.env.TEST_APP_URL??'http://localhost:3000';

test('Razorpay HMAC-SHA256 verification accepts valid signatures and rejects tampered payloads',()=>{
  const secret='test_webhook_secret_zyntek_2026';
  const orderId='order_Test123456';
  const paymentId='pay_Test987654';
  const payload=`${orderId}|${paymentId}`;
  const validSig=createHmac('sha256',secret).update(payload).digest('hex');

  assert.equal(verifyRazorpayHmac(payload,validSig,secret),true);
  assert.equal(verifyRazorpayHmac(payload,validSig.replace(/^./,validSig[0]==='a'?'b':'a'),secret),false);
  assert.equal(verifyRazorpayHmac(`${orderId}|pay_Other`,validSig,secret),false);
  assert.equal(verifyRazorpayHmac(payload,'not-a-valid-hex-sig',secret),false);
  assert.equal(verifyRazorpayHmac(payload,validSig,undefined),false);

  // Local signed sandbox HMAC verification
  const sbSig=signLocalSandboxPayment(orderId,paymentId);
  assert.equal(verifyLocalSandboxPayment(orderId,paymentId,sbSig),true);
  assert.equal(verifyLocalSandboxPayment(orderId,paymentId,'0'.repeat(64)),false);
});

test('Razorpay diagnostics and connectivity self-test report accurate mode and status',async()=>{
  const diag=getRazorpayDiagnostics();
  assert.ok(['LIVE','TEST','SANDBOX_FALLBACK'].includes(diag.mode));
  const result=await testRazorpayConnection();
  assert.equal(result.ok,true,`Expected Razorpay self-test to pass in local env: ${result.message}`);
  assert.ok(result.latencyMs>=0);
});

test('Both /api/webhook/razorpay and /api/webhooks/razorpay reject invalid signatures',async()=>{
  const sampleBody=JSON.stringify({event:'payment.captured',payload:{payment:{entity:{id:'pay_fake',order_id:'order_fake',amount:10000,currency:'INR',status:'captured'}}}});
  for(const path of ['/api/webhook/razorpay','/api/webhooks/razorpay']) {
    const res=await fetch(origin+path,{
      method:'POST',
      headers:{'content-type':'application/json','x-razorpay-signature':'0'.repeat(64)},
      body:sampleBody,
    });
    assert.equal(res.status,400,`Expected 400 on invalid signature for ${path}, got ${res.status}`);
  }
});

test('Product checkout order + verify works end-to-end and Admin Razorpay/WhatsApp endpoints enforce RBAC',async()=>{
  const id='rzp-wa-'+randomUUID().slice(0,8);
  const email=`${id}@example.invalid`;
  const password=`Pass!${randomUUID().slice(0,12)}9A`;
  const headers={origin,'content-type':'application/json'};
  const post=(path:string,body:unknown,cookie?:string)=>fetch(origin+'/api/'+path,{
    method:'POST',
    headers:{...headers,...(cookie?{cookie}:{})},
    body:JSON.stringify(body),
  });
  let createdOrderRef='';
  let createdProviderOrder='';
  let createdPaymentId='';
  let createdTestWaLogId='';

  try {
    // Register standard customer
    const reg=await post('register',{email,name:'Checkout Verifier',password});
    assert.equal(reg.status,200,await reg.clone().text());
    const cookie=reg.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);

    // Non-admin must be rejected on Razorpay & WhatsApp admin endpoints
    assert.equal((await fetch(origin+'/api/admin/razorpay/status',{headers:{cookie}})).status,403);
    assert.equal((await post('admin/razorpay/test',{},cookie)).status,403);
    assert.equal((await fetch(origin+'/api/admin/whatsapp/status',{headers:{cookie}})).status,403);
    assert.equal((await post('admin/whatsapp/test',{phone:'9876543210'},cookie)).status,403);

    // Product quote + checkout order + verify in local sandbox mode
    const quoteRes=await post('quote/order',{
      items:[{product:'tamper-evident-courier-bags-200',quantity:1}],
      address:'Plot 14, Industrial Area, Ranchi, Jharkhand 834001',
    },cookie);
    assert.equal(quoteRes.status,200,await quoteRes.clone().text());
    const quote=await quoteRes.json();
    assert.ok(Number.isSafeInteger(quote.amount)&&quote.amount>=100);
    assert.ok(typeof quote.token==='string');

    const orderRes=await post('checkout/order',{
      items:[{product:'tamper-evident-courier-bags-200',quantity:1}],
      address:'Plot 14, Industrial Area, Ranchi, Jharkhand 834001',
      token:quote.token,
    },cookie);
    assert.equal(orderRes.status,201,await orderRes.clone().text());
    const orderData=await orderRes.json();
    createdOrderRef=orderData.reference;
    createdProviderOrder=orderData.order;
    assert.ok(orderData.reference.startsWith('ZO-'));
    assert.equal(orderData.amount,quote.amount);

    if(orderData.sandbox&&orderData.sandboxPaymentId&&orderData.sandboxSignature) {
      createdPaymentId=orderData.sandboxPaymentId;
      // Tampered signature must fail
      const badVerify=await post('checkout/verify',{
        order:orderData.order,
        payment:orderData.sandboxPaymentId,
        signature:'0'.repeat(64),
      },cookie);
      assert.equal(badVerify.status,400);

      // Valid signed sandbox verification confirms order
      const okVerify=await post('checkout/verify',{
        order:orderData.order,
        payment:orderData.sandboxPaymentId,
        signature:orderData.sandboxSignature,
      },cookie);
      assert.equal(okVerify.status,200,await okVerify.clone().text());
      const confirmedOrder=await get('order',createdOrderRef);
      assert.equal(confirmedOrder?.status,'paid');
    }

    // Elevate to super-admin and verify Razorpay + WhatsApp admin endpoints
    await db.user.update({where:{email},data:{role:'super-admin'}});
    const rzpStatus=await fetch(origin+'/api/admin/razorpay/status',{headers:{cookie}});
    assert.equal(rzpStatus.status,200);
    const rzpStatusJson=await rzpStatus.json();
    assert.ok(rzpStatusJson.diagnostics?.mode);

    const rzpTest=await post('admin/razorpay/test',{},cookie);
    assert.equal(rzpTest.status,200,await rzpTest.clone().text());
    const rzpTestJson=await rzpTest.json();
    assert.equal(rzpTestJson.ok,true);

    const waStatus=await fetch(origin+'/api/admin/whatsapp/status',{headers:{cookie}});
    assert.equal(waStatus.status,200);
    const waStatusJson=await waStatus.json();
    assert.ok(waStatusJson.whatsapp?.providerMode);

    const waTest=await post('admin/whatsapp/test',{phone:'9876543210'},cookie);
    assert.equal(waTest.status,200,await waTest.clone().text());
    const waTestJson=await waTest.json();
    assert.equal(waTestJson.ok,true);
    assert.equal(waTestJson.recipient,'+919876543210');
    createdTestWaLogId=waTestJson.logId??'';
  } finally {
    if(createdOrderRef) {
      await db.paymentTransaction.deleteMany({where:{OR:[...(createdProviderOrder?[{razorpayOrderId:createdProviderOrder}]:[]),...(createdPaymentId?[{razorpayPaymentId:createdPaymentId}]:[])]}}).catch(()=>{});
      await db.order.deleteMany({where:{orderNumber:createdOrderRef}}).catch(()=>{});
      await db.entry.deleteMany({where:{OR:[
        {kind:'order',key:createdOrderRef},
        ...(createdProviderOrder?[{kind:'provider-order',key:createdProviderOrder}]:[]),
        ...(createdPaymentId?[{kind:'payment',key:createdPaymentId}]:[]),
        {kind:'notification',data:{path:['reference'],equals:createdOrderRef}},
      ]}}).catch(()=>{});
      // Restore stock by +1 if order was paid
      const prd=await get('product','tamper-evident-courier-bags-200');
      if(prd&&createdPaymentId&&typeof prd.stock==='number') {
        await db.entry.update({
          where:{kind_key:{kind:'product',key:'tamper-evident-courier-bags-200'}},
          data:{data:{...prd,stock:prd.stock+1}},
        }).catch(()=>{});
      }
    }
    if(createdTestWaLogId) {
      await db.notificationLog.deleteMany({where:{id:createdTestWaLogId}}).catch(()=>{});
    }
    await db.user.deleteMany({where:{email}}).catch(()=>{});
    await db.$disconnect();
  }
});

test('WhatsApp phone normalizer, wa.me URL builders, and idempotent outbox dispatch work cleanly',async()=>{
  assert.equal(normalizeWhatsAppDigits('9876543210'),'919876543210');
  assert.equal(normalizeWhatsAppDigits('+91 98765-43210'),'919876543210');
  assert.equal(normalizeWhatsAppDigits('09876543210'),'919876543210');
  assert.equal(normalizeWhatsAppDigits('919876543210'),'919876543210');
  assert.equal(normalizeWhatsAppDigits('123'),null);
  assert.equal(formatWhatsAppE164('9876543210'),'+919876543210');

  const prdMsg=buildProductWhatsAppMessage({title:'4x6 Labels',sku:'ZYN-LBL-406',priceLabel:'₹649'});
  assert.match(prdMsg,/4x6 Labels/);
  assert.match(prdMsg,/ZYN-LBL-406/);

  const whMsg=buildWarehouseWhatsAppMessage({warehouseTitle:'Ranchi Hub',city:'Ranchi'});
  assert.match(whMsg,/Ranchi Hub/);

  const trackMsg=buildOrderOrBookingWhatsAppMessage({reference:'ZB-123456',kind:'booking',facilityOrSummary:'Ranchi Hub'});
  assert.match(trackMsg,/ZB-123456/);

  const url=buildWhatsAppUrl('9876543210',prdMsg);
  assert.ok(url?.startsWith('https://wa.me/919876543210?text='));
  assert.equal(buildWhatsAppUrl('',prdMsg),null);

  // Server WhatsApp outbox dispatch + idempotency
  const dedupeKey=`wa-unit-test:${randomUUID()}`;
  try {
    const first=await sendWhatsAppMessage({
      recipient:'9876543210',
      eventType:'unit_test_whatsapp',
      subject:'Unit Test WhatsApp',
      text:'Testing ZYNTEK WhatsApp outbox delivery.',
      idempotencyKey:dedupeKey,
    });
    assert.ok(first?.log);
    assert.equal(first.log.channel,'WHATSAPP');
    assert.equal(first.log.recipient,'+919876543210');
    assert.ok(['SENT','SIMULATED_DEV'].includes(first.log.status));

    const second=await sendWhatsAppMessage({
      recipient:'9876543210',
      eventType:'unit_test_whatsapp',
      subject:'Unit Test WhatsApp',
      text:'Duplicate attempt should return same record.',
      idempotencyKey:dedupeKey,
    });
    assert.equal(second?.log.id,first.log.id);
    assert.equal(second?.deduplicated,true);
  } finally {
    await db.notificationLog.deleteMany({where:{idempotencyKey:dedupeKey}}).catch(()=>{});
    await db.$disconnect();
  }
});
