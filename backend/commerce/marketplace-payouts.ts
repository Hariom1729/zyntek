import {randomUUID} from 'node:crypto';
import type {SellerProfile} from '@prisma/client';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {db,get,transaction,type RecordData,type Row,type Store} from '@backend/db/db';
import {logger} from '@backend/ops/logger';
import {
  BANK_ACCOUNT_REGEX,
  IFSC_REGEX,
  RAZORPAY_ACCOUNT_REGEX,
  computeSellerItemSplit,
  maskBankAccountLast4,
  maskRazorpayAccountId,
  resolveCommissionRateBps,
  type AdminSellerPayoutRowDto,
  type SellerBankProfileDto,
  type SellerPayoutBatchDto,
  type SellerPayoutLedgerDto,
  type SellerPayoutSummaryDto,
} from '@shared/marketplace-payouts-shared';
import {writeAuditLog} from './normalized-commerce';
import {decryptSellerProfile,encryptSellerProfileFields} from '@backend/db/pii';
import {isAdminRole} from '@shared/portal-shared';
import {
  createRouteTransfer,
  isRazorpayRouteLiveEnabled,
  releaseRouteTransferHold,
  reverseRouteTransfer,
} from './razorpay-server';
import {getSiteConfig} from '@backend/admin/site-config';
import type {SiteConfig} from '@shared/site-config-shared';

if(typeof window!=='undefined') {
  throw new Error('backend/commerce/marketplace-payouts.ts is strictly server-only and must never be imported in client code.');
}

const batchRef=()=>'ZPB-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();

function toInt(v:unknown):number {
  const n=Math.round(Number(v||0));
  return Number.isFinite(n)?n:0;
}

export async function computeOrderItemSplitsForCapture(
  client:Store,
  record:Row,
  siteConfig:SiteConfig,
):Promise<Row> {
  const rawItems=Array.isArray(record.items)?(record.items as RecordData[]):[];
  if(!rawItems.length)return record;

  // Resolve product records in parallel to find true ownerId & category from DB
  const productSlugs=[...new Set(rawItems.filter(i=>!i.service&&i.product).map(i=>String(i.product)))];
  const productRows=await Promise.all(productSlugs.map(slug=>get('product',slug,client)));
  const productMap=new Map<string,Row|null>(productSlugs.map((slug,idx)=>[slug,productRows[idx]]));

  // Verify which owners are sellers (admin-owned or unknown products stay 100% Admin with zero seller split)
  const candidateOwnerIds=[...new Set(
    [...productMap.values()]
      .map(p=>p?.ownerId)
      .filter((id):id is string=>typeof id==='string'&&id.trim().length>0),
  )];
  const [ownerUsers,sellerProfiles]=candidateOwnerIds.length
    ?await Promise.all([
      client.user.findMany({where:{id:{in:candidateOwnerIds}},select:{id:true,role:true}}),
      client.sellerProfile.findMany({
        where:{userId:{in:candidateOwnerIds}},
        select:{id:true,userId:true,commissionOverrideBps:true},
      }),
    ])
    :[[],[]];
  const sellerUserSet=new Set(ownerUsers.filter(u=>!isAdminRole(u.role)).map(u=>u.id));
  const profileByUser=new Map(sellerProfiles.map(p=>[p.userId,p]));

  // Pro-rata coupon discount allocation (deterministic integer paise)
  const subtotal=rawItems.reduce((sum,it)=>sum+toInt(it.amount??(toInt(it.unitPrice??it.price)*Math.max(1,toInt(it.quantity||1)))),0);
  const discountTotal=Math.max(0,toInt(record.discount));
  let allocatedDiscount=0;

  const enrichedItems=rawItems.map((item,idx)=>{
    const itemAmount=toInt(item.amount??(toInt(item.unitPrice??item.price)*Math.max(1,toInt(item.quantity||1))));
    const discountShare=subtotal>0
      ?(idx===rawItems.length-1?Math.max(0,discountTotal-allocatedDiscount):Math.floor((discountTotal*itemAmount)/subtotal))
      :0;
    allocatedDiscount+=discountShare;
    const netGrossPaise=Math.max(0,itemAmount-discountShare);

    if(item.service) {
      return {
        ...item,
        sellerUserId:null,
        commissionRateBps:0,
        commissionPaise:0,
        commissionGstPaise:0,
        tcsPaise:0,
        sellerNetPaise:0,
      };
    }
    const prod=item.product?productMap.get(String(item.product)):null;
    const ownerId=typeof prod?.ownerId==='string'&&sellerUserSet.has(prod.ownerId)?prod.ownerId:null;
    const prof=ownerId?profileByUser.get(ownerId):undefined;
    const bps=resolveCommissionRateBps({
      sellerUserId:ownerId,
      category:prod?.category?String(prod.category):null,
      sellerOverrideBps:prof?.commissionOverrideBps??null,
      marketplaceConfig:siteConfig.marketplace,
    });
    const split=computeSellerItemSplit({
      sellerUserId:ownerId,
      grossPaise:netGrossPaise,
      commissionRateBps:bps,
      commissionGstPct:siteConfig.marketplace.commissionGstPct,
      tcsEnabled:siteConfig.marketplace.tcsEnabled,
      tcsPct:siteConfig.marketplace.tcsPct,
    });
    return {
      ...item,
      sellerUserId:split.sellerUserId,
      commissionRateBps:split.commissionRateBps,
      commissionPaise:split.commissionPaise,
      commissionGstPaise:split.commissionGstPaise,
      tcsPaise:split.tcsPaise,
      sellerNetPaise:split.sellerNetPaise,
    };
  });

  return {...record,items:enrichedItems};
}

export async function createSellerPayoutLedgersForOrder(
  client:Store,
  orderId:string,
  orderNumber:string,
  siteConfig:SiteConfig,
) {
  const [order,items]=await Promise.all([
    client.order.findUnique({where:{id:orderId},select:{id:true,deliveredAt:true}}),
    client.orderItem.findMany({where:{orderId,sellerUserId:{not:null}}}),
  ]);
  if(!order||!items.length)return [];

  const holdDays=Math.max(0,Math.round(siteConfig.marketplace.returnHoldDays??7));
  const eligibleAt=order.deliveredAt?new Date(order.deliveredAt.getTime()+holdDays*86_400_000):null;
  const createdIds:string[]=[];

  for(const item of items) {
    if(!item.sellerUserId)continue;
    const grossPaise=Math.max(0,item.sellerNetPaise+item.commissionPaise+item.commissionGstPaise+item.tcsPaise);
    const idempotencyKey=`order-item:${item.id}:CREDIT`;
    const row=await client.sellerPayoutLedger.upsert({
      where:{idempotencyKey},
      update:{}, // Write-once immutable once captured!
      create:{
        idempotencyKey,
        entryType:'ORDER_CREDIT',
        sellerUserId:item.sellerUserId,
        orderId,
        orderItemId:item.id,
        orderNumber,
        grossPaise,
        commissionRateBps:item.commissionRateBps,
        commissionPaise:item.commissionPaise,
        commissionGstPaise:item.commissionGstPaise,
        tcsPaise:item.tcsPaise,
        netPaise:item.sellerNetPaise,
        status:'PENDING_HOLD',
        holdDays,
        eligibleAt,
        payoutRail:'MANUAL_UTR',
        metadataJson:{productSlug:item.productSlug,title:item.title,quantity:item.quantity},
      },
    });
    createdIds.push(row.id);
  }
  return createdIds;
}

/**
 * Post-transaction Razorpay Route transfer hook. Never rolls back a paid customer order on error;
 * falls back cleanly to MANUAL_UTR if Route is disabled, unconfigured, or seller has no linked account.
 */
export async function attemptRouteTransfersForOrder(
  orderId:string,
  razorpayPaymentId:string,
  siteConfig:SiteConfig,
):Promise<{attempted:number;created:number;skipped:number}> {
  if(siteConfig.marketplace.payoutRailMode!=='RAZORPAY_ROUTE'||!isRazorpayRouteLiveEnabled()) {
    return {attempted:0,created:0,skipped:0};
  }
  const rows=await db.sellerPayoutLedger.findMany({
    where:{
      orderId,
      entryType:'ORDER_CREDIT',
      status:{in:['PENDING_HOLD','ELIGIBLE']},
      razorpayTransferId:null,
      netPaise:{gte:100},
    },
  });
  if(!rows.length)return {attempted:0,created:0,skipped:0};

  const sellerIds=[...new Set(rows.map(r=>r.sellerUserId))];
  const profiles=await db.sellerProfile.findMany({where:{userId:{in:sellerIds}}});
  const profileMap=new Map(profiles.map(p=>[p.userId,decryptSellerProfile(p)]));

  let attempted=0,created=0,skipped=0;
  for(const row of rows) {
    const prof=profileMap.get(row.sellerUserId);
    const linkedAccountId=prof?.razorpayAccountId?.trim()||'';
    if(!prof||prof.verificationStatus!=='VERIFIED'||!RAZORPAY_ACCOUNT_REGEX.test(linkedAccountId)) {
      skipped++;
      continue;
    }
    attempted++;
    try {
      const holdUntilEpoch=Math.floor(Date.now()/1000)+Math.max(1,row.holdDays)*86400;
      const transfer=await createRouteTransfer({
        paymentId:razorpayPaymentId,
        linkedAccountId,
        amountPaise:row.netPaise,
        onHold:true,
        onHoldUntilEpoch:holdUntilEpoch,
        idempotencyKey:`route:${row.id}`,
        notes:{orderNumber:row.orderNumber??'',ledgerId:row.id},
      });
      await db.sellerPayoutLedger.update({
        where:{id:row.id},
        data:{payoutRail:'RAZORPAY_ROUTE',razorpayTransferId:transfer.id},
      });
      created++;
    } catch(err) {
      logger.warn('payout.route_transfer_fallback_manual',{
        ledgerId:row.id,
        orderId,
        reason:err instanceof Error?err.message:'Route transfer failed',
      });
    }
  }
  return {attempted,created,skipped};
}

/**
 * Stamps write-once `Order.deliveredAt` and starts the escrow countdown (`eligibleAt`) for PENDING_HOLD rows.
 */
export async function markOrderDeliveredAndStartHold(client:Store,orderNumber:string,now=new Date()) {
  const order=await client.order.findUnique({
    where:{orderNumber},
    select:{id:true,deliveredAt:true},
  });
  if(!order)return;
  const effectiveDelivered=order.deliveredAt??now;
  if(!order.deliveredAt) {
    await client.order.update({
      where:{id:order.id},
      data:{deliveredAt:effectiveDelivered},
    });
  }
  const pendingRows=await client.sellerPayoutLedger.findMany({
    where:{orderId:order.id,entryType:'ORDER_CREDIT',status:'PENDING_HOLD',eligibleAt:null},
    select:{id:true,holdDays:true},
  });
  for(const row of pendingRows) {
    await client.sellerPayoutLedger.update({
      where:{id:row.id},
      data:{eligibleAt:new Date(effectiveDelivered.getTime()+Math.max(0,row.holdDays)*86_400_000)},
    });
  }
}

/**
 * Handles cancellations, RTOs, and full/partial refunds idempotently:
 * - Full refund while unsettled (`PENDING_HOLD`/`ELIGIBLE`): flips ledger status to `REVERSED`.
 * - Partial refund or settled (`SETTLED`/`PROCESSING`): keeps settled row immutable & inserts signed negative `CLAWBACK_ADJUSTMENT`,
 *   capped strictly at cumulative `original netPaise` so repeated partial refunds never over-debit a seller.
 */
export async function reverseOrderSellerPayouts(
  client:Store,
  params:{
    orderNumber:string;
    refundId:string;
    refundAmountPaise:number;
    orderTotalPaise:number;
    reason:string;
  },
):Promise<{reversedCount:number;clawbackCount:number;routeTransferIdsToReverse:string[]}> {
  const order=await client.order.findUnique({
    where:{orderNumber:params.orderNumber},
    select:{id:true,totalPaise:true},
  });
  if(!order)return {reversedCount:0,clawbackCount:0,routeTransferIdsToReverse:[]};

  const allEntries=await client.sellerPayoutLedger.findMany({where:{orderId:order.id}});
  const creditEntries=allEntries.filter(e=>e.entryType==='ORDER_CREDIT');
  if(!creditEntries.length)return {reversedCount:0,clawbackCount:0,routeTransferIdsToReverse:[]};

  const baseTotal=Math.max(1,params.orderTotalPaise||order.totalPaise||1);
  const ratio=Math.min(1,Math.max(0,params.refundAmountPaise)/baseTotal);
  const isFullRefund=params.refundAmountPaise>=baseTotal;
  const now=new Date();

  let reversedCount=0;
  let clawbackCount=0;
  const routeTransferIdsToReverse:string[]=[];

  for(const credit of creditEntries) {
    if(credit.status==='REVERSED')continue;

    const priorClawbacks=allEntries.filter(
      e=>e.entryType==='CLAWBACK_ADJUSTMENT'&&e.orderItemId===credit.orderItemId,
    );
    const alreadyClawedNet=priorClawbacks.reduce((s,c)=>s+Math.abs(c.netPaise),0);

    if(isFullRefund&&(credit.status==='PENDING_HOLD'||credit.status==='ELIGIBLE')&&alreadyClawedNet===0) {
      await client.sellerPayoutLedger.update({
        where:{id:credit.id},
        data:{
          status:'REVERSED',
          reversedAt:now,
          reversalReason:params.reason.slice(0,250),
        },
      });
      reversedCount++;
      if(credit.razorpayTransferId)routeTransferIdsToReverse.push(credit.razorpayTransferId);
      continue;
    }

    const desiredClawbackNet=Math.round(credit.netPaise*ratio);
    const remainingCap=Math.max(0,credit.netPaise-alreadyClawedNet);
    const actualClawbackNet=Math.min(desiredClawbackNet,remainingCap);
    if(actualClawbackNet<=0)continue;

    const proportion=credit.netPaise>0?actualClawbackNet/credit.netPaise:0;
    const clawGross=Math.round(credit.grossPaise*proportion);
    const clawComm=Math.round(credit.commissionPaise*proportion);
    const clawCommGst=Math.round(credit.commissionGstPaise*proportion);
    const clawTcs=Math.round(credit.tcsPaise*proportion);
    const idempotencyKey=`clawback:${params.refundId}:${credit.orderItemId??credit.id}`;

    await client.sellerPayoutLedger.upsert({
      where:{idempotencyKey},
      update:{},
      create:{
        idempotencyKey,
        entryType:'CLAWBACK_ADJUSTMENT',
        sellerUserId:credit.sellerUserId,
        orderId:order.id,
        orderItemId:credit.orderItemId,
        orderNumber:credit.orderNumber,
        grossPaise:-clawGross,
        commissionRateBps:credit.commissionRateBps,
        commissionPaise:-clawComm,
        commissionGstPaise:-clawCommGst,
        tcsPaise:-clawTcs,
        netPaise:-actualClawbackNet,
        status:'ELIGIBLE',
        holdDays:0,
        eligibleAt:now,
        reversedAt:now,
        reversalReason:params.reason.slice(0,250),
        payoutRail:credit.payoutRail,
        metadataJson:{sourceLedgerId:credit.id,refundId:params.refundId},
      },
    });
    clawbackCount++;
  }

  return {reversedCount,clawbackCount,routeTransferIdsToReverse};
}

export async function triggerRouteReversalsSafe(transferIds:string[]) {
  if(!transferIds.length||!isRazorpayRouteLiveEnabled())return;
  for(const transferId of transferIds) {
    try {
      await reverseRouteTransfer({transferId});
    } catch(err) {
      logger.warn('payout.route_reversal_failed',{
        transferId,
        reason:err instanceof Error?err.message:'Route reversal failed',
      });
    }
  }
}

export async function releaseDueEscrowHolds(now=new Date()) {
  const due=await db.sellerPayoutLedger.findMany({
    where:{
      status:'PENDING_HOLD',
      eligibleAt:{lte:now},
      order:{status:{in:['DELIVERED','COMPLETED']}},
    },
    take:250,
  });
  let promoted=0,routeHoldsReleased=0;
  const errors:Array<{ledgerId:string;error:string}>=[];

  for(const row of due) {
    let releasedRoute=row.razorpayHoldReleasedAt;
    if(row.payoutRail==='RAZORPAY_ROUTE'&&row.razorpayTransferId&&!row.razorpayHoldReleasedAt&&isRazorpayRouteLiveEnabled()) {
      try {
        await releaseRouteTransferHold({transferId:row.razorpayTransferId});
        releasedRoute=now;
        routeHoldsReleased++;
      } catch(err) {
        errors.push({ledgerId:row.id,error:err instanceof Error?err.message:'Route hold release failed'});
      }
    }
    const updated=await db.sellerPayoutLedger.updateMany({
      where:{id:row.id,status:'PENDING_HOLD'},
      data:{
        status:'ELIGIBLE',
        ...(releasedRoute?{razorpayHoldReleasedAt:releasedRoute}:{}),
      },
    });
    if(updated.count>0)promoted++;
  }
  return {checked:due.length,promoted,routeHoldsReleased,errors};
}

function presentBankProfile(profile:SellerProfile|null):SellerBankProfileDto {
  const last4=profile?.bankAccountLast4||(profile?.bankAccountNumber?profile.bankAccountNumber.slice(-4):null);
  return {
    bankAccountHolder:profile?.bankAccountHolder??null,
    bankAccountMasked:maskBankAccountLast4(last4),
    bankAccountLast4:last4??null,
    bankIfsc:profile?.bankIfsc??null,
    bankName:profile?.bankName??null,
    hasBankDetails:Boolean(profile?.bankAccountNumber&&profile?.bankIfsc&&profile?.bankAccountHolder),
    hasRazorpayAccount:Boolean(profile?.razorpayAccountId),
    razorpayAccountIdMasked:maskRazorpayAccountId(profile?.razorpayAccountId),
    commissionOverrideBps:profile?.commissionOverrideBps??null,
    payoutsEnabled:Boolean(profile?.payoutsEnabled),
  };
}

export async function getSellerPayoutDashboard(sellerUserId:string):Promise<{
  bankProfile:SellerBankProfileDto;
  verificationStatus:string;
  summary:SellerPayoutSummaryDto;
  ledgers:SellerPayoutLedgerDto[];
  batches:SellerPayoutBatchDto[];
}> {
  const [rawProfile,ledgerRows,batchRows]=await Promise.all([
    db.sellerProfile.findUnique({where:{userId:sellerUserId}}),
    db.sellerPayoutLedger.findMany({
      where:{sellerUserId},
      orderBy:{createdAt:'desc'},
      take:150,
    }),
    db.sellerPayoutBatch.findMany({
      where:{sellerUserId},
      orderBy:{createdAt:'desc'},
      take:50,
      include:{_count:{select:{entries:true}}},
    }),
  ]);
  const profile=rawProfile?decryptSellerProfile(rawProfile):null;

  let grossSalesPaise=0,commissionAndTaxesPaise=0,onHoldEscrowPaise=0,eligiblePaise=0,processingPaise=0,settledPaise=0,clawbackOpenPaise=0;
  for(const row of ledgerRows) {
    if(row.status==='REVERSED')continue;
    if(row.entryType==='ORDER_CREDIT') {
      grossSalesPaise+=row.grossPaise;
      commissionAndTaxesPaise+=row.commissionPaise+row.commissionGstPaise+row.tcsPaise;
    }
    if(row.status==='PENDING_HOLD')onHoldEscrowPaise+=row.netPaise;
    else if(row.status==='ELIGIBLE') {
      eligiblePaise+=row.netPaise;
      if(row.netPaise<0)clawbackOpenPaise+=Math.abs(row.netPaise);
    } else if(row.status==='PROCESSING')processingPaise+=row.netPaise;
    else if(row.status==='SETTLED')settledPaise+=row.netPaise;
  }

  return {
    bankProfile:presentBankProfile(profile),
    verificationStatus:profile?.verificationStatus??'UNVERIFIED',
    summary:{
      grossSalesPaise,
      commissionAndTaxesPaise,
      onHoldEscrowPaise,
      eligiblePaise,
      processingPaise,
      settledPaise,
      clawbackOpenPaise,
    },
    ledgers:ledgerRows.map(r=>({
      id:r.id,
      entryType:r.entryType,
      orderId:r.orderId,
      orderNumber:r.orderNumber,
      productTitle:(r.metadataJson as {title?:string}|null)?.title??null,
      batchId:r.batchId,
      grossPaise:r.grossPaise,
      commissionRateBps:r.commissionRateBps,
      commissionPaise:r.commissionPaise,
      commissionGstPaise:r.commissionGstPaise,
      tcsPaise:r.tcsPaise,
      netPaise:r.netPaise,
      status:r.status,
      holdDays:r.holdDays,
      eligibleAt:r.eligibleAt?.toISOString()??null,
      settledAt:r.settledAt?.toISOString()??null,
      reversedAt:r.reversedAt?.toISOString()??null,
      reversalReason:r.reversalReason,
      payoutRail:r.payoutRail,
      utrNumber:r.utrNumber,
      razorpayTransferId:r.razorpayTransferId,
      createdAt:r.createdAt.toISOString(),
    })),
    batches:batchRows.map(b=>({
      id:b.id,
      batchNumber:b.batchNumber,
      sellerUserId:b.sellerUserId,
      status:b.status,
      payoutRail:b.payoutRail,
      grossPaise:b.grossPaise,
      commissionPaise:b.commissionPaise,
      commissionGstPaise:b.commissionGstPaise,
      tcsPaise:b.tcsPaise,
      adjustmentsPaise:b.adjustmentsPaise,
      netPayoutPaise:b.netPayoutPaise,
      utrNumber:b.utrNumber,
      razorpayTransferId:b.razorpayTransferId,
      notes:b.notes,
      settledAt:b.settledAt?.toISOString()??null,
      createdAt:b.createdAt.toISOString(),
      entryCount:b._count.entries,
    })),
  };
}

const bankInputSchema=z.object({
  bankAccountHolder:z.string().trim().min(2,'Enter account holder name.').max(120),
  bankAccountNumber:z.string().trim().regex(BANK_ACCOUNT_REGEX,'Enter a valid 9–18 digit bank account number.'),
  bankIfsc:z.string().trim().toUpperCase().regex(IFSC_REGEX,'Enter a valid 11-character IFSC (e.g. HDFC0001234).'),
  bankName:z.string().trim().min(2,'Enter bank name.').max(120),
});

export async function updateSellerBankDetails(
  actor:{id:string;email:string;name?:string;role?:string},
  rawInput:unknown,
) {
  const input=bankInputSchema.parse(rawInput);
  return transaction(async client=>{
    let existing=await client.sellerProfile.findUnique({where:{userId:actor.id}});
    if(!existing) {
      existing=await client.sellerProfile.create({
        data:{
          id:randomUUID(),
          userId:actor.id,
          businessName:actor.name?.trim()||actor.email,
        },
      });
    }
    const encrypted=encryptSellerProfileFields(existing.id,{
      bankAccountNumber:input.bankAccountNumber,
      bankIfsc:input.bankIfsc,
    });
    const updated=await client.sellerProfile.update({
      where:{id:existing.id},
      data:{
        bankAccountHolder:input.bankAccountHolder,
        bankAccountNumber:encrypted.bankAccountNumber,
        bankAccountLast4:encrypted.bankAccountLast4,
        bankIfsc:encrypted.bankIfsc,
        bankName:input.bankName,
        payoutsEnabled:true,
      },
    });
    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:'SELLER_BANK_UPDATED',
      entityType:'seller_profile',
      entityId:existing.id,
      beforeJson:{bankAccountLast4:existing.bankAccountLast4??null,bankName:existing.bankName??null},
      afterJson:{bankAccountLast4:updated.bankAccountLast4,bankName:updated.bankName,ifscMasked:'[REDACTED]'},
    });
    return presentBankProfile(decryptSellerProfile(updated));
  });
}

export async function getAdminPayoutsOverview() {
  const [siteConfig,profiles,ledgers,batches]=await Promise.all([
    getSiteConfig(),
    db.sellerProfile.findMany({include:{user:{select:{id:true,email:true,name:true}}},orderBy:{updatedAt:'desc'}}),
    db.sellerPayoutLedger.findMany({orderBy:{createdAt:'desc'},take:500}),
    db.sellerPayoutBatch.findMany({
      orderBy:{createdAt:'desc'},
      take:100,
      include:{_count:{select:{entries:true}}},
    }),
  ]);

  const profileBySeller=new Map(profiles.map(p=>[p.userId,decryptSellerProfile(p)]));
  const sellerIds=new Set<string>([...profiles.map(p=>p.userId),...ledgers.map(l=>l.sellerUserId)]);

  let totalPendingHoldPaise=0,totalEligiblePaise=0,totalSettledPaise=0,totalCommissionEarnedPaise=0;
  const rows:AdminSellerPayoutRowDto[]=[];

  for(const sellerUserId of sellerIds) {
    const prof=profileBySeller.get(sellerUserId)??null;
    const sellerLedgers=ledgers.filter(l=>l.sellerUserId===sellerUserId);
    if(!prof&&!sellerLedgers.length)continue;

    let pendingHoldPaise=0,eligibleNetPaise=0,settledTotalPaise=0,commissionEarnedPaise=0;
    const eligibleLedgerIds:string[]=[];
    for(const l of sellerLedgers) {
      if(l.status==='REVERSED')continue;
      if(l.entryType==='ORDER_CREDIT')commissionEarnedPaise+=l.commissionPaise;
      if(l.status==='PENDING_HOLD')pendingHoldPaise+=l.netPaise;
      else if(l.status==='ELIGIBLE') {
        eligibleNetPaise+=l.netPaise;
        eligibleLedgerIds.push(l.id);
      } else if(l.status==='SETTLED')settledTotalPaise+=l.netPaise;
    }

    totalPendingHoldPaise+=pendingHoldPaise;
    totalEligiblePaise+=eligibleNetPaise;
    totalSettledPaise+=settledTotalPaise;
    totalCommissionEarnedPaise+=commissionEarnedPaise;

    const bank=presentBankProfile(prof);
    const effectiveBps=resolveCommissionRateBps({
      sellerUserId,
      sellerOverrideBps:prof?.commissionOverrideBps??null,
      marketplaceConfig:siteConfig.marketplace,
    });

    rows.push({
      sellerUserId,
      businessName:prof?.businessName||prof?.user?.name||'Seller',
      email:prof?.user?.email??'',
      verificationStatus:prof?.verificationStatus??'UNVERIFIED',
      effectiveCommissionBps:effectiveBps,
      commissionOverrideBps:prof?.commissionOverrideBps??null,
      payoutsEnabled:bank.payoutsEnabled,
      bankAccountHolder:bank.bankAccountHolder,
      bankAccountMasked:bank.bankAccountMasked,
      bankIfsc:bank.bankIfsc,
      bankName:bank.bankName,
      hasBankDetails:bank.hasBankDetails,
      hasRazorpayAccount:bank.hasRazorpayAccount,
      razorpayAccountIdMasked:bank.razorpayAccountIdMasked,
      pendingHoldPaise,
      eligibleNetPaise,
      eligibleCount:eligibleLedgerIds.length,
      eligibleLedgerIds,
      settledTotalPaise,
      commissionEarnedPaise,
    });
  }

  return {
    marketplace:siteConfig.marketplace,
    kpis:{
      totalPendingHoldPaise,
      totalEligiblePaise,
      totalSettledPaise,
      totalCommissionEarnedPaise,
    },
    sellers:rows,
    batches:batches.map(b=>({
      id:b.id,
      batchNumber:b.batchNumber,
      sellerUserId:b.sellerUserId,
      businessName:profileBySeller.get(b.sellerUserId)?.businessName??'Seller',
      status:b.status,
      payoutRail:b.payoutRail,
      grossPaise:b.grossPaise,
      commissionPaise:b.commissionPaise,
      commissionGstPaise:b.commissionGstPaise,
      tcsPaise:b.tcsPaise,
      adjustmentsPaise:b.adjustmentsPaise,
      netPayoutPaise:b.netPayoutPaise,
      utrNumber:b.utrNumber,
      razorpayTransferId:b.razorpayTransferId,
      notes:b.notes,
      settledAt:b.settledAt?.toISOString()??null,
      createdAt:b.createdAt.toISOString(),
      entryCount:b._count.entries,
    })),
    routeLiveEnabled:isRazorpayRouteLiveEnabled(),
  };
}

const settleSchema=z.object({
  sellerUserId:z.uuid(),
  ledgerIds:z.array(z.uuid()).max(250).optional(),
  payoutRail:z.enum(['MANUAL_UTR','RAZORPAY_ROUTE']).default('MANUAL_UTR'),
  utrNumber:z.string().trim().max(80).optional(),
  notes:z.string().trim().max(400).optional(),
  idempotencyKey:z.string().trim().min(8).max(120).optional(),
});

export async function settleSellerPayouts(
  actor:{id:string;email:string;role?:string},
  rawInput:unknown,
) {
  const input=settleSchema.parse(rawInput);
  if(input.payoutRail==='MANUAL_UTR'&&(!input.utrNumber||input.utrNumber.length<4)) {
    throw new Problem('Enter a valid UTR / bank reference (min 4 characters) for manual settlement.',400);
  }

  const idemKey=input.idempotencyKey||`settle:${input.sellerUserId}:${randomUUID()}`;

  const result=await transaction(async client=>{
    const existingBatch=await client.sellerPayoutBatch.findUnique({
      where:{idempotencyKey:idemKey},
      include:{_count:{select:{entries:true}}},
    });
    if(existingBatch)return {batch:existingBatch,deduplicated:true};

    const rawProfile=await client.sellerProfile.findUnique({where:{userId:input.sellerUserId}});
    if(!rawProfile||rawProfile.verificationStatus!=='VERIFIED') {
      throw new Problem('Payout settlement requires Verified Seller KYC status.',403);
    }
    const profile=decryptSellerProfile(rawProfile);

    let effectiveRail:string=input.payoutRail;
    let routeTransferId:string|null=null;
    if(input.payoutRail==='MANUAL_UTR') {
      if(!profile.bankAccountNumber||!profile.bankIfsc) {
        throw new Problem('Seller has not configured verified bank account details.',400);
      }
    } else {
      if(!profile.razorpayAccountId||!RAZORPAY_ACCOUNT_REGEX.test(profile.razorpayAccountId)) {
        if(!profile.bankAccountNumber||!input.utrNumber) {
          throw new Problem('Seller does not have a verified Razorpay Route linked account.',400);
        }
        effectiveRail='MANUAL_UTR';
      }
    }

    const candidates=await client.sellerPayoutLedger.findMany({
      where:{
        sellerUserId:input.sellerUserId,
        status:'ELIGIBLE',
        batchId:null,
        ...(input.ledgerIds?.length?{id:{in:input.ledgerIds}}:{}),
      },
    });
    if(!candidates.length) {
      throw new Problem('No eligible ledger entries found for settlement.',400);
    }
    const ids=candidates.map(c=>c.id);
    if(input.ledgerIds?.length&&ids.length!==input.ledgerIds.length) {
      throw new Problem('One or more ledger entries are no longer eligible or already settled.',409);
    }

    let grossPaise=0,commissionPaise=0,commissionGstPaise=0,tcsPaise=0,adjustmentsPaise=0,netPayoutPaise=0;
    for(const row of candidates) {
      if(row.entryType==='CLAWBACK_ADJUSTMENT') {
        adjustmentsPaise+=row.netPaise;
      } else {
        grossPaise+=row.grossPaise;
        commissionPaise+=row.commissionPaise;
        commissionGstPaise+=row.commissionGstPaise;
        tcsPaise+=row.tcsPaise;
      }
      netPayoutPaise+=row.netPaise;
    }
    if(netPayoutPaise<=0) {
      throw new Problem('Net payout must exceed ₹0.00 after clawback adjustments.',400);
    }

    const now=new Date();
    const createdBatch=await client.sellerPayoutBatch.create({
      data:{
        id:randomUUID(),
        batchNumber:batchRef(),
        idempotencyKey:idemKey,
        sellerUserId:input.sellerUserId,
        status:'PROCESSING',
        payoutRail:effectiveRail,
        grossPaise,
        commissionPaise,
        commissionGstPaise,
        tcsPaise,
        adjustmentsPaise,
        netPayoutPaise,
        utrNumber:effectiveRail==='MANUAL_UTR'?input.utrNumber!:null,
        notes:input.notes??null,
        initiatedByUserId:actor.id,
      },
    });

    // Atomic claim check: guarantees concurrent clicks can NEVER double-settle the same ledger rows
    const claimed=await client.sellerPayoutLedger.updateMany({
      where:{
        id:{in:ids},
        sellerUserId:input.sellerUserId,
        status:'ELIGIBLE',
        batchId:null,
      },
      data:{
        status:'PROCESSING',
        batchId:createdBatch.id,
      },
    });
    if(claimed.count!==ids.length) {
      throw new Problem('Concurrent settlement detected; one or more entries were already claimed.',409);
    }

    if(effectiveRail==='RAZORPAY_ROUTE') {
      const existingTransferRow=candidates.find(c=>c.razorpayTransferId);
      if(existingTransferRow?.razorpayTransferId) {
        if(isRazorpayRouteLiveEnabled()&&!existingTransferRow.razorpayHoldReleasedAt) {
          await releaseRouteTransferHold({transferId:existingTransferRow.razorpayTransferId});
        }
        routeTransferId=existingTransferRow.razorpayTransferId;
      } else {
        routeTransferId='route_batch_'+createdBatch.batchNumber;
      }
    }

    const finalized=await client.sellerPayoutBatch.update({
      where:{id:createdBatch.id},
      data:{
        status:'SETTLED',
        settledAt:now,
        ...(routeTransferId?{razorpayTransferId:routeTransferId}:{}),
      },
      include:{_count:{select:{entries:true}}},
    });

    await client.sellerPayoutLedger.updateMany({
      where:{id:{in:ids},batchId:createdBatch.id},
      data:{
        status:'SETTLED',
        settledAt:now,
        payoutRail:effectiveRail,
        utrNumber:effectiveRail==='MANUAL_UTR'?input.utrNumber!:null,
        ...(effectiveRail==='RAZORPAY_ROUTE'?{razorpayHoldReleasedAt:now}:{}),
      },
    });

    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:'SELLER_PAYOUT_SETTLED',
      entityType:'seller_payout_batch',
      entityId:finalized.id,
      afterJson:{
        batchNumber:finalized.batchNumber,
        sellerUserId:input.sellerUserId,
        payoutRail:effectiveRail,
        netPayoutPaise,
        entryCount:ids.length,
        bankAccountLast4:profile.bankAccountLast4??null,
      },
    });

    return {batch:finalized,deduplicated:false};
  });

  return {
    ok:true,
    deduplicated:result.deduplicated,
    batch:{
      id:result.batch.id,
      batchNumber:result.batch.batchNumber,
      sellerUserId:result.batch.sellerUserId,
      status:result.batch.status,
      payoutRail:result.batch.payoutRail,
      grossPaise:result.batch.grossPaise,
      commissionPaise:result.batch.commissionPaise,
      commissionGstPaise:result.batch.commissionGstPaise,
      tcsPaise:result.batch.tcsPaise,
      adjustmentsPaise:result.batch.adjustmentsPaise,
      netPayoutPaise:result.batch.netPayoutPaise,
      utrNumber:result.batch.utrNumber,
      razorpayTransferId:result.batch.razorpayTransferId,
      settledAt:result.batch.settledAt?.toISOString()??null,
      createdAt:result.batch.createdAt.toISOString(),
      entryCount:result.batch._count.entries,
    },
  };
}

const sellerOverrideSchema=z.object({
  sellerUserId:z.uuid(),
  commissionOverridePct:z.number().min(0).max(100).nullable(),
  payoutsEnabled:z.boolean().optional(),
  razorpayAccountId:z.union([z.literal(''),z.string().trim().regex(RAZORPAY_ACCOUNT_REGEX,'Linked account must start with acc_.')]).nullable().optional(),
});

export async function updateSellerPayoutOverride(
  actor:{id:string;email:string;role?:string},
  rawInput:unknown,
) {
  const input=sellerOverrideSchema.parse(rawInput);
  return transaction(async client=>{
    const existing=await client.sellerProfile.findUnique({where:{userId:input.sellerUserId}});
    if(!existing)throw new Problem('Seller profile not found.',404);
    const commissionOverrideBps=input.commissionOverridePct===null?null:Math.round(input.commissionOverridePct*100);
    const rzpPatch=input.razorpayAccountId!==undefined
      ?encryptSellerProfileFields(existing.id,{razorpayAccountId:input.razorpayAccountId||null})
      :{};
    const updated=await client.sellerProfile.update({
      where:{id:existing.id},
      data:{
        commissionOverrideBps,
        ...(input.payoutsEnabled!==undefined?{payoutsEnabled:input.payoutsEnabled}:{}),
        ...rzpPatch,
      },
    });
    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:'SELLER_COMMISSION_OVERRIDE_UPDATED',
      entityType:'seller_profile',
      entityId:existing.id,
      beforeJson:{commissionOverrideBps:existing.commissionOverrideBps,payoutsEnabled:existing.payoutsEnabled},
      afterJson:{commissionOverrideBps:updated.commissionOverrideBps,payoutsEnabled:updated.payoutsEnabled},
    });
    return presentBankProfile(decryptSellerProfile(updated));
  });
}

export async function exportAdminPayoutsCsv() {
  const overview=await getAdminPayoutsOverview();
  const esc=(v:unknown)=>'"'+String(v??'').replace(/^[=+\-@]/,"'$&").replaceAll('"','""')+'"';
  const header=['Seller ID','Business Name','Email','KYC Status','Effective Commission (%)','Bank Masked','Pending Escrow (INR)','Eligible Payout (INR)','Settled Total (INR)','Platform Commission (INR)'];
  const lines=overview.sellers.map(s=>[
    s.sellerUserId,
    s.businessName,
    s.email,
    s.verificationStatus,
    (s.effectiveCommissionBps/100).toFixed(2),
    s.bankAccountMasked??'Not Set',
    (s.pendingHoldPaise/100).toFixed(2),
    (s.eligibleNetPaise/100).toFixed(2),
    (s.settledTotalPaise/100).toFixed(2),
    (s.commissionEarnedPaise/100).toFixed(2),
  ].map(esc).join(','));
  return [header.map(esc).join(','),...lines].join('\n');
}
