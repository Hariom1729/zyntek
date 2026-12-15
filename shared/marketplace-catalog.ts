/**
 * Pure, client-safe catalog for ZYNTEK's Quick Commerce Hub,
 * Indian / Quick Commerce / Global Marketplace Network, and Account Reconciliation offerings.
 */

export type NetworkSegmentId='indian'|'quick-commerce'|'global';

export interface QuickCommercePlatform {
  id:string;
  name:string;
  deliveryPromise:string;
  onboardingWindow:string;
  darkStoreModel:string;
  complianceFocus:string;
  highlights:string[];
  calculatorHref:string;
  calculatorLabel:string;
  warehouseHref:string;
}

export interface MarketplaceNetworkChannel {
  id:string;
  name:string;
  segment:NetworkSegmentId;
  region:string;
  specialty:string;
  serviceFocus:string;
  calculatorHref?:string;
  actionHref:string;
  actionLabel:string;
}

export interface ReconciliationPillar {
  id:string;
  code:string;
  title:string;
  typicalLeakage:string;
  summary:string;
  checks:string[];
  fulfillmentLink:string;
}

export interface ReconciliationPlatformSupport {
  id:string;
  name:string;
  settlementCycle:string;
  commonDiscrepancies:string;
  calculatorHref?:string;
}

export const NETWORK_IMPACT_COUNTERS=[
  {value:22,suffix:'+',label:'Indian, Quick-Commerce & Global Channels'},
  {value:6,suffix:'',label:'10-Minute Dark-Store Networks Supported'},
  {value:99.4,suffix:'%',label:'On-Time Dispatch & Receiving SLA'},
  {value:48,suffix:'h',label:'Turnaround on Account & Fee Audits'},
] as const;

export const QUICK_COMMERCE_PLATFORMS:readonly QuickCommercePlatform[]=[
  {
    id:'blinkit',
    name:'Blinkit',
    deliveryPromise:'10–15 min urban delivery',
    onboardingWindow:'7–14 days catalog & PO readiness',
    darkStoreModel:'Mother-hub staging + frequent dark-store PO replenishment',
    complianceFocus:'EAN/UPC barcode compliance, 70%+ shelf-life gating, FSSAI & MRP labeling',
    highlights:[
      'SKU listing, brand registry & dark-store assortment mapping',
      'Automated PO scheduling from ZYNTEK mother warehouse bays',
      'Aging inventory monitoring to prevent dark-store storage penalties',
    ],
    calculatorHref:'/calculators/blinkit',
    calculatorLabel:'Blinkit Profit Calculator',
    warehouseHref:'/warehouse-booking',
  },
  {
    id:'zepto',
    name:'Zepto',
    deliveryPromise:'10-minute hyperlocal delivery',
    onboardingWindow:'7–12 days dark-store activation',
    darkStoreModel:'Feeder hub inwarding with velocity-based batch dispatch',
    complianceFocus:'Strict ASN appointment adherence, batch/expiry tagging, undamaged master cartons',
    highlights:[
      'End-to-end Zepto vendor portal onboarding & cataloging',
      'Batch/FEFO stock tracking inside ZYNTEK 3PL bays',
      'Margin & dark-store fee optimization before PO dispatch',
    ],
    calculatorHref:'/calculators/zepto',
    calculatorLabel:'Zepto Profit Calculator',
    warehouseHref:'/warehouse-booking',
  },
  {
    id:'swiggy-instamart',
    name:'Swiggy Instamart',
    deliveryPromise:'10–20 min pod fulfillment',
    onboardingWindow:'10–14 days pod catalog live',
    darkStoreModel:'Regional hub buffer stock feeding city-level Instamart pods',
    complianceFocus:'Pod-level carton labeling, GST HSN accuracy, rapid GRN reconciliation',
    highlights:[
      'Category mapping & search keyword optimization for Instamart',
      'GRN shortage tracking and automated claim documentation',
      'Lower storage cost by staging reserve pallets at ZYNTEK hubs',
    ],
    calculatorHref:'/calculators/swiggy-instamart',
    calculatorLabel:'Instamart Profit Calculator',
    warehouseHref:'/warehouse-booking',
  },
  {
    id:'flipkart-minutes',
    name:'Flipkart Minutes',
    deliveryPromise:'10–15 min metro fulfillment',
    onboardingWindow:'7–10 days for Flipkart sellers',
    darkStoreModel:'Unified Flipkart + Minutes stock allocation from ZYNTEK hubs',
    complianceFocus:'Flipkart FSN mapping, seal-intact packaging, strict dispatch cutoff slots',
    highlights:[
      'Seamless expansion for existing Flipkart Seller Hub brands',
      'Inventory split between national FBF and hyperlocal Minutes pods',
      'Unified settlement, weight-slab, and return reconciliation',
    ],
    calculatorHref:'/calculators/flipkart',
    calculatorLabel:'Flipkart Fee Calculator',
    warehouseHref:'/warehouse-booking',
  },
  {
    id:'amazon-now',
    name:'Amazon Now',
    deliveryPromise:'Sub-hour & hyperlocal Amazon delivery',
    onboardingWindow:'7–14 days ASIN & hub eligibility',
    darkStoreModel:'ASIN prep, FNSKU stickering & rapid replenishment from ZYNTEK 3PL',
    complianceFocus:'FNSKU barcode accuracy, polybag/bubble prep, appointment-verified drop-offs',
    highlights:[
      'Prep, kitting, and FNSKU stickering at ZYNTEK warehouse docks',
      'Fast-moving SKU forecasting across hyperlocal pin codes',
      'Reimbursement audits for missing or damaged inbound units',
    ],
    calculatorHref:'/calculators/amazon-india',
    calculatorLabel:'Amazon India Calculator',
    warehouseHref:'/warehouse-booking',
  },
  {
    id:'jiomart',
    name:'JioMart Hyperlocal',
    deliveryPromise:'Same-day & express local dispatch',
    onboardingWindow:'7–14 days onboarding & catalog approval',
    darkStoreModel:'Regional store & fulfillment center replenishment from ZYNTEK bays',
    complianceFocus:'GST invoice sync, accurate volumetric dimensions, clean outer carton marks',
    highlights:[
      'Complete JioMart onboarding across grocery, home, and lifestyle',
      'Regional inventory staging to compress shipping costs',
      'Ongoing catalog health, pricing hygiene & settlement audits',
    ],
    calculatorHref:'/calculators/jiomart',
    calculatorLabel:'JioMart Fee Calculator',
    warehouseHref:'/warehouse-booking',
  },
] as const;

export const QUICK_COMMERCE_WORKFLOW_PILLARS=[
  {
    step:'01',
    title:'Onboarding & Catalog Compliance',
    detail:'EAN/UPC barcodes, FSSAI/LMPC declarations, clean high-conversion titles, and HSN/GST mapping prepared cleanly so your SKUs pass dark-store QA on the first submission.',
  },
  {
    step:'02',
    title:'Mother-Hub Staging & Inwarding',
    detail:'Store bulk pallet inventory at ZYNTEK’s organized bays and dispatch right-sized ASN batches into Blinkit, Zepto, and Instamart feeder hubs—avoiding costly dark-store aging penalties.',
  },
  {
    step:'03',
    title:'GRN, Expiry & Margin Control',
    detail:'Track batch/FEFO shelf-life, verify every dark-store GRN receipt against outbound manifest counts, and reconcile inwarding, storage, and fulfillment deductions weekly.',
  },
] as const;

export const MARKETPLACE_NETWORK_CHANNELS:readonly MarketplaceNetworkChannel[]=[
  // 10 Indian Marketplaces
  {id:'amazon-in',name:'Amazon India',segment:'indian',region:'Pan-India',specialty:'All Categories · FBA & Easy Ship',serviceFocus:'Account ops, A+ listings, PPC, FBA prep & claims',calculatorHref:'/calculators/amazon-india',actionHref:'/services/amazon-account-management',actionLabel:'Amazon Services'},
  {id:'flipkart',name:'Flipkart',segment:'indian',region:'Pan-India',specialty:'Fashion, Electronics & Home',serviceFocus:'Seller Hub growth, FBF replenishment, ads & SLA defense',calculatorHref:'/calculators/flipkart',actionHref:'/services/flipkart-account-management',actionLabel:'Flipkart Services'},
  {id:'myntra',name:'Myntra',segment:'indian',region:'Pan-India',specialty:'Fashion, Footwear & Lifestyle',serviceFocus:'Brand onboarding, style cataloging, PPMP/SJIT dispatch & returns',actionHref:'/reconciliation',actionLabel:'Reconciliation & Ops'},
  {id:'meesho',name:'Meesho',segment:'indian',region:'Tier 1–4 India',specialty:'Value Fashion, Home & Accessories',serviceFocus:'0%-commission pricing, RTO reduction & bulk dispatch packing',calculatorHref:'/calculators/meesho',actionHref:'/marketplace-management',actionLabel:'Marketplace Ops'},
  {id:'ajio',name:'Ajio',segment:'indian',region:'Pan-India',specialty:'Apparel, Streetwear & Lifestyle',serviceFocus:'Catalog curation, JIT/SOR inventory sync & return grading',actionHref:'/reconciliation',actionLabel:'Ajio Ops & Claims'},
  {id:'nykaa',name:'Nykaa',segment:'indian',region:'Pan-India',specialty:'Beauty, Skincare & Wellness',serviceFocus:'Batch/expiry FEFO warehousing, listing SEO & replenishment',actionHref:'/warehouse-booking',actionLabel:'FEFO Warehousing'},
  {id:'jiomart-in',name:'JioMart',segment:'indian',region:'Pan-India',specialty:'FMCG, Kitchen & General Merchandise',serviceFocus:'Seller onboarding, catalog hygiene & regional hub fulfillment',calculatorHref:'/calculators/jiomart',actionHref:'/marketplace-management',actionLabel:'JioMart Support'},
  {id:'glowroad',name:'GlowRoad',segment:'indian',region:'Tier 2–4 India',specialty:'Social Commerce & Value Apparel',serviceFocus:'Catalogue syndication, low-cost polybag packing & dispatch',actionHref:'/fulfillment',actionLabel:'Fulfillment Support'},
  {id:'firstcry',name:'FirstCry',segment:'indian',region:'Pan-India',specialty:'Baby, Kids & Maternity',serviceFocus:'Strict safety compliance, kitting, barcode prep & PO dispatch',actionHref:'/fulfillment',actionLabel:'3PL & Prep'},
  {id:'tata-cliq',name:'Tata Cliq',segment:'indian',region:'Pan-India',specialty:'Premium Fashion, Watches & Electronics',serviceFocus:'Premium packaging SOPs, catalog QC & order SLA tracking',actionHref:'/marketplace-management',actionLabel:'Brand Management'},

  // 6 Quick Commerce
  {id:'qc-blinkit',name:'Blinkit',segment:'quick-commerce',region:'Metro & Tier-1',specialty:'10-Minute Delivery',serviceFocus:'Dark-store onboarding, PO replenishment & margin tracking',calculatorHref:'/calculators/blinkit',actionHref:'/quick-commerce',actionLabel:'Quick Commerce Hub'},
  {id:'qc-zepto',name:'Zepto',segment:'quick-commerce',region:'Metro & Tier-1',specialty:'10-Minute Delivery',serviceFocus:'Feeder hub inwarding, FEFO stock staging & catalog SEO',calculatorHref:'/calculators/zepto',actionHref:'/quick-commerce',actionLabel:'Quick Commerce Hub'},
  {id:'qc-instamart',name:'Swiggy Instamart',segment:'quick-commerce',region:'Metro & Tier-1',specialty:'10–20 Min Pod Delivery',serviceFocus:'Pod assortment planning, GRN verification & storage control',calculatorHref:'/calculators/swiggy-instamart',actionHref:'/quick-commerce',actionLabel:'Quick Commerce Hub'},
  {id:'qc-minutes',name:'Flipkart Minutes',segment:'quick-commerce',region:'Major Metros',specialty:'Hyperlocal Express',serviceFocus:'Flipkart + Minutes stock split & fast dispatch cutoffs',calculatorHref:'/calculators/flipkart',actionHref:'/quick-commerce',actionLabel:'Quick Commerce Hub'},
  {id:'qc-amazon-now',name:'Amazon Now',segment:'quick-commerce',region:'Major Metros',specialty:'Sub-Hour Express',serviceFocus:'FNSKU prep, rapid bay staging & reimbursement audits',calculatorHref:'/calculators/amazon-india',actionHref:'/quick-commerce',actionLabel:'Quick Commerce Hub'},
  {id:'qc-jiomart',name:'JioMart Express',segment:'quick-commerce',region:'Pan-India Hubs',specialty:'Hyperlocal & Same-Day',serviceFocus:'Regional warehouse staging & barcode-verified dispatch',calculatorHref:'/calculators/jiomart',actionHref:'/quick-commerce',actionLabel:'Quick Commerce Hub'},

  // 6 Global & UAE
  {id:'global-amazon',name:'Amazon Global',segment:'global',region:'US / UK / EU',specialty:'Cross-Border FBA Exports',serviceFocus:'Export carton prep, FNSKU labeling & global listing SEO',actionHref:'/growth-services',actionLabel:'Global Expansion'},
  {id:'global-amazon-ae',name:'Amazon.ae (UAE)',segment:'global',region:'UAE & GCC',specialty:'AED Marketplace · 5% VAT',serviceFocus:'AED margin modeling, FBA prep & GCC catalog localization',calculatorHref:'/calculators/amazon-uae',actionHref:'/calculators/amazon-uae',actionLabel:'Amazon.ae Calculator'},
  {id:'global-noon',name:'Noon UAE',segment:'global',region:'UAE / KSA / Egypt',specialty:'FBN & Cross-Dock · 5% VAT',serviceFocus:'Noon SKU readiness, FBN fee analysis & inventory planning',calculatorHref:'/calculators/noon-uae',actionHref:'/calculators/noon-uae',actionLabel:'Noon UAE Calculator'},
  {id:'global-etsy',name:'Etsy',segment:'global',region:'Global Artisan Buyers',specialty:'Handcrafted, Decor & Apparel',serviceFocus:'Artisan SEO, gift-ready protective packing & export dispatch',calculatorHref:'/calculators/etsy',actionHref:'/calculators/etsy',actionLabel:'Etsy Calculator'},
  {id:'global-walmart',name:'Walmart Marketplace',segment:'global',region:'United States',specialty:'High-Volume Retail',serviceFocus:'Catalog feeds, WFS prep documentation & compliance checks',actionHref:'/growth-services',actionLabel:'Export Readiness'},
  {id:'global-ebay',name:'eBay',segment:'global',region:'Global Cross-Border',specialty:'Auto Parts, Collectibles & Goods',serviceFocus:'Cross-border fee modeling, export cartons & tracking SLA',calculatorHref:'/calculators/ebay',actionHref:'/calculators/ebay',actionLabel:'eBay Calculator'},
] as const;

export const RECONCILIATION_PILLARS:readonly ReconciliationPillar[]=[
  {
    id:'payment',
    code:'01',
    title:'Payment & Settlement Reconciliation',
    typicalLeakage:'1.5% – 3.5% of GMV',
    summary:'Match every shipped order line against marketplace settlement reports (NEFT/UTR batches) so unpaid, short-settled, or silently deducted orders are caught every week.',
    checks:[
      'Order-to-UTR payout matching across prepaid and COD settlements',
      'Detection of duplicate commission or promo-funding deductions',
      'Unsettled order aging report with ticket escalation logs',
    ],
    fulfillmentLink:'Cross-checked directly against ZYNTEK outbound dispatch manifests.',
  },
  {
    id:'returns',
    code:'02',
    title:'Return & RTO Reconciliation',
    typicalLeakage:'2% – 5% of return volume',
    summary:'Verify every customer return and courier RTO physically arrives back at your warehouse—and file timely non-receipt claims before marketplace windows close.',
    checks:[
      'Courier RTO & customer return tracking vs. physical bay scan-in',
      'Wrong-item / switcheroo evidence capture with photo & video proof',
      'Automated SLA alerts before 7-day / 15-day claim deadlines expire',
    ],
    fulfillmentLink:'Backed by ZYNTEK warehouse inbound QC scan photos and GRN logs.',
  },
  {
    id:'weight',
    code:'03',
    title:'Weight & Volumetric Overcharge Audits',
    typicalLeakage:'₹15 – ₹85 per misbilled parcel',
    summary:'Catch courier weight-slab inflation where 500g parcels are billed as 1kg+ or volumetric dimensions are mismeasured at sortation centers.',
    checks:[
      'SKU master dead-weight & carton L×W×H audit vs. billed weight',
      'Bulk dispute packages with calibrated scale & dimension proof',
      'Packaging right-sizing recommendations to drop down a shipping slab',
    ],
    fulfillmentLink:'Verified using calibrated ZYNTEK dock weigh-scales and standardized cartons.',
  },
  {
    id:'damaged',
    code:'04',
    title:'Damaged & Missing Inventory Claims',
    typicalLeakage:'1% – 3% of transit & FBA stock',
    summary:'Recover SAFE-T, SPF, and FBA/dark-store reimbursement claims for transit-damaged returns, lost-in-transit shipments, and short GRN receipts.',
    checks:[
      'Amazon SAFE-T, Flipkart SPF & Meesho claim filing with SOP proof',
      'Inbound FBA / Quick-Commerce dark-store shortage reconciliation',
      'Claim approval tracking from ticket creation through bank credit',
    ],
    fulfillmentLink:'Uses timestamped ZYNTEK packing-station evidence and signed dock challans.',
  },
  {
    id:'gst',
    code:'05',
    title:'GST, TCS & Marketplace Fee Tax Reconciliation',
    typicalLeakage:'Clean ITC recovery & zero notice risk',
    summary:'Align marketplace GSTR-1/TCS statements, commission tax invoices (18% GST), and credit notes so your CA files clean monthly GST returns without losing Input Tax Credit.',
    checks:[
      'Order-level taxable value vs. GSTR-1 & marketplace TCS ledger match',
      '18% GST ITC verification on referral, closing, shipping & ad invoices',
      'Credit-note reconciliation for returns, cancellations & fee reversals',
    ],
    fulfillmentLink:'Synced with ZYNTEK GST-compliant warehouse storage & fulfillment invoices.',
  },
] as const;

export const RECONCILIATION_PLATFORMS:readonly ReconciliationPlatformSupport[]=[
  {id:'amazon',name:'Amazon India',settlementCycle:'7-day / 14-day NEFT',commonDiscrepancies:'SAFE-T claims, FBA inbound shortages, Easy Ship weight overcharges & fee GST ITC',calculatorHref:'/calculators/amazon-india'},
  {id:'flipkart',name:'Flipkart',settlementCycle:'7–10 days post-delivery',commonDiscrepancies:'SPF return claims, wrong-item returns, zonal shipping slab disputes & collection fees',calculatorHref:'/calculators/flipkart'},
  {id:'meesho',name:'Meesho',settlementCycle:'7 days post-delivery',commonDiscrepancies:'RTO non-receipt, damaged return claims, courier weight disputes & TCS alignment',calculatorHref:'/calculators/meesho'},
  {id:'myntra',name:'Myntra',settlementCycle:'Bi-weekly / monthly',commonDiscrepancies:'Return QC rejections, missing garment tags, PPMP/SJIT penalty disputes & credit notes'},
  {id:'ajio',name:'Ajio',settlementCycle:'Scheduled batch payouts',commonDiscrepancies:'SOR/JIT stock shrinkage, return grading mismatches & debit note reconciliations'},
  {id:'shopify',name:'Shopify D2C',settlementCycle:'PG + COD courier cycles',commonDiscrepancies:'COD remittance matching (Shiprocket/Delhivery), RTO billing & Razorpay settlement sync'},
] as const;

export type PlatformSlug =
  | 'amazon-india'
  | 'flipkart'
  | 'meesho'
  | 'jiomart'
  | 'ebay'
  | 'etsy'
  | 'blinkit'
  | 'zepto'
  | 'swiggy-instamart'
  | 'amazon-uae'
  | 'noon-uae';

export const CALCULATOR_PLATFORM_SLUGS: readonly PlatformSlug[] = [
  'amazon-india',
  'flipkart',
  'meesho',
  'jiomart',
  'ebay',
  'etsy',
  'blinkit',
  'zepto',
  'swiggy-instamart',
  'amazon-uae',
  'noon-uae',
] as const;
