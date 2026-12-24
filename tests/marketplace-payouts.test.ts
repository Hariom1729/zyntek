import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {test} from 'node:test';
import {applyRefundUpdate,confirmPayment,openCheckout,quoteCart,quoteToken} from '@backend/commerce/commerce';
import {hashPassword,isEncrypted} from '@backend/db/crypto';
import {db} from '@backend/db/db';
import {createSessionRecord,sessionName} from '@backend/auth/auth';
import {runEscrowEligibilityRelease} from '@backend/ops/jobs';
import {
  attemptRouteTransfersForOrder,
  reverseOrderSellerPayouts,
  settleSellerPayouts,
} from '@backend/commerce/marketplace-payouts';
import {computeSellerItemSplit,resolveCommissionRateBps} from '@shared/marketplace-payouts-shared';
import {syncOrderRecord} from '@backend/commerce/normalized-commerce';
import {setRouteAdapterForTests} from '@backend/commerce/razorpay-server';
import {getSiteConfig,saveSiteConfig} from '@backend/admin/site-config';

const origin=process.env.TEST_APP_URL??'http://localhost:3000';
const tag='mktpay-'+randomBytes(4).toString('hex');

async function registerUser(name:string,opts:{accountType?:'customer'|'seller';role?:string}={}) {
  const email=`${tag}-${name}`.toLowerCase()+'@example.invalid';
  const role=opts.role??(opts.accountType==='seller'?'seller':'customer');
  const row=await db.user.create({
    data:{
      email,
      name,
      role,
      passwordHash:await hashPassword(`Pass!${randomBytes(12).toString('hex')}`),
    },
  });
  if(opts.accountType==='seller') {
    await db.sellerProfile.create({
      data:{
        userId:row.id,
        businessName:`${name} Business`,
        verificationStatus:'UNVERIFIED',
      },
    });
  }
  const sess=await createSessionRecord({id:row.id,role:row.role});
  return {user:row,email,cookie:`${sessionName}=${sess.token}`};
}

test('pure commission precedence and integer-paise split math hold with zero floating-point drift',()=>{
  const cfg={
    defaultCommissionPct:10,
    commissionGstPct:18,
    tcsEnabled:true,
    tcsPct:0.5,
    categoryCommissionOverrides:{Packaging:8,'Warehouse Hardware':12},
  };
  assert.equal(resolveCommissionRateBps({sellerUserId:null,category:'Packaging',sellerOverrideBps:500,marketplaceConfig:cfg}),0);
  assert.equal(resolveCommissionRateBps({sellerUserId:'u1',category:'Packaging',sellerOverrideBps:500,marketplaceConfig:cfg}),500);
  assert.equal(resolveCommissionRateBps({sellerUserId:'u1',category:'packaging',sellerOverrideBps:null,marketplaceConfig:cfg}),800);
  assert.equal(resolveCommissionRateBps({sellerUserId:'u1',category:'Other',sellerOverrideBps:null,marketplaceConfig:cfg}),1000);

  const adminSplit=computeSellerItemSplit({
    sellerUserId:null,
    grossPaise:100_000,
    commissionRateBps:1000,
    commissionGstPct:18,
    tcsEnabled:true,
    tcsPct:0.5,
  });
  assert.equal(adminSplit.sellerNetPaise,0);
  assert.equal(adminSplit.commissionPaise,0);

  // ₹1,000.00 gross @ 10% comm + 18% comm GST + 0.5% TCS => 10000 comm + 1800 gst + 500 tcs = 12300 => net 87700 paise
  const sellerSplit=computeSellerItemSplit({
    sellerUserId:'seller-1',
    grossPaise:100_000,
    commissionRateBps:1000,
    commissionGstPct:18,
    tcsEnabled:true,
    tcsPct:0.5,
  });
  assert.equal(sellerSplit.commissionPaise,10_000);
  assert.equal(sellerSplit.commissionGstPaise,1_800);
  assert.equal(sellerSplit.tcsPaise,500);
  assert.equal(sellerSplit.sellerNetPaise,87_700);
});

test('static security boundary: zero use-client files import server payout, crypto, pii, or pdf-lib modules',async()=>{
  const scanDirs=[join(process.cwd(),'frontend','components'),join(process.cwd(),'frontend','lib'),join(process.cwd(),'ml','client')];
  const forbidden=/@backend\/|@ml\/server\/|@\/lib\/(?:marketplace-payouts(?=['"])|payout-statement-pdf|crypto|pii|razorpay-server)|(?:^|['"/])pdf-lib['"]|@prisma\/client/;
  async function checkDir(dir:string):Promise<void> {
    const entries=await readdir(dir,{withFileTypes:true});
    for(const entry of entries) {
      const full=join(dir,entry.name);
      if(entry.isDirectory())await checkDir(full);
      else if(entry.name.endsWith('.tsx')||entry.name.endsWith('.ts')) {
        const src=await readFile(full,'utf8');
        if(/^['"]use client['"]/.test(src.trimStart())) {
          assert.equal(forbidden.test(src),false,`Client component ${entry.name} must not import server/crypto/pdf modules`);
        }
      }
    }
  }
  for(const dir of scanDirs)await checkDir(dir);
});

test('Hybrid marketplace commission capture, historical immutability, refund reversals, cumulative clawback cap, escrow release, atomic settle, Route adapter, and bank encryption',async()=>{
  const createdEmails:string[]=[];
  const createdProductKeys:string[]=[];
  const createdOrderKeys:string[]=[];
  const createdPaymentKeys:string[]=[];
  const createdSellerUserIds:string[]=[];
  const originalSiteConfig=await getSiteConfig();

  try {
    const admin=await registerUser('adm',{role:'super-admin'});
    const sellerA=await registerUser('sella',{accountType:'seller'});
    const sellerB=await registerUser('sellb',{accountType:'seller'});
    const buyer=await registerUser('buy',{accountType:'customer'});
    createdEmails.push(admin.email,sellerA.email,sellerB.email,buyer.email);
    createdSellerUserIds.push(sellerA.user.id,sellerB.user.id);

    // Ensure site_config has known marketplace rules (10% default, Packaging 8%, 18% comm GST, 0.5% TCS, 7d hold)
    await saveSiteConfig(
      {id:admin.user.id,email:admin.email,role:'super-admin'},
      {
        marketplace:{
          defaultCommissionPct:10,
          commissionGstPct:18,
          tcsEnabled:true,
          tcsPct:0.5,
          returnHoldDays:7,
          payoutRailMode:'MANUAL_LEDGER',
          categoryCommissionOverrides:{[`Cat-${tag}`]:8},
        },
      },
      {partial:true},
    );

    // Seller B gets explicit 5% commission override via Admin override endpoint (and encrypted linked account acc_TestSellerB1234)
    const ovRes=await fetch(origin+'/api/admin/payouts/seller-override',{
      method:'POST',
      headers:{'content-type':'application/json',origin,cookie:admin.cookie},
      body:JSON.stringify({
        sellerUserId:sellerB.user.id,
        commissionOverridePct:5,
        payoutsEnabled:true,
        razorpayAccountId:'acc_TestSellerB1234',
      }),
    });
    assert.equal(ovRes.status,200,await ovRes.clone().text());
    const ovJson=await ovRes.json() as {razorpayAccountIdMasked:string;hasRazorpayAccount:boolean;razorpayAccountId?:string};
    assert.equal(ovJson.hasRazorpayAccount,true);
    assert.equal(ovJson.razorpayAccountIdMasked,'acc_****1234');
    assert.equal('razorpayAccountId' in ovJson,false);

    // Bank details encryption & masking for Seller A (still UNVERIFIED initially)
    const bankRes=await fetch(origin+'/api/seller/payouts/bank',{
      method:'POST',
      headers:{'content-type':'application/json',origin,cookie:sellerA.cookie},
      body:JSON.stringify({
        bankAccountHolder:'Seller A Fulfillment Pvt Ltd',
        bankAccountNumber:'98765432101234',
        bankIfsc:'HDFC0001234',
        bankName:'HDFC Bank',
      }),
    });
    assert.equal(bankRes.status,200,await bankRes.clone().text());
    const bankJson=await bankRes.json() as {bankAccountMasked:string;bankAccountNumber?:string};
    assert.equal(bankJson.bankAccountMasked,'XXXX1234');
    assert.equal('bankAccountNumber' in bankJson,false);

    // Raw PostgreSQL inspection proves enc:v1: ciphertext on SellerProfile (zero plaintext)
    const rawProfA=await db.sellerProfile.findUniqueOrThrow({where:{userId:sellerA.user.id}});
    assert.ok(isEncrypted(rawProfA.bankAccountNumber));
    assert.ok(isEncrypted(rawProfA.bankIfsc));
    assert.equal(rawProfA.bankAccountLast4,'1234');
    const rawProfB=await db.sellerProfile.findUniqueOrThrow({where:{userId:sellerB.user.id}});
    assert.ok(isEncrypted(rawProfB.razorpayAccountId));

    // Seed 3 products in DB: Admin-owned, Seller A (category override 8%), Seller B (seller override 5%)
    const adminProdKey=`${tag}-adm-sku`;
    const sellerAProdKey=`${tag}-sa-sku`;
    const sellerBProdKey=`${tag}-sb-sku`;
    createdProductKeys.push(adminProdKey,sellerAProdKey,sellerBProdKey);

    await db.entry.createMany({
      data:[
        {
          kind:'product',
          key:adminProdKey,
          ownerId:admin.user.id,
          data:{title:'Admin Product',sku:`SKU-${tag}-0`,category:'Hardware',priceType:'fixed',price:500,stock:50,tax:18,checkout:true,published:true},
        },
        {
          kind:'product',
          key:sellerAProdKey,
          ownerId:sellerA.user.id,
          data:{title:'Seller A Carton',sku:`SKU-${tag}-A`,category:`Cat-${tag}`,priceType:'fixed',price:1000,stock:50,tax:18,checkout:true,published:true},
        },
        {
          kind:'product',
          key:sellerBProdKey,
          ownerId:sellerB.user.id,
          data:{title:'Seller B Scanner',sku:`SKU-${tag}-B`,category:'Hardware',priceType:'fixed',price:2000,stock:50,tax:18,checkout:true,published:true},
        },
      ],
    });

    // Mixed cart checkout & confirmPayment (Admin + Seller A + Seller B)
    const cartPayload={
      items:[
        {product:adminProdKey,quantity:1},
        {product:sellerAProdKey,quantity:1},
        {product:sellerBProdKey,quantity:1},
      ],
      address:'12 Harmu Road, Ranchi',
    };
    const quote=await quoteCart(db,cartPayload);
    const checkout=await openCheckout('order',buyer.user.id,cartPayload,quoteToken(quote));
    createdOrderKeys.push(checkout.reference);

    const paymentId=`pay_${tag}_1`;
    createdPaymentKeys.push(paymentId);
    await confirmPayment({
      id:paymentId,
      order_id:checkout.order,
      amount:checkout.amount,
      currency:'INR',
      status:'captured',
      method:'razorpay',
    });
    // Replay confirmPayment idempotently -> 0 duplicates
    await confirmPayment({
      id:paymentId,
      order_id:checkout.order,
      amount:checkout.amount,
      currency:'INR',
      status:'captured',
      method:'razorpay',
    });

    const normOrder=await db.order.findUniqueOrThrow({
      where:{orderNumber:checkout.reference},
      include:{items:true,payoutLedgerEntries:true},
    });
    assert.equal(normOrder.items.length,3);
    assert.equal(normOrder.payoutLedgerEntries.length,2,'Admin item creates 0 ledger rows; Seller A & B create 1 each');

    const itemAdm=normOrder.items.find(i=>i.productSlug===adminProdKey)!;
    const itemA=normOrder.items.find(i=>i.productSlug===sellerAProdKey)!;
    const itemB=normOrder.items.find(i=>i.productSlug===sellerBProdKey)!;
    assert.equal(itemAdm.sellerUserId,null);
    assert.equal(itemAdm.sellerNetPaise,0);

    // Seller A: 100000 paise @ 8% (800 bps) -> 8000 comm + 1440 commGst + 500 tcs = 90060 net
    assert.equal(itemA.commissionRateBps,800);
    assert.equal(itemA.commissionPaise,8000);
    assert.equal(itemA.commissionGstPaise,1440);
    assert.equal(itemA.tcsPaise,500);
    assert.equal(itemA.sellerNetPaise,90_060);

    // Seller B: 200000 paise @ 5% (500 bps) -> 10000 comm + 1800 commGst + 1000 tcs = 187200 net
    assert.equal(itemB.commissionRateBps,500);
    assert.equal(itemB.sellerNetPaise,187_200);

    // Historical immutability: Admin raises defaultCommissionPct from 10% -> 25% -> historical rows stay frozen
    await saveSiteConfig(
      {id:admin.user.id,email:admin.email,role:'super-admin'},
      {marketplace:{defaultCommissionPct:25}},
      {partial:true},
    );
    await syncOrderRecord(db,{
      kind:'order',
      key:checkout.reference,
      ownerId:buyer.user.id,
      status:'completed',
      subtotal:normOrder.subtotalPaise,
      discount:0,
      tax:normOrder.gstPaise,
      total:normOrder.totalPaise,
      items:normOrder.items.map(i=>({product:i.productSlug,quantity:i.quantity,unitPrice:i.unitPricePaise,amount:i.lineTotalPaise})),
      createdAt:normOrder.createdAt.toISOString(),
      updatedAt:new Date().toISOString(),
    });
    const orderAfterDelivered=await db.order.findUniqueOrThrow({
      where:{orderNumber:checkout.reference},
      include:{items:true,payoutLedgerEntries:true},
    });
    assert.ok(orderAfterDelivered.deliveredAt instanceof Date);
    const ledgerA=orderAfterDelivered.payoutLedgerEntries.find(l=>l.sellerUserId===sellerA.user.id)!;
    assert.equal(ledgerA.netPaise,90_060);
    assert.ok(ledgerA.eligibleAt instanceof Date);

    // Write-once deliveredAt check: re-syncing does not alter deliveredAt
    const firstDeliveredAt=orderAfterDelivered.deliveredAt!.getTime();
    await new Promise(r=>setTimeout(r,20));
    await syncOrderRecord(db,{
      kind:'order',
      key:checkout.reference,
      ownerId:buyer.user.id,
      status:'completed',
      subtotal:normOrder.subtotalPaise,
      discount:0,
      tax:normOrder.gstPaise,
      total:normOrder.totalPaise,
      createdAt:normOrder.createdAt.toISOString(),
      updatedAt:new Date().toISOString(),
    });
    const rechecked=await db.order.findUniqueOrThrow({where:{orderNumber:checkout.reference}});
    assert.equal(rechecked.deliveredAt!.getTime(),firstDeliveredAt);

    // Escrow release promotion: backdate Seller A's eligibleAt past returnHoldDays -> runEscrowEligibilityRelease promotes to ELIGIBLE
    await db.sellerPayoutLedger.update({
      where:{id:ledgerA.id},
      data:{eligibleAt:new Date(Date.now()-60_000)},
    });
    const rel=await runEscrowEligibilityRelease();
    assert.ok(rel.promoted>=1);

    // Unverified Seller A payout settlement MUST return 403
    const unverifiedSettle=await fetch(origin+'/api/admin/payouts/settle',{
      method:'POST',
      headers:{'content-type':'application/json',origin,cookie:admin.cookie},
      body:JSON.stringify({sellerUserId:sellerA.user.id,payoutRail:'MANUAL_UTR',utrNumber:'UTR0001'}),
    });
    assert.equal(unverifiedSettle.status,403);

    // Cross-role security: Seller/Buyer calling /api/admin/payouts returns 403
    assert.equal((await fetch(origin+'/api/admin/payouts',{headers:{cookie:sellerA.cookie}})).status,403);
    assert.equal((await fetch(origin+'/api/admin/payouts',{headers:{cookie:buyer.cookie}})).status,403);

    // Verify Seller A KYC, then test concurrent double-settle race -> strictly 1 succeeds, 2nd fails 409!
    await db.sellerProfile.update({where:{userId:sellerA.user.id},data:{verificationStatus:'VERIFIED'}});
    const race=await Promise.allSettled([
      settleSellerPayouts(
        {id:admin.user.id,email:admin.email,role:'super-admin'},
        {sellerUserId:sellerA.user.id,ledgerIds:[ledgerA.id],payoutRail:'MANUAL_UTR',utrNumber:'UTR20261213A'},
      ),
      settleSellerPayouts(
        {id:admin.user.id,email:admin.email,role:'super-admin'},
        {sellerUserId:sellerA.user.id,ledgerIds:[ledgerA.id],payoutRail:'MANUAL_UTR',utrNumber:'UTR20261213B'},
      ),
    ]);
    const fulfilled=race.filter(r=>r.status==='fulfilled');
    const rejected=race.filter(r=>r.status==='rejected');
    assert.equal(fulfilled.length,1,'Concurrent settle must let strictly 1 succeed');
    assert.equal(rejected.length,1,'Concurrent settle must reject the duplicate claim');
    const batchA=(fulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof settleSellerPayouts>>>).value.batch;
    assert.equal(batchA.netPayoutPaise,90_060);

    // Statement PDF download & cross-seller IDOR protection (Seller B gets 403)
    const pdfResA=await fetch(origin+`/api/seller/payouts/statement/${batchA.id}`,{headers:{cookie:sellerA.cookie}});
    assert.equal(pdfResA.status,200);
    assert.equal(pdfResA.headers.get('content-type'),'application/pdf');
    const pdfBytes=Buffer.from(await pdfResA.arrayBuffer());
    assert.equal(pdfBytes.subarray(0,5).toString('ascii'),'%PDF-');
    assert.equal((await fetch(origin+`/api/seller/payouts/statement/${batchA.id}`,{headers:{cookie:sellerB.cookie}})).status,403);

    // Partial refund + cumulative clawback cap AFTER settlement on Seller A
    await applyRefundUpdate({id:`rfnd_${tag}_1`,payment_id:paymentId,amount:Math.floor(checkout.amount/2),status:'processed'});
    await applyRefundUpdate({id:`rfnd_${tag}_2`,payment_id:paymentId,amount:checkout.amount,status:'processed'});
    // Over-refund attempt above original amount caps cumulatively at sellerNetPaise (90_060)
    await reverseOrderSellerPayouts(db,{
      orderNumber:checkout.reference,
      refundId:`rfnd_${tag}_extra`,
      refundAmountPaise:checkout.amount,
      orderTotalPaise:checkout.amount,
      reason:'Extra safety check',
    });
    const sellerAClawbacks=await db.sellerPayoutLedger.findMany({
      where:{sellerUserId:sellerA.user.id,entryType:'CLAWBACK_ADJUSTMENT'},
    });
    const totalClawed=sellerAClawbacks.reduce((s,c)=>s+Math.abs(c.netPaise),0);
    assert.equal(totalClawed,90_060,'Cumulative clawback must cap cleanly at original settled netPaise');

    // AuditLog redacts raw bank account details
    const audits=await db.auditLog.findMany({where:{entityType:'seller_profile',action:'SELLER_BANK_UPDATED'}});
    assert.ok(audits.length>=1);
    assert.equal(JSON.stringify(audits[0].afterJson).includes('98765432101234'),false);

    // Verify Seller A seller-payouts GET returns strictly masked account & net balances
    const dashA=await fetch(origin+'/api/seller/payouts',{headers:{cookie:sellerA.cookie}});
    assert.equal(dashA.status,200);
    const dashAJson=await dashA.json() as {bankProfile:{bankAccountMasked:string;bankAccountNumber?:string};summary:{clawbackOpenPaise:number}};
    assert.equal(dashAJson.bankProfile.bankAccountMasked,'XXXX1234');
    assert.equal('bankAccountNumber' in dashAJson.bankProfile,false);
    assert.equal(dashAJson.summary.clawbackOpenPaise,90_060);

    // Pre-settlement full refund reversal on Seller B: PENDING_HOLD -> REVERSED (no clawback row)
    const ledgerB=orderAfterDelivered.payoutLedgerEntries.find(l=>l.sellerUserId===sellerB.user.id)!;
    assert.equal(ledgerB.status,'PENDING_HOLD');
    const orderForRev=`ZO-${tag}-REV`;
    createdOrderKeys.push(orderForRev);
    const revQuote=await quoteCart(db,{items:[{product:sellerBProdKey,quantity:1}],address:'Rev Addr'});
    const revCheckout=await openCheckout('order',buyer.user.id,{items:[{product:sellerBProdKey,quantity:1}],address:'Rev Addr'},quoteToken(revQuote));
    createdOrderKeys.push(revCheckout.reference);
    const revPayId=`pay_${tag}_rev`;
    createdPaymentKeys.push(revPayId);
    await confirmPayment({
      id:revPayId,
      order_id:revCheckout.order,
      amount:revCheckout.amount,
      currency:'INR',
      status:'captured',
      method:'razorpay',
    });
    const revPreBefore=await db.sellerPayoutLedger.findFirstOrThrow({where:{orderNumber:revCheckout.reference,sellerUserId:sellerB.user.id}});
    assert.equal(revPreBefore.status,'PENDING_HOLD');
    await applyRefundUpdate({id:`rfnd_${tag}_full_pre`,payment_id:revPayId,amount:revCheckout.amount,status:'processed'});
    const revPreAfter=await db.sellerPayoutLedger.findUniqueOrThrow({where:{id:revPreBefore.id}});
    assert.equal(revPreAfter.status,'REVERSED');

    // Mocked Razorpay Route adapter lifecycle + safe MANUAL_LEDGER fallback when Route fails
    await db.sellerProfile.update({where:{userId:sellerB.user.id},data:{verificationStatus:'VERIFIED'}});
    const routeCalls:string[]=[];
    setRouteAdapterForTests(async(method,path)=>{
      routeCalls.push(`${method} ${path}`);
      return {id:`tr_${tag}_mock`,status:'created',on_hold:true};
    });
    const cfgRoute={...originalSiteConfig,marketplace:{...originalSiteConfig.marketplace,payoutRailMode:'RAZORPAY_ROUTE' as const}};
    const routeRes=await attemptRouteTransfersForOrder(normOrder.id,paymentId,cfgRoute);
    assert.equal(routeRes.created,1);
    assert.ok(routeCalls.some(c=>c.includes(`payments/${paymentId}/transfers`)));

    // Failing Route transfer falls back safely without throwing or corrupting ledger status
    setRouteAdapterForTests(async()=>{throw new Error('Simulated Route network outage');});
    await db.sellerPayoutLedger.update({where:{id:ledgerB.id},data:{razorpayTransferId:null,payoutRail:'MANUAL_UTR'}});
    const fallbackRes=await attemptRouteTransfersForOrder(normOrder.id,paymentId,cfgRoute);
    assert.equal(fallbackRes.created,0);
    const stillManual=await db.sellerPayoutLedger.findUniqueOrThrow({where:{id:ledgerB.id}});
    assert.equal(stillManual.payoutRail,'MANUAL_UTR');
  } finally {
    setRouteAdapterForTests(null);
    await saveSiteConfig(
      {id:'system-restore',email:'system@zyntek.in',role:'super-admin'},
      {marketplace:originalSiteConfig.marketplace},
      {partial:true},
    ).catch(()=>{});
    if(createdSellerUserIds.length) {
      await db.sellerPayoutLedger.deleteMany({where:{sellerUserId:{in:createdSellerUserIds}}});
      await db.sellerPayoutBatch.deleteMany({where:{sellerUserId:{in:createdSellerUserIds}}});
    }
    if(createdOrderKeys.length) {
      await db.order.deleteMany({where:{orderNumber:{in:createdOrderKeys}}});
      await db.entry.deleteMany({where:{kind:'order',key:{in:createdOrderKeys}}});
    }
    if(createdPaymentKeys.length) {
      await db.paymentTransaction.deleteMany({where:{razorpayPaymentId:{in:createdPaymentKeys}}});
      await db.entry.deleteMany({where:{kind:'payment',key:{in:createdPaymentKeys}}});
    }
    if(createdProductKeys.length) {
      await db.entry.deleteMany({where:{kind:'product',key:{in:createdProductKeys}}});
    }
    await db.entry.deleteMany({where:{kind:{in:['refund','provider-order','notification']},ownerId:{in:createdSellerUserIds}}}).catch(()=>{});
    for(const em of createdEmails) {
      await db.entry.deleteMany({where:{kind:'audit',data:{path:['actor'],equals:em}}});
    }
    await db.auditLog.deleteMany({where:{actorEmail:{in:createdEmails}}});
    await db.rateLimit.deleteMany({where:{key:{startsWith:'register:ip:'}}});
    if(createdEmails.length)await db.user.deleteMany({where:{email:{in:createdEmails}}});
  }
});
