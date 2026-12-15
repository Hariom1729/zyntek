import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {db,get,list,save,transaction,type Row,type Store} from '@backend/db/db';
import {decryptMandateRef,decryptWorkspacePii,encryptMandateRef} from '@backend/db/pii';
import {dispatchWorkspaceNotification} from '@backend/ops/notifications';
import {assertRazorpayHmac,createRazorpayOrderApi,getRazorpayConfig,signLocalSandboxPayment,verifyLocalSandboxPayment} from './razorpay-server';
import {
  computeBillableDays,
  computeStorageCharge,
  type BillingPeriodPreviewLine,
  type PartialDayRule,
  type StorageBillingBasis,
} from '@shared/saas-shared';
import {indiaDate} from '@shared/space-shared';
import {buildFrozenInvoiceSnapshot} from './invoice-snapshot';
import {getSiteConfig} from '@backend/admin/site-config';
import {emitWorkspaceWebhookEvent} from '@backend/ops/webhooks';

const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();

export function currentPeriodKey(dateStr=indiaDate()):string {
  return dateStr.slice(0,7); // YYYY-MM
}

export function periodBoundsFromKey(periodKey:string):{periodKey:string;start:string;end:string;startDate:Date;endDate:Date} {
  if(!/^\d{4}-\d{2}$/.test(periodKey))throw new Problem('Use YYYY-MM format for billing period.');
  const [y,m]=periodKey.split('-').map(Number);
  const startDate=new Date(Date.UTC(y,m-1,1));
  const endDate=new Date(Date.UTC(y,m,0));
  return {
    periodKey,
    start:startDate.toISOString().slice(0,10),
    end:endDate.toISOString().slice(0,10),
    startDate,
    endDate,
  };
}

export async function listSubscriptionPlans(activeOnly=false) {
  return db.subscriptionPlan.findMany({
    where:activeOnly?{active:true}:undefined,
    orderBy:{pricePaise:'asc'},
  });
}

export async function upsertSubscriptionPlan(
  adminActor:{id:string;email:string},
  raw:unknown,
) {
  const input=z.object({
    code:z.string().trim().min(2).max(40).regex(/^[a-z0-9_-]+$/i),
    name:z.string().trim().min(2).max(80),
    billingPeriod:z.enum(['MONTHLY','ANNUAL']).default('MONTHLY'),
    pricePaise:z.number().int().nonnegative().max(100_000_000),
    includedPalletDays:z.number().int().nonnegative().max(1_000_000).default(0),
    includedCartonsHandled:z.number().int().nonnegative().max(1_000_000).default(0),
    includedOrdersDispatched:z.number().int().nonnegative().max(1_000_000).default(0),
    overagePalletDayPaise:z.number().int().nonnegative().max(10_000_000).default(0),
    overageCartonPaise:z.number().int().nonnegative().max(10_000_000).default(0),
    overageOrderPaise:z.number().int().nonnegative().max(10_000_000).default(0),
    active:z.boolean().default(true),
  }).parse(raw);

  const code=input.code.toLowerCase();
  return transaction(async client=>{
    const saved=await client.subscriptionPlan.upsert({
      where:{code},
      create:{...input,code},
      update:{...input,code},
    });
    await save(client,'audit',ref('ZA'),{
      actor:adminActor.email,actorId:adminActor.id,action:'save subscription plan',
      target:'subscription_plan',reference:code,pricePaise:input.pricePaise,
    },adminActor.id);
    return saved;
  });
}

export async function listFacilityRatePolicies() {
  return db.facilityRatePolicy.findMany({orderBy:{warehouse:'asc'}});
}

export async function getFacilityRatePolicy(warehouse:string,client:Store=db) {
  const policy=await client.facilityRatePolicy.findUnique({where:{warehouse}});
  return policy??{
    id:'default',
    warehouse,
    timezone:'Asia/Kolkata',
    storageBillingBasis:'RESERVED' as StorageBillingBasis,
    palletDayRatePaise:0,
    cartonHandlingPaise:0,
    orderDispatchPaise:0,
    partialDayRule:'CEIL_FULL_DAY' as PartialDayRule,
    effectiveFrom:new Date(0),
    updatedByUserId:null,
    updatedAt:new Date(0),
  };
}

export async function saveFacilityRatePolicy(
  adminActor:{id:string;email:string},
  warehouse:string,
  raw:unknown,
) {
  const input=z.object({
    timezone:z.string().trim().min(2).max(60).default('Asia/Kolkata'),
    storageBillingBasis:z.enum(['RESERVED','OCCUPIED']),
    palletDayRatePaise:z.number().int().nonnegative().max(10_000_000),
    cartonHandlingPaise:z.number().int().nonnegative().max(10_000_000).default(0),
    orderDispatchPaise:z.number().int().nonnegative().max(10_000_000).default(0),
    partialDayRule:z.enum(['CEIL_FULL_DAY','PRORATA_HALF_DAY']).default('CEIL_FULL_DAY'),
    effectiveFrom:z.string().datetime().optional(),
  }).parse(raw);

  const effective=input.effectiveFrom?new Date(input.effectiveFrom):new Date();
  return transaction(async client=>{
    const wh=await get('warehouse',warehouse,client);
    if(!wh)throw new Problem('Warehouse not found.',404);
    const saved=await client.facilityRatePolicy.upsert({
      where:{warehouse},
      create:{
        warehouse,
        timezone:input.timezone,
        storageBillingBasis:input.storageBillingBasis,
        palletDayRatePaise:input.palletDayRatePaise,
        cartonHandlingPaise:input.cartonHandlingPaise,
        orderDispatchPaise:input.orderDispatchPaise,
        partialDayRule:input.partialDayRule,
        effectiveFrom:effective,
        updatedByUserId:adminActor.id,
      },
      update:{
        timezone:input.timezone,
        storageBillingBasis:input.storageBillingBasis,
        palletDayRatePaise:input.palletDayRatePaise,
        cartonHandlingPaise:input.cartonHandlingPaise,
        orderDispatchPaise:input.orderDispatchPaise,
        partialDayRule:input.partialDayRule,
        effectiveFrom:effective,
        updatedByUserId:adminActor.id,
      },
    });
    await client.facilityRateHistory.create({
      data:{
        warehouse,
        timezone:input.timezone,
        storageBillingBasis:input.storageBillingBasis,
        palletDayRatePaise:input.palletDayRatePaise,
        cartonHandlingPaise:input.cartonHandlingPaise,
        orderDispatchPaise:input.orderDispatchPaise,
        partialDayRule:input.partialDayRule,
        effectiveFrom:effective,
        updatedByUserId:adminActor.id,
      },
    });
    await save(client,'audit',ref('ZA'),{
      actor:adminActor.email,actorId:adminActor.id,action:'update facility rate policy',
      target:'facility_rate_policy',reference:warehouse,
      storageBillingBasis:input.storageBillingBasis,palletDayRatePaise:input.palletDayRatePaise,
      effectiveFrom:effective.toISOString(),
    },adminActor.id);
    return saved;
  });
}

export async function assignWorkspaceSubscription(
  actor:{id:string;email:string},
  workspaceId:string,
  raw:unknown,
) {
  const input=z.object({
    planCode:z.string().trim().min(2).max(40),
    autoDebitEnabled:z.boolean().optional(),
    mandateRef:z.string().trim().max(120).optional(),
  }).parse(raw);

  const plan=await db.subscriptionPlan.findUnique({where:{code:input.planCode.toLowerCase()}});
  if(!plan||!plan.active)throw new Problem('Active subscription plan not found.',404);

  const cfg=getRazorpayConfig();
  if(input.autoDebitEnabled) {
    if(!cfg.ready)throw new Problem('Auto-debit requires live payment provider configuration.',409);
    if(!input.mandateRef?.trim())throw new Problem('Customer mandate authorization is required to enable automatic debit.',422);
  }

  const bounds=periodBoundsFromKey(currentPeriodKey());
  const existingSub=await db.workspaceSubscription.findUnique({where:{workspaceId}});
  const subId=existingSub?.id??randomUUID();
  const encMandate=input.mandateRef!==undefined?encryptMandateRef(subId,input.mandateRef||null):undefined;
  const sub=await db.workspaceSubscription.upsert({
    where:{workspaceId},
    create:{
      id:subId,
      workspaceId,
      planId:plan.id,
      status:'ACTIVE',
      autoDebitEnabled:Boolean(input.autoDebitEnabled&&cfg.ready&&input.mandateRef),
      mandateRef:encMandate??null,
      currentPeriodStart:bounds.startDate,
      currentPeriodEnd:bounds.endDate,
    },
    update:{
      planId:plan.id,
      status:'ACTIVE',
      ...(input.autoDebitEnabled!==undefined?{autoDebitEnabled:Boolean(input.autoDebitEnabled&&cfg.ready&&input.mandateRef)}:{}),
      ...(encMandate!==undefined?{mandateRef:encMandate}:{}),
    },
  });
  await save(db,'audit',ref('ZA'),{
    actor:actor.email,actorId:actor.id,action:'assign workspace subscription',
    target:'workspace_subscription',reference:workspaceId,planCode:plan.code,
  },actor.id);
  return {subscription:{...sub,mandateRef:decryptMandateRef(sub)},plan};
}

export async function configureWorkspaceAutoDebit(
  actor:{id:string;email:string},
  workspaceId:string,
  raw:unknown,
) {
  const input=z.object({
    enabled:z.boolean(),
    mandateRef:z.string().trim().max(120).optional(),
  }).parse(raw);
  const cfg=getRazorpayConfig();
  if(input.enabled) {
    if(!cfg.ready)throw new Problem('Automatic debit requires live Razorpay subscription/mandate configuration.',409);
    if(!input.mandateRef?.trim())throw new Problem('Mandate authorization reference is required.',422);
  }
  const existing=await db.workspaceSubscription.findUnique({where:{workspaceId}});
  if(!existing)throw new Problem('Select a subscription plan before configuring automatic debit.',404);
  const nextMandate=input.enabled
    ?encryptMandateRef(existing.id,input.mandateRef??decryptMandateRef(existing))
    :null;
  const updated=await db.workspaceSubscription.update({
    where:{workspaceId},
    data:{
      autoDebitEnabled:input.enabled,
      mandateRef:nextMandate,
    },
  });
  return {...updated,mandateRef:decryptMandateRef(updated)};
}

export async function getWorkspaceCurrentCharges(workspaceId:string,requestedPeriodKey?:string) {
  const periodKey=requestedPeriodKey??currentPeriodKey();
  const bounds=periodBoundsFromKey(periodKey);
  const [sub,bookings,usageEvents,inventory,policies,invoices,siteConfig,workspace]=await Promise.all([
    db.workspaceSubscription.findUnique({where:{workspaceId}}),
    list('booking'),
    db.usageEvent.findMany({
      where:{
        workspaceId,
        serviceDate:{gte:bounds.startDate,lte:bounds.endDate},
      },
      orderBy:{createdAt:'asc'},
    }),
    db.warehouseInventory.findMany({where:{workspaceId}}),
    db.facilityRatePolicy.findMany(),
    db.workspaceInvoice.findMany({where:{workspaceId},orderBy:{periodKey:'desc'},take:24}),
    getSiteConfig(db),
    db.workspace.findUnique({where:{id:workspaceId},select:{id:true,name:true,gstin:true,billingEmail:true}}),
  ]);
  const decWorkspace=workspace?decryptWorkspacePii(workspace):null;

  const plan=sub?await db.subscriptionPlan.findUnique({where:{id:sub.planId}}):null;
  const policyMap=new Map(policies.map(p=>[p.warehouse,p]));

  const lines:BillingPeriodPreviewLine[]=[];
  let subscriptionPaise=0;
  if(plan) {
    subscriptionPaise=plan.pricePaise;
    lines.push({
      sourceEventKey:`sub:${plan.code}:${periodKey}`,
      metric:'SUBSCRIPTION_BASE',
      quantity:1,
      unit:plan.billingPeriod==='ANNUAL'?'year':'month',
      dates:`${bounds.start} to ${bounds.end}`,
      unitRatePaise:plan.pricePaise,
      amountPaise:plan.pricePaise,
      billingBasis:'PLAN',
      description:`${plan.name} plan (${periodKey})`,
    });
  }

  // Track explicitly recorded usage events first
  const recordedStorageBookings=new Set<string>();
  let usagePaise=0;
  for(const ev of usageEvents) {
    if(ev.metric==='PALLET_DAYS'&&ev.bookingKey)recordedStorageBookings.add(ev.bookingKey);
    lines.push({
      sourceEventKey:ev.sourceEventKey,
      bookingKey:ev.bookingKey??undefined,
      warehouse:ev.warehouse,
      metric:ev.metric,
      quantity:ev.quantity,
      unit:ev.unit,
      dates:ev.serviceDate.toISOString().slice(0,10),
      unitRatePaise:ev.unitRatePaise,
      amountPaise:ev.amountPaise,
      billingBasis:ev.billingBasis,
      description:ev.description,
    });
    usagePaise+=ev.amountPaise;
  }

  // Synthesize current-period storage usage for confirmed/active workspace bookings not yet closed into UsageEvent
  const invByBooking=new Map<string,number>();
  for(const row of inventory) {
    const net=Math.max(0,row.received+row.returned-row.dispatched);
    invByBooking.set(row.bookingKey,(invByBooking.get(row.bookingKey)??0)+net);
  }

  const wsBookings=bookings.filter(b=>
    b.workspaceId===workspaceId&&
    b.reconciliationRequired!==true&&
    ['confirmed','active','rescheduled','completed'].includes(String(b.status))
  );

  let prepaidCreditPaise=0;
  let remainingIncludedPalletDays=plan?.includedPalletDays??0;

  for(const b of wsBookings) {
    // Only include bookings overlapping the period OR explicitly belonging to the workspace in open billing
    if(!b.start||!b.end)continue;
    const overlapStart=b.start>bounds.start?b.start:bounds.start;
    const nextMonthStart=new Date(Date.UTC(bounds.endDate.getUTCFullYear(),bounds.endDate.getUTCMonth()+1,1)).toISOString().slice(0,10);
    const overlapEnd=b.end<nextMonthStart?b.end:nextMonthStart;
    if(overlapStart>=overlapEnd)continue;

    const acceptedPolicy=b.acceptedBillingPolicy as {
      storageBillingBasis?:StorageBillingBasis;
      palletDayRatePaise?:number;
      timezone?:string;
      partialDayRule?:PartialDayRule;
    }|undefined;
    const facPolicy=policyMap.get(String(b.facility));
    const basis:StorageBillingBasis=acceptedPolicy?.storageBillingBasis
      ??(facPolicy?.storageBillingBasis as StorageBillingBasis|undefined)
      ??'RESERVED';
    const ratePaise=acceptedPolicy?.palletDayRatePaise??facPolicy?.palletDayRatePaise??0;
    const days=computeBillableDays(overlapStart,overlapEnd,acceptedPolicy?.timezone??facPolicy?.timezone??'Asia/Kolkata',acceptedPolicy?.partialDayRule??'CEIL_FULL_DAY');
    const reservedUnits=Number(b.quantity??(Array.isArray(b.positionCodes)?b.positionCodes.length:0));
    const occupiedUnits=invByBooking.get(b.key)??Number(b.balance??b.received??0);

    // Count prepaid booking amounts as statement credit
    if(b.paidAt&&Number(b.amount??0)>0) {
      prepaidCreditPaise+=Number(b.amount??0);
    }

    if(!recordedStorageBookings.has(b.key)&&ratePaise>0) {
      const calc=computeStorageCharge({
        billingBasis:basis,
        reservedUnits,
        occupiedUnits,
        days,
        unitRatePaise:ratePaise,
        includedUnitDays:remainingIncludedPalletDays,
      });
      remainingIncludedPalletDays=Math.max(0,remainingIncludedPalletDays-calc.chargeableUnitDays);
      if(calc.chargeableUnitDays>0) {
        const displayUnits=basis==='OCCUPIED'?occupiedUnits:reservedUnits;
        lines.push({
          sourceEventKey:`storage:${b.key}:${periodKey}`,
          bookingKey:b.key,
          warehouse:String(b.facility),
          metric:'PALLET_DAYS',
          quantity:displayUnits*days,
          unit:`pallet-day (${displayUnits} × ${days}d)`,
          dates:`${overlapStart} to ${overlapEnd}`,
          unitRatePaise:ratePaise,
          amountPaise:calc.storageSubtotalPaise,
          billingBasis:basis,
          description:`Storage at ${b.facilityName??b.facility} (${b.key}) · ${basis} basis`,
        });
        usagePaise+=calc.storageSubtotalPaise;
      }
    }
  }

  const taxableSubtotalPaise=subscriptionPaise+usagePaise;
  const gstRatePct=siteConfig.tax.defaultSaasGstPct;
  const taxPaise=Math.round((taxableSubtotalPaise*gstRatePct)/100);
  const totalPaise=taxableSubtotalPaise+taxPaise;
  const appliedPrepaid=Math.min(totalPaise,prepaidCreditPaise);
  const balanceDuePaise=Math.max(0,totalPaise-appliedPrepaid);
  const existingInvoice=invoices.find(inv=>inv.periodKey===periodKey)??null;

  return {
    workspaceId,
    workspaceName:decWorkspace?.name??undefined,
    workspaceGstin:decWorkspace?.gstin??undefined,
    periodKey,
    periodStart:bounds.start,
    periodEnd:bounds.end,
    plan:plan?{code:plan.code,name:plan.name,pricePaise:plan.pricePaise,autoDebitEnabled:sub?.autoDebitEnabled??false}:null,
    autoDebitAvailable:getRazorpayConfig().ready&&Boolean(sub?.autoDebitEnabled&&sub?.mandateRef),
    subscriptionPaise,
    usagePaise,
    gstRatePct,
    gstRateBps:Math.round(gstRatePct*100),
    taxPaise,
    prepaidCreditPaise:appliedPrepaid,
    totalPaise,
    balanceDuePaise,
    lines,
    finalizedInvoice:existingInvoice,
    invoices,
  };
}

/**
 * Generates ONE immutable invoice per workspace + periodKey (`@@unique([workspaceId, periodKey])`).
 * Running twice safely returns the existing invoice without duplicating charges or invoices.
 */
export async function generateWorkspaceInvoice(
  workspaceId:string,
  periodKey=currentPeriodKey(),
  actor?:{id:string;email:string},
) {
  const existing=await db.workspaceInvoice.findUnique({
    where:{workspaceId_periodKey:{workspaceId,periodKey}},
  });
  if(existing)return {invoice:existing,created:false};

  const preview=await getWorkspaceCurrentCharges(workspaceId,periodKey);
  const bounds=periodBoundsFromKey(periodKey);
  const created=await transaction(async client=>{
    const race=await client.workspaceInvoice.findUnique({
      where:{workspaceId_periodKey:{workspaceId,periodKey}},
    });
    if(race)return {invoice:race,created:false};

    const invNumber=ref('INV');
    const [siteConfig,sellerWebsite]=await Promise.all([getSiteConfig(client),get('settings','website',client)]);
    const nowIso=new Date().toISOString();
    const frozenSnapshot=buildFrozenInvoiceSnapshot({
      kind:'saas',
      record:{
        key:invNumber,
        kind:'invoice',
        ownerId:null,
        createdAt:nowIso,
        updatedAt:nowIso,
        subtotal:preview.subscriptionPaise+preview.usagePaise,
        discount:0,
        tax:preview.taxPaise,
        effectiveTaxRatePct:preview.gstRatePct,
        total:preview.totalPaise,
        company:preview.workspaceName,
        gst:preview.workspaceGstin,
        lines:preview.lines.map(l=>({label:l.description,amount:l.amountPaise,tax:preview.gstRatePct})),
      },
      receiptNumber:invNumber,
      issuedAt:nowIso,
      paidPaise:preview.balanceDuePaise===0?preview.totalPaise:0,
      siteConfig,
      sellerWebsite,
    });
    const row=await client.workspaceInvoice.create({
      data:{
        invoiceNumber:invNumber,
        workspaceId,
        periodKey,
        periodStart:bounds.startDate,
        periodEnd:bounds.endDate,
        status:preview.balanceDuePaise===0?'PAID':'FINALIZED',
        subscriptionPaise:preview.subscriptionPaise,
        usagePaise:preview.usagePaise,
        taxPaise:preview.taxPaise,
        gstRateBps:preview.gstRateBps,
        prepaidCreditPaise:preview.prepaidCreditPaise,
        totalPaise:preview.totalPaise,
        paidPaise:0,
        balanceDuePaise:preview.balanceDuePaise,
        linesJson:preview.lines,
        invoiceSnapshotJson:JSON.parse(JSON.stringify(frozenSnapshot)),
        finalizedAt:new Date(),
        paidAt:preview.balanceDuePaise===0?new Date():null,
      },
    });
    if(actor) {
      await save(client,'audit',ref('ZA'),{
        actor:actor.email,actorId:actor.id,action:'generate workspace invoice',
        target:'workspace_invoice',reference:invNumber,workspaceId,periodKey,
        totalPaise:preview.totalPaise,balanceDuePaise:preview.balanceDuePaise,
      },actor.id);
    }
    return {invoice:row,created:true};
  });

  if(created.created) {
    await dispatchWorkspaceNotification({
      workspaceId,
      eventType:'invoice_issued',
      dedupeKey:`invoice:${created.invoice.id}`,
      title:`Statement ${created.invoice.invoiceNumber} issued (${periodKey})`,
      message:`Total ₹${(created.invoice.totalPaise/100).toFixed(2)} · Prepaid credit ₹${(created.invoice.prepaidCreditPaise/100).toFixed(2)} · Balance due ₹${(created.invoice.balanceDuePaise/100).toFixed(2)}.`,
      actionHref:'/seller/billing',
    }).catch(()=>{});

    await emitWorkspaceWebhookEvent({
      workspaceId,
      eventId:`evt_inv_${created.invoice.id}`,
      eventType:'invoice.issued',
      data:{
        invoiceId:created.invoice.id,
        invoiceNumber:created.invoice.invoiceNumber,
        periodKey,
        subscriptionPaise:created.invoice.subscriptionPaise,
        usagePaise:created.invoice.usagePaise,
        prepaidCreditPaise:created.invoice.prepaidCreditPaise,
        totalPaise:created.invoice.totalPaise,
        balanceDuePaise:created.invoice.balanceDuePaise,
      },
    }).catch(()=>{});
  }

  return created;
}

export async function createInvoiceAdjustment(
  adminActor:{id:string;email:string},
  invoiceId:string,
  raw:unknown,
) {
  const input=z.object({
    amountPaise:z.number().int().min(-100_000_000).max(100_000_000).refine(v=>v!==0,'Enter non-zero adjustment.'),
    reason:z.string().trim().min(3).max(500),
  }).parse(raw);

  return transaction(async client=>{
    const inv=await client.workspaceInvoice.findUnique({where:{id:invoiceId}});
    if(!inv)throw new Problem('Invoice not found.',404);
    const adj=await client.invoiceAdjustment.create({
      data:{
        invoiceId:inv.id,
        amountPaise:input.amountPaise,
        reason:input.reason,
        createdByUserId:adminActor.id,
        createdByEmail:adminActor.email,
      },
    });
    const nextBalance=Math.max(0,inv.balanceDuePaise+input.amountPaise);
    const updated=await client.workspaceInvoice.update({
      where:{id:inv.id},
      data:{
        balanceDuePaise:nextBalance,
        status:nextBalance===0?'PAID':inv.paidPaise>0?'PARTIALLY_PAID':'FINALIZED',
      },
    });
    await save(client,'audit',ref('ZA'),{
      actor:adminActor.email,actorId:adminActor.id,action:'invoice adjustment',
      target:'workspace_invoice',reference:inv.invoiceNumber,amountPaise:input.amountPaise,reason:input.reason,
    },adminActor.id);
    return {invoice:updated,adjustment:adj};
  });
}

export async function getInvoiceDetail(workspaceId:string,invoiceId:string) {
  const inv=await db.workspaceInvoice.findFirst({where:{id:invoiceId,workspaceId}});
  if(!inv)throw new Problem('Invoice not found.',404);
  const [adjustments,payments]=await Promise.all([
    db.invoiceAdjustment.findMany({where:{invoiceId:inv.id},orderBy:{createdAt:'desc'}}),
    db.invoicePaymentRecord.findMany({where:{invoiceId:inv.id},orderBy:{paidAt:'desc'}}),
  ]);
  return {invoice:inv,adjustments,payments};
}

/**
 * Idempotent invoice payment recorder (replaying a webhook with same `providerPaymentId`
 * writes zero duplicate payment rows and keeps `paidPaise` / `balanceDuePaise` exact).
 */
export async function recordInvoicePayment(params:{
  invoiceId:string;
  providerPaymentId:string;
  amountPaise:number;
  method:string;
  rawEventId?:string;
}) {
  return transaction(async client=>{
    const existing=await client.invoicePaymentRecord.findUnique({
      where:{providerPaymentId:params.providerPaymentId},
    });
    if(existing) {
      const inv=await client.workspaceInvoice.findUnique({where:{id:existing.invoiceId}});
      return {payment:existing,invoice:inv,idempotentReplay:true};
    }

    const inv=await client.workspaceInvoice.findUnique({where:{id:params.invoiceId}});
    if(!inv)throw new Problem('Invoice not found.',404);

    const payment=await client.invoicePaymentRecord.create({
      data:{
        invoiceId:inv.id,
        providerPaymentId:params.providerPaymentId,
        amountPaise:params.amountPaise,
        method:params.method,
        paidAt:new Date(),
        rawEventId:params.rawEventId??null,
      },
    });
    const nextPaid=inv.paidPaise+params.amountPaise;
    const nextBalance=Math.max(0,inv.balanceDuePaise-params.amountPaise);
    const updated=await client.workspaceInvoice.update({
      where:{id:inv.id},
      data:{
        paidPaise:nextPaid,
        balanceDuePaise:nextBalance,
        status:nextBalance===0?'PAID':'PARTIALLY_PAID',
        paidAt:nextBalance===0?new Date():inv.paidAt,
      },
    });
    if(nextBalance===0) {
      await client.opsTask.updateMany({
        where:{dedupeKey:`invoice:${inv.id}`,status:{not:'RESOLVED'}},
        data:{status:'RESOLVED',resolvedAt:new Date(),resolutionNote:`Paid via ${params.providerPaymentId}`},
      });
    }
    return {payment,invoice:updated,idempotentReplay:false};
  });
}

export async function createInvoiceRazorpayOrder(workspaceId:string,invoiceId:string,actor:{id:string;email:string}) {
  const cfg=getRazorpayConfig();
  if(!cfg.ready&&!cfg.sandboxAllowed)throw new Problem('Online payment is awaiting Razorpay configuration.',503);
  const inv=await db.workspaceInvoice.findFirst({where:{id:invoiceId,workspaceId}});
  if(!inv)throw new Problem('Invoice not found.',404);
  if(inv.balanceDuePaise<100)throw new Problem('Invoice balance is below ₹1 or already settled.');

  const provider=await createRazorpayOrderApi({
    amountPaise:inv.balanceDuePaise,
    receipt:inv.invoiceNumber,
    notes:{type:'workspace_invoice',invoiceId:inv.id,workspaceId,invoiceNumber:inv.invoiceNumber},
  });
  await save(db,'provider-order',provider.id,{
    targetKind:'workspace_invoice',
    reference:inv.id,
    workspaceId,
    amountPaise:inv.balanceDuePaise,
    sandbox:provider.sandbox,
  },actor.id);

  const spid='pay_sandbox_'+provider.id.slice(-10);
  return {
    key:cfg.ready?cfg.keyId:'rzp_sandbox_local',
    orderId:provider.id,
    amount:inv.balanceDuePaise,
    currency:'INR',
    invoiceId:inv.id,
    invoiceNumber:inv.invoiceNumber,
    sandbox:provider.sandbox,
    ...(provider.sandbox?{sandboxPaymentId:spid,sandboxSignature:signLocalSandboxPayment(provider.id,spid)}:{}),
  };
}

export async function verifyInvoiceRazorpayPayment(workspaceId:string,raw:unknown) {
  const input=z.object({
    invoiceId:z.string().min(1),
    razorpay_order_id:z.string().min(4),
    razorpay_payment_id:z.string().min(4),
    razorpay_signature:z.string().min(10),
  }).parse(raw);

  const link=await get('provider-order',input.razorpay_order_id);
  if(!link||link.targetKind!=='workspace_invoice'||link.workspaceId!==workspaceId||link.reference!==input.invoiceId) {
    throw new Problem('Invoice payment order not found.',404);
  }
  const cfg=getRazorpayConfig();
  if(link.sandbox&&cfg.sandboxAllowed) {
    if(!verifyLocalSandboxPayment(input.razorpay_order_id,input.razorpay_payment_id,input.razorpay_signature)) {
      throw new Problem('Invalid sandbox payment signature.',400);
    }
  } else {
    assertRazorpayHmac(input.razorpay_order_id+'|'+input.razorpay_payment_id,input.razorpay_signature,process.env.RAZORPAY_KEY_SECRET);
  }
  return recordInvoicePayment({
    invoiceId:input.invoiceId,
    providerPaymentId:input.razorpay_payment_id,
    amountPaise:Number(link.amountPaise??0),
    method:link.sandbox?'sandbox':'razorpay',
    rawEventId:'verify:'+input.razorpay_payment_id,
  });
}
