import {z} from 'zod';
import {standardAddons} from './space-shared';

const short=z.string().trim().max(220);
const longText=z.string().trim().max(4000);
const percent=z.number().min(0).max(100);
const money=z.number().min(0).max(10_000_000);
const safeLink=z.string().trim().max(300).refine(v=>!v||/^\/(?!\/)/.test(v)||/^https:\/\//.test(v),'Use a relative path or HTTPS URL.');

export const billingCycleItemSchema=z.object({
  id:z.enum(['monthly','quarterly','annual']),
  label:short.min(1),
  badge:short.default(''),
  months:z.number().int().min(1).max(36),
  discountPct:percent,
});

export const billingShowcasePlanSchema=z.object({
  key:z.string().trim().min(1).max(80),
  title:short.min(1),
  monthlyInr:money,
  detail:short,
  href:safeLink.default('/services'),
});

export const standardAddonConfigSchema=z.object({
  key:z.string().trim().min(1).max(80).regex(/^[a-z0-9-]+$/i),
  title:short.min(1),
  price:money,
});

export const savingsModelSchema=z.object({
  selfSqFtRateInr:money.default(38),
  selfFixedOverheadInr:money.default(4500),
  selfStaffWageInr:money.default(18500),
  selfSecurityInr:money.default(3500),
  selfPackPerOrderInr:money.default(22),
  selfRtoWastePerOrderInr:money.default(34),
  selfPerPlatformOverheadInr:money.default(1200),
  zyntekBayMonthlyInr:money.default(3400),
  zyntekPickPackTierLowInr:money.default(21),
  zyntekPickPackTierMidInr:money.default(18),
  zyntekPickPackTierHighInr:money.default(15),
  zyntekReturnQcInr:money.default(16),
});

export const fulfillmentModuleConfigSchema=z.object({
  id:z.enum(['inbound-qc','barcode-fnsku','marketplace-prep','branded-packaging','fragile-protection','returns-qc']),
  title:short.min(1),
  description:short,
  ratePerUnitInr:money,
  unitLabel:short.min(1),
  weightInOrderFee:z.number().min(0).max(10),
  defaultSelected:z.boolean().optional(),
});

export const shippingSlabSchema=z.object({
  base500g:money,
  perExtra500g:money,
});

export const platformOverrideSchema=z.object({
  defaultTaxRatePct:percent.nullable().optional(),
  closingFee:money.nullable().optional(),
  inwardingFee:money.nullable().optional(),
  storageFee:money.nullable().optional(),
  fulfillmentFee:money.nullable().optional(),
  packagingStorageCost:money.nullable().optional(),
});

export const categoryCommissionOverrideSchema=z.object({
  indian:percent.nullable().optional(),
  quickCommerce:percent.nullable().optional(),
  uae:percent.nullable().optional(),
  ebay:percent.nullable().optional(),
  etsy:percent.nullable().optional(),
});

export const authorityStatSchema=z.object({
  value:z.number().min(0).max(1_000_000),
  suffix:short.default(''),
  label:short.min(1),
});

export const growthStepSchema=z.object({
  step:short.min(1),
  title:short.min(1),
  subtitle:short,
  checklist:z.array(short.min(1)).max(8),
});

export const trustPillarSchema=z.object({
  code:short.min(1),
  title:short.min(1),
  detail:longText,
});

export const marketplaceConfigSchema=z.object({
  defaultCommissionPct:percent.default(10),
  commissionGstPct:percent.default(18),
  tcsEnabled:z.boolean().default(true),
  tcsPct:z.number().min(0).max(5).default(0.5),
  returnHoldDays:z.number().int().min(0).max(60).default(7),
  payoutRailMode:z.enum(['MANUAL_LEDGER','RAZORPAY_ROUTE']).default('MANUAL_LEDGER'),
  categoryCommissionOverrides:z.record(z.string(),percent).default({}),
});

export const siteConfigSchema=z.object({
  version:z.number().int().min(1).default(1),
  tax:z.object({
    defaultProductGstPct:percent.default(18),
    defaultServiceGstPct:percent.default(18),
    defaultWarehouseGstPct:percent.default(18),
    defaultSaasGstPct:percent.default(18),
    uaeVatPct:percent.default(5),
    defaultWarehouseSacCode:z.string().trim().min(4).max(16).default('996729'),
    defaultServiceSacCode:z.string().trim().min(4).max(16).default('998599'),
    defaultProductHsnCode:z.string().trim().min(4).max(16).default('481910'),
    merchantLegalName:short.min(2).default('ZYNTEK Logistics Pvt. Ltd.'),
    merchantGstin:z.string().trim().max(20).default('20AAICZ9412K1Z5'),
    merchantStateCode:z.string().trim().regex(/^\d{2}$/).default('20'),
    merchantAddress:short.default('Ranchi, Jharkhand, India'),
  }),
  commerce:z.object({
    defaultShippingFeeInr:money.default(0),
    freeShippingThresholdInr:money.default(0),
    defaultDepositPercent:z.number().min(1).max(100).default(30),
    minCheckoutAmountInr:z.number().min(1).max(100_000).default(1),
    billingCycles:z.array(billingCycleItemSchema).min(1).max(6),
    billingShowcasePlans:z.array(billingShowcasePlanSchema).min(1).max(8),
  }),
  calculators:z.object({
    volumetricBufferPct:z.number().min(0).max(100).default(15),
    standardWarehouseAddons:z.array(standardAddonConfigSchema).max(30),
    savingsModel:savingsModelSchema,
    fulfillmentBundle:z.object({
      basePickFeeInr:money.default(8),
      gstRatePct:percent.nullable().default(null),
      modules:z.array(fulfillmentModuleConfigSchema).min(1).max(12),
    }),
    sellerCalculators:z.object({
      indiaGstPct:percent.nullable().default(null),
      uaeVatPct:percent.nullable().default(null),
      shippingSlabs:z.object({
        local:shippingSlabSchema,
        regional:shippingSlabSchema,
        national:shippingSlabSchema,
      }),
      platformOverrides:z.record(z.string(),platformOverrideSchema).default({}),
      categoryCommissionOverrides:z.record(z.string(),categoryCommissionOverrideSchema).default({}),
    }),
  }),
  storefront:z.object({
    announcementEnabled:z.boolean().default(false),
    announcementText:short.default('End-to-end marketplace management and warehouse fulfillment for growing brands.'),
    announcementLink:safeLink.default('/warehouse-booking'),
    announcementCta:short.default('Book a Slot'),
    whatsappDefaultMessage:short.default('Hi ZYNTEK team, I would like to discuss marketplace management or warehouse fulfillment.'),
    authorityStats:z.array(authorityStatSchema).max(6).default([]),
    growthSteps:z.array(growthStepSchema).max(6).default([]),
    trustPillars:z.array(trustPillarSchema).max(12).default([]),
  }),
  marketplace:marketplaceConfigSchema.default({
    defaultCommissionPct:10,
    commissionGstPct:18,
    tcsEnabled:true,
    tcsPct:0.5,
    returnHoldDays:7,
    payoutRailMode:'MANUAL_LEDGER',
    categoryCommissionOverrides:{},
  }),
});

export type SiteConfig=z.infer<typeof siteConfigSchema>;
export type SavingsModelConfig=z.infer<typeof savingsModelSchema>;
export type FulfillmentModuleConfig=z.infer<typeof fulfillmentModuleConfigSchema>;
export type BillingCycleConfig=z.infer<typeof billingCycleItemSchema>;
export type BillingShowcasePlanConfig=z.infer<typeof billingShowcasePlanSchema>;
export type SellerCalculatorOverrides=SiteConfig['calculators']['sellerCalculators'];

export const DEFAULT_SITE_CONFIG:SiteConfig={
  version:1,
  tax:{
    defaultProductGstPct:18,
    defaultServiceGstPct:18,
    defaultWarehouseGstPct:18,
    defaultSaasGstPct:18,
    uaeVatPct:5,
    defaultWarehouseSacCode:'996729',
    defaultServiceSacCode:'998599',
    defaultProductHsnCode:'481910',
    merchantLegalName:'ZYNTEK Logistics Pvt. Ltd.',
    merchantGstin:'20AAICZ9412K1Z5',
    merchantStateCode:'20',
    merchantAddress:'Ranchi, Jharkhand, India',
  },
  commerce:{
    defaultShippingFeeInr:0,
    freeShippingThresholdInr:0,
    defaultDepositPercent:30,
    minCheckoutAmountInr:1,
    billingCycles:[
      {id:'monthly',label:'Monthly',badge:'',months:1,discountPct:0},
      {id:'quarterly',label:'Quarterly',badge:'-10%',months:3,discountPct:10},
      {id:'annual',label:'Annual',badge:'-18%',months:12,discountPct:18},
    ],
    billingShowcasePlans:[
      {
        key:'marketplace-ops',
        title:'Marketplace Account Ops',
        monthlyInr:4999,
        detail:'Amazon, Flipkart & Meesho catalogue setup, SLA monitoring & daily hygiene',
        href:'/marketplace-management',
      },
      {
        key:'growth-ads',
        title:'Growth & Performance',
        monthlyInr:8999,
        detail:'Sponsored ads, pricing elasticity, A+ listings & velocity analytics',
        href:'/growth-services',
      },
      {
        key:'bay-storage',
        title:'3PL Pallet & Bay Storage',
        monthlyInr:3200,
        detail:'Per-bay 3D-mapped pallet/rack storage with 10-minute hold & GST invoicing',
        href:'/warehouse-booking',
      },
      {
        key:'quick-commerce-recon',
        title:'Quick Commerce & Audit',
        monthlyInr:6499,
        detail:'Blinkit, Zepto & Instamart dark-store PO prep plus weekly settlement & SAFE-T recovery',
        href:'/quick-commerce',
      },
    ],
  },
  calculators:{
    volumetricBufferPct:15,
    standardWarehouseAddons:standardAddons.map(a=>({key:a.key,title:a.title,price:a.price})),
    savingsModel:{
      selfSqFtRateInr:38,
      selfFixedOverheadInr:4500,
      selfStaffWageInr:18500,
      selfSecurityInr:3500,
      selfPackPerOrderInr:22,
      selfRtoWastePerOrderInr:34,
      selfPerPlatformOverheadInr:1200,
      zyntekBayMonthlyInr:3400,
      zyntekPickPackTierLowInr:21,
      zyntekPickPackTierMidInr:18,
      zyntekPickPackTierHighInr:15,
      zyntekReturnQcInr:16,
    },
    fulfillmentBundle:{
      basePickFeeInr:8,
      gstRatePct:null,
      modules:[
        {
          id:'inbound-qc',
          title:'Inbound Receiving & Quality Check',
          description:'Unload cartons at bay doors, count SKUs against ASN, and flag transit damages.',
          ratePerUnitInr:4,
          unitLabel:'per unit received',
          weightInOrderFee:0.4,
          defaultSelected:true,
        },
        {
          id:'barcode-fnsku',
          title:'Barcode / FNSKU Labeling',
          description:'Thermal-print and apply compliant FNSKU, EAN, or batch stickers before shelf putaway.',
          ratePerUnitInr:5,
          unitLabel:'per labeled unit',
          weightInOrderFee:0.65,
          defaultSelected:true,
        },
        {
          id:'marketplace-prep',
          title:'Amazon FBA / Flipkart FBF Prep',
          description:'Carton compliance checks, suffocation polybagging, and portal appointment booking.',
          ratePerUnitInr:14,
          unitLabel:'per order dispatched',
          weightInOrderFee:1.0,
          defaultSelected:true,
        },
        {
          id:'branded-packaging',
          title:'Custom Branded Packaging & Inserts',
          description:'Pack into custom D2C mailers with thank-you cards, warranty slips, or sample flyers.',
          ratePerUnitInr:9,
          unitLabel:'per order',
          weightInOrderFee:1.0,
        },
        {
          id:'fragile-protection',
          title:'Fragile Bubble Wrap & Double-Wall Protection',
          description:'Multi-layer honeycomb/bubble cushioning and heavy-duty corrugated box reinforcement.',
          ratePerUnitInr:12,
          unitLabel:'per parcel',
          weightInOrderFee:1.0,
        },
        {
          id:'returns-qc',
          title:'Returns QC & Restocking',
          description:'Video-logged RTO/customer return grading, outer-box swap, and instant stock re-listing.',
          ratePerUnitInr:16,
          unitLabel:'per returned unit',
          weightInOrderFee:0.14,
        },
      ],
    },
    sellerCalculators:{
      indiaGstPct:null,
      uaeVatPct:null,
      shippingSlabs:{
        local:{base500g:44,perExtra500g:13},
        regional:{base500g:54,perExtra500g:17},
        national:{base500g:75,perExtra500g:25},
      },
      platformOverrides:{},
      categoryCommissionOverrides:{},
    },
  },
  storefront:{
    announcementEnabled:false,
    announcementText:'End-to-end marketplace management and warehouse fulfillment for growing brands.',
    announcementLink:'/warehouse-booking',
    announcementCta:'Book a Slot',
    whatsappDefaultMessage:'Hi ZYNTEK team, I would like to discuss marketplace management or warehouse fulfillment.',
    authorityStats:[
      {value:22,suffix:'+',label:'Marketplace & Quick-Commerce Channels'},
      {value:99.4,suffix:'%',label:'On-Time Dispatch & Receiving SLA'},
      {value:48,suffix:'h',label:'Free Account & Fee Audit Turnaround'},
      {value:100,suffix:'%',label:'GST-Compliant Billing & Claim Trail'},
    ],
    growthSteps:[
      {
        step:'01',
        title:'Build the Foundation',
        subtitle:'Clean compliance, catalog architecture, and warehouse readiness from day one.',
        checklist:[
          'Marketplace seller verification, brand registry & category gating clearance',
          'SEO-structured titles, bullet copy, A+ assets & accurate HSN/GST mapping',
          'SKU master dimensioning, barcode labeling & FEFO batch setup',
          'Organized ZYNTEK mother-warehouse bay allocation with live floor visibility',
        ],
      },
      {
        step:'02',
        title:'Drive More Sales',
        subtitle:'Accelerate conversion, buy-box share, and profitable ad velocity across channels.',
        checklist:[
          'Daily buy-box defense, pricing hygiene & promotional event calendars',
          'ROAS-disciplined Amazon, Flipkart & Quick Commerce sponsored ad campaigns',
          'Rapid dispatch SLA adherence to lift organic search rank & badge eligibility',
          'Weekly fee, return, and weight-overcharge reconciliation to protect unit margins',
        ],
      },
      {
        step:'03',
        title:'Scale Without Limits',
        subtitle:'Expand into 10-minute dark stores, pan-India hubs, and UAE/Global channels seamlessly.',
        checklist:[
          'Multi-hub regional inventory staging to shrink National shipping costs',
          'Weekly Blinkit, Zepto & Swiggy Instamart dark-store ASN replenishment',
          'Cross-border launch readiness for Amazon.ae, Noon UAE, Etsy & eBay',
          'Dedicated operations desk with live Seller Hub KPIs, gate passes & GST billing',
        ],
      },
    ],
    trustPillars:[
      {
        code:'01',
        title:'Single Partner for Growth + Physical 3PL',
        detail:'No finger-pointing between agencies and warehouses—your account managers, packing floor, and reconciliation analysts operate on one shared system.',
      },
      {
        code:'02',
        title:'Live 2D/3D Floor-Mapped Warehousing',
        detail:'Inspect actual vacant bays, hold positions for 10 minutes with transparent GST pricing, and track inbound ASNs in real time.',
      },
      {
        code:'03',
        title:'Zero Hidden Fee Leakage',
        detail:'Every outbound weight, return QC scan, SAFE-T/SPF claim, and settlement UTR is audited weekly so earned revenue lands in your bank.',
      },
      {
        code:'04',
        title:'Quick-Commerce Shelf-Life Discipline',
        detail:'Strict FEFO batch tracking and barcode verification keep Blinkit, Zepto, and Instamart PO fill rates high without dark-store aging penalties.',
      },
      {
        code:'05',
        title:'Multi-Language Seller Operations Desk',
        detail:'Consultations and ongoing reviews available in English, हिन्दी, தமிழ், ಕನ್ನಡ, తెలుగు, and मराठी for founders and dispatch teams nationwide.',
      },
      {
        code:'06',
        title:'Audit-Ready GST & Enterprise Security',
        detail:'Every storage booking, product order, and fulfillment fee produces downloadable GST invoices, QR gate passes, and tamper-evident audit trails.',
      },
      {
        code:'07',
        title:'Role-Based Multi-User Seller Workspaces',
        detail:'Invite finance, catalog, and operations teammates with strict workspace permissions, invoice downloads, and shared live inventory visibility.',
      },
      {
        code:'08',
        title:'Pan-India Hub Network & Cutoff Speed',
        detail:'Position fast-moving SKUs closer to high-demand pin codes to shrink National shipping slabs and keep same-day carrier handovers predictable.',
      },
    ],
  },
  marketplace:{
    defaultCommissionPct:10,
    commissionGstPct:18,
    tcsEnabled:true,
    tcsPct:0.5,
    returnHoldDays:7,
    payoutRailMode:'MANUAL_LEDGER',
    categoryCommissionOverrides:{},
  },
};

export function extractStateCodeFromGstin(gstin?:string|null,fallback='20'):string {
  const clean=(gstin??'').trim();
  return /^\d{2}/.test(clean)?clean.slice(0,2):fallback;
}

/**
 * Safely merges raw site_config JSON + legacy Entry('settings','website') row over DEFAULT_SITE_CONFIG.
 */
export function mergeSiteConfig(
  raw?:Record<string,unknown>|null,
  legacyWebsite?:Record<string,unknown>|null,
):SiteConfig {
  const r=(raw&&typeof raw==='object'?raw:{}) as Record<string,any>;
  const w=(legacyWebsite&&typeof legacyWebsite==='object'?legacyWebsite:{}) as Record<string,any>;

  const legacyGstin=typeof w.gst==='string'&&w.gst.trim()?w.gst.trim():undefined;
  const taxMerged={
    ...DEFAULT_SITE_CONFIG.tax,
    ...(legacyGstin?{merchantGstin:legacyGstin,merchantStateCode:extractStateCodeFromGstin(legacyGstin,DEFAULT_SITE_CONFIG.tax.merchantStateCode)}:{}),
    ...(typeof w.address==='string'&&w.address.trim()?{merchantAddress:w.address.trim()}:{}),
    ...(r.tax&&typeof r.tax==='object'?r.tax:{}),
  };
  if(taxMerged.merchantGstin&&(!r.tax?.merchantStateCode||!/^\d{2}$/.test(String(taxMerged.merchantStateCode)))){
    taxMerged.merchantStateCode=extractStateCodeFromGstin(String(taxMerged.merchantGstin),'20');
  }

  const commerceRaw=r.commerce&&typeof r.commerce==='object'?r.commerce:{};
  const commerceMerged={
    ...DEFAULT_SITE_CONFIG.commerce,
    ...commerceRaw,
    billingCycles:Array.isArray(commerceRaw.billingCycles)&&commerceRaw.billingCycles.length
      ?commerceRaw.billingCycles
      :DEFAULT_SITE_CONFIG.commerce.billingCycles,
    billingShowcasePlans:Array.isArray(commerceRaw.billingShowcasePlans)&&commerceRaw.billingShowcasePlans.length
      ?commerceRaw.billingShowcasePlans
      :DEFAULT_SITE_CONFIG.commerce.billingShowcasePlans,
  };

  const calcRaw=r.calculators&&typeof r.calculators==='object'?r.calculators:{};
  const fbRaw=calcRaw.fulfillmentBundle&&typeof calcRaw.fulfillmentBundle==='object'?calcRaw.fulfillmentBundle:{};
  const scRaw=calcRaw.sellerCalculators&&typeof calcRaw.sellerCalculators==='object'?calcRaw.sellerCalculators:{};
  const slabsRaw=scRaw.shippingSlabs&&typeof scRaw.shippingSlabs==='object'?scRaw.shippingSlabs:{};

  const calculatorsMerged={
    ...DEFAULT_SITE_CONFIG.calculators,
    ...calcRaw,
    standardWarehouseAddons:Array.isArray(calcRaw.standardWarehouseAddons)&&calcRaw.standardWarehouseAddons.length
      ?calcRaw.standardWarehouseAddons
      :DEFAULT_SITE_CONFIG.calculators.standardWarehouseAddons,
    savingsModel:{
      ...DEFAULT_SITE_CONFIG.calculators.savingsModel,
      ...(calcRaw.savingsModel&&typeof calcRaw.savingsModel==='object'?calcRaw.savingsModel:{}),
    },
    fulfillmentBundle:{
      ...DEFAULT_SITE_CONFIG.calculators.fulfillmentBundle,
      ...fbRaw,
      modules:Array.isArray(fbRaw.modules)&&fbRaw.modules.length
        ?fbRaw.modules
        :DEFAULT_SITE_CONFIG.calculators.fulfillmentBundle.modules,
    },
    sellerCalculators:{
      ...DEFAULT_SITE_CONFIG.calculators.sellerCalculators,
      ...scRaw,
      shippingSlabs:{
        local:{...DEFAULT_SITE_CONFIG.calculators.sellerCalculators.shippingSlabs.local,...(slabsRaw.local??{})},
        regional:{...DEFAULT_SITE_CONFIG.calculators.sellerCalculators.shippingSlabs.regional,...(slabsRaw.regional??{})},
        national:{...DEFAULT_SITE_CONFIG.calculators.sellerCalculators.shippingSlabs.national,...(slabsRaw.national??{})},
      },
      platformOverrides:scRaw.platformOverrides&&typeof scRaw.platformOverrides==='object'?scRaw.platformOverrides:{},
      categoryCommissionOverrides:scRaw.categoryCommissionOverrides&&typeof scRaw.categoryCommissionOverrides==='object'?scRaw.categoryCommissionOverrides:{},
    },
  };

  const sfRaw=r.storefront&&typeof r.storefront==='object'?r.storefront:{};
  const storefrontMerged={
    ...DEFAULT_SITE_CONFIG.storefront,
    ...(typeof w.announcement==='string'&&w.announcement.trim()?{announcementText:w.announcement.trim()}:{}),
    ...sfRaw,
    authorityStats:Array.isArray(sfRaw.authorityStats)&&sfRaw.authorityStats.length
      ?sfRaw.authorityStats
      :DEFAULT_SITE_CONFIG.storefront.authorityStats,
    growthSteps:Array.isArray(sfRaw.growthSteps)&&sfRaw.growthSteps.length
      ?sfRaw.growthSteps
      :DEFAULT_SITE_CONFIG.storefront.growthSteps,
    trustPillars:Array.isArray(sfRaw.trustPillars)&&sfRaw.trustPillars.length
      ?sfRaw.trustPillars
      :DEFAULT_SITE_CONFIG.storefront.trustPillars,
  };

  const mktRaw=r.marketplace&&typeof r.marketplace==='object'?r.marketplace:{};
  const marketplaceMerged={
    ...DEFAULT_SITE_CONFIG.marketplace,
    ...mktRaw,
    categoryCommissionOverrides:mktRaw.categoryCommissionOverrides&&typeof mktRaw.categoryCommissionOverrides==='object'
      ?mktRaw.categoryCommissionOverrides
      :DEFAULT_SITE_CONFIG.marketplace.categoryCommissionOverrides,
  };

  const candidate={
    version:typeof r.version==='number'?r.version:1,
    tax:taxMerged,
    commerce:commerceMerged,
    calculators:calculatorsMerged,
    storefront:storefrontMerged,
    marketplace:marketplaceMerged,
  };
  const parsed=siteConfigSchema.safeParse(candidate);
  return parsed.success?parsed.data:DEFAULT_SITE_CONFIG;
}

/**
 * Resolves effective GST % distinguishing:
 *  - `null` / `undefined` => inherit global default from site_config
 *  - explicit `0` => 0% GST exempt!
 *  - explicit positive number => item-specific GST slab
 */
export function resolveEffectiveGstPct(
  itemTax:number|null|undefined,
  scope:'product'|'service'|'warehouse'|'saas',
  config:SiteConfig=DEFAULT_SITE_CONFIG,
):number {
  if(itemTax!==null&&itemTax!==undefined&&Number.isFinite(Number(itemTax))) {
    return Math.min(100,Math.max(0,Number(itemTax)));
  }
  switch(scope){
    case 'product':return config.tax.defaultProductGstPct;
    case 'service':return config.tax.defaultServiceGstPct;
    case 'warehouse':return config.tax.defaultWarehouseGstPct;
    case 'saas':return config.tax.defaultSaasGstPct;
  }
}

export function resolveEffectiveDepositPercent(
  facilityDepositPercent:number|null|undefined,
  config:SiteConfig=DEFAULT_SITE_CONFIG,
):number {
  if(facilityDepositPercent!==null&&facilityDepositPercent!==undefined&&Number.isFinite(Number(facilityDepositPercent))&&Number(facilityDepositPercent)>0) {
    return Math.min(100,Math.max(1,Number(facilityDepositPercent)));
  }
  return config.commerce.defaultDepositPercent;
}

export function resolveItemShippingPaise(
  itemShippingInr:number|null|undefined,
  isService:boolean,
  config:SiteConfig=DEFAULT_SITE_CONFIG,
):number {
  if(isService)return 0;
  const resolvedInr=itemShippingInr!==null&&itemShippingInr!==undefined&&Number.isFinite(Number(itemShippingInr))
    ?Math.max(0,Number(itemShippingInr))
    :Math.max(0,config.commerce.defaultShippingFeeInr);
  return Math.round(resolvedInr*100);
}

/**
 * Computes order-level shipping in paise respecting per-item shipping, global default shipping,
 * and freeShippingThresholdInr (when > 0 and net subtotal meets threshold).
 */
export function computeOrderShippingPaise(
  itemShippingsPaise:readonly number[],
  netSubtotalPaise:number,
  config:SiteConfig=DEFAULT_SITE_CONFIG,
):{shippingPaise:number;freeShippingApplied:boolean;perItemShippingPaise:number[]} {
  const thresholdPaise=Math.round(Math.max(0,config.commerce.freeShippingThresholdInr)*100);
  if(thresholdPaise>0&&netSubtotalPaise>=thresholdPaise) {
    return {
      shippingPaise:0,
      freeShippingApplied:true,
      perItemShippingPaise:itemShippingsPaise.map(()=>0),
    };
  }
  const clean=itemShippingsPaise.map(v=>Math.max(0,Math.round(v||0)));
  return {
    shippingPaise:clean.reduce((s,v)=>s+v,0),
    freeShippingApplied:false,
    perItemShippingPaise:clean,
  };
}

export type TaxPreviewResult={
  mode:'CGST_SGST'|'IGST';
  ratePct:number;
  halfRatePct:number;
  taxablePaise:number;
  cgstPaise:number;
  sgstPaise:number;
  igstPaise:number;
  totalTaxPaise:number;
  grandTotalPaise:number;
  merchantState:string;
  customerState:string;
};

export function computeGstPreview(
  taxablePaise:number,
  ratePct:number,
  merchantStateCode:string,
  customerGstinOrState?:string,
):TaxPreviewResult {
  const safeBase=Math.max(0,Math.round(taxablePaise||0));
  const safeRate=Math.min(100,Math.max(0,Number(ratePct)||0));
  const mState=/^\d{2}/.test((merchantStateCode||'').trim())?merchantStateCode.trim().slice(0,2):'20';
  const rawC=(customerGstinOrState||'').trim();
  const cState=/^\d{2}/.test(rawC)?rawC.slice(0,2):mState;
  const totalTaxPaise=Math.round((safeBase*safeRate)/100);
  const isInterState=cState!==mState;
  const cgstPaise=isInterState?0:Math.floor(totalTaxPaise/2);
  const sgstPaise=isInterState?0:totalTaxPaise-cgstPaise;
  const igstPaise=isInterState?totalTaxPaise:0;
  return {
    mode:isInterState?'IGST':'CGST_SGST',
    ratePct:safeRate,
    halfRatePct:Number((safeRate/2).toFixed(2)),
    taxablePaise:safeBase,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalTaxPaise,
    grandTotalPaise:safeBase+totalTaxPaise,
    merchantState:mState,
    customerState:cState,
  };
}
