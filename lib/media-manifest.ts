import {HERO_3D_SLIDES,LEAD_SLIDES,OPERATIONS_SLIDES} from './hero-media';
import {visuals} from './visuals';

export type ManagedStaticMediaSpec={
  key:string;
  title:string;
  alt:string;
  folder:string;
  tags:string[];
  staticPath:string;
};

/**
 * Dedicated unique static WebP assets registered into the Media Library (`Entry` kind='media').
 * Combined with `lib/stock-photography.json`, `lib/hero-media.ts`, and `lib/visuals.ts`,
 * every single storefront slot resolves to its own 100% unique visual.
 */
export const UNIQUE_MANAGED_MEDIA:readonly ManagedStaticMediaSpec[]=[
  {
    key:'unique-category-marketplace-ops',
    title:'Marketplace Account Operations Command Desk',
    alt:'Ecommerce operations specialist managing multi-marketplace listings and inventory analytics across dual monitors',
    folder:'Category visuals',
    tags:['category','marketplace-management'],
    staticPath:'/images/categories/category-marketplace-ops.webp',
  },
  {
    key:'unique-category-growth-analytics',
    title:'Ecommerce Growth & Conversion Analytics Studio',
    alt:'Marketplace growth strategist reviewing advertising ROAS charts and product launch metrics at an analytics desk',
    folder:'Category visuals',
    tags:['category','growth-services'],
    staticPath:'/images/categories/category-growth-analytics.webp',
  },
  {
    key:'unique-category-warehouse-fulfillment',
    title:'High-Bay Fulfillment & Pallet Racking Center',
    alt:'Symmetrical multi-tier steel pallet racking aisle stocked with barcoded e-commerce cartons in a fulfillment hub',
    folder:'Category visuals',
    tags:['category','fulfillment'],
    staticPath:'/images/categories/category-warehouse-fulfillment.webp',
  },
  {
    key:'unique-service-intl-expansion',
    title:'International Marketplace & Cross-Border Freight Operations',
    alt:'Aerial view of intermodal container port cranes staging export cargo shipments for cross-border ecommerce trade',
    folder:'Service visuals',
    tags:['service','international-expansion'],
    staticPath:'/images/services/intl-expansion.webp',
  },
  {
    key:'unique-service-growth-strategy',
    title:'Multi-Channel Marketplace Growth Strategy Session',
    alt:'Overhead view of ecommerce strategists comparing quarterly marketplace growth charts and category expansion plans',
    folder:'Service visuals',
    tags:['service','growth-strategy'],
    staticPath:'/images/services/growth-strategy.webp',
  },
  {
    key:'unique-product-corrugated-cartons',
    title:'3-Ply Corrugated Kraft Shipping Cartons Studio Pack',
    alt:'Stack of crush-resistant 3-ply kraft corrugated shipping cartons arranged on a clean neutral studio surface',
    folder:'Product catalogue',
    tags:['product','packaging'],
    staticPath:'/images/products/corrugated-cartons-50.webp',
  },
  {
    key:'unique-product-thermal-labels',
    title:'Direct Thermal 4x6 Shipping Label Roll',
    alt:'Roll of smudge-proof 4x6 inch direct thermal shipping and barcode labels photographed in studio lighting',
    folder:'Product catalogue',
    tags:['product','labels'],
    staticPath:'/images/products/thermal-labels-4x6.webp',
  },
  {
    key:'unique-product-courier-polybags',
    title:'Tamper-Evident POD Courier Polybag Bundle',
    alt:'Water-resistant tamper-evident white courier mailer polybags with integrated transparent POD invoice sleeves',
    folder:'Product catalogue',
    tags:['product','polybags'],
    staticPath:'/images/products/tamper-courier-polybags.webp',
  },
  {
    key:'unique-product-wireless-scanner',
    title:'2D Wireless Handheld Warehouse Barcode Scanner',
    alt:'Cordless 2D handheld warehouse barcode and QR scanner seated in its charging dock with USB receiver cable',
    folder:'Product catalogue',
    tags:['product','hardware'],
    staticPath:'/images/products/wireless-2d-scanner.webp',
  },
  {
    key:'unique-warehouse-ranchi-hub',
    title:'ZYNTEK Ranchi Smart Fulfillment Facility',
    alt:'Modern steel-and-concrete fulfillment warehouse exterior with numbered loading dock bays and organized logistics yard',
    folder:'Warehouse facilities',
    tags:['warehouse','ranchi'],
    staticPath:'/images/warehouses/ranchi-fulfillment-hub.webp',
  },
  {
    key:'unique-resources-editorial-cover',
    title:'ZYNTEK Seller Playbooks & Fulfillment Guides Cover',
    alt:'Editorial flat-lay of logistics dispatch guides, shipping manifest notes, and analytics tablet on a clean desk',
    folder:'Site slots',
    tags:['resources','editorial'],
    staticPath:'/images/warehouses/resources-editorial-cover.webp',
  },
] as const;

export const SITE_SLOT_DEFAULT_MEDIA_KEYS:Readonly<Record<string,string>>={
  marketplace:'unique-category-marketplace-ops',
  growth:'unique-category-growth-analytics',
  warehouse:'unique-category-warehouse-fulfillment',
  resources:'unique-resources-editorial-cover',
  warehouseBooking:'stock-warehouse-supplies',
};

/**
 * 1-to-1 unique media key assignment for all 29 ZYNTEK services.
 */
export const SERVICE_MEDIA_KEYS:Readonly<Record<string,string>>={
  // Group 0: Marketplace Account Management (6)
  'amazon-account-management':'stock-marketplace',
  'flipkart-account-management':'stock-home',
  'meesho-account-management':'stock-ecommerce-accessories',
  'myntra-account-management':'stock-fashion',
  'jiomart-account-management':'stock-grocery',
  'all-online-platforms':'stock-international',

  // Group 1: Ecommerce Growth Services (12)
  'amazon-seller-account-strategy':'stock-growth',
  'amazon-seller-account-management':'stock-electronics',
  'flipkart-seller-account-management':'stock-personal-care',
  'product-listing-and-catalog-management':'stock-listing',
  'international-amazon-marketplace-expansion':'unique-service-intl-expansion',
  'ppc-advertising-management':'stock-advertising',
  'account-health-management':'stock-support',
  'brand-registry-support':'stock-brand',
  'gst-and-compliance-assistance':'stock-compliance',
  'product-launch-planning':'stock-beauty',
  'ecommerce-business-consultation':'stock-health',
  'marketplace-growth-strategy':'unique-service-growth-strategy',

  // Group 2: Fulfillment & Warehouse (11)
  'warehouse-storage':'stock-racks',
  'inventory-management':'stock-inventory',
  'order-processing':'stock-order-desk',
  'pick-and-pack-service':'stock-pick',
  'packing':'stock-pack',
  'dispatch-management':'stock-dispatch',
  'return-management':'stock-returns',
  'product-quality-check':'stock-quality',
  'stock-management':'stock-stock',
  'shipping-label-printing':'stock-label',
  'complete-order-fulfillment':'stock-fulfillment',
};

export const PRODUCT_MEDIA_KEYS:Readonly<Record<string,string>>={
  'corrugated-shipping-cartons-50':'unique-product-corrugated-cartons',
  'thermal-shipping-labels-4x6':'unique-product-thermal-labels',
  'tamper-evident-courier-bags-200':'unique-product-courier-polybags',
  'wireless-warehouse-barcode-scanner':'unique-product-wireless-scanner',
};

export const WAREHOUSE_MEDIA_KEYS:Readonly<Record<string,string>>={
  'ranchi-layout-preview':'unique-warehouse-ranchi-hub',
};

export const WALKTHROUGH_STAGE_MEDIA:Readonly<Record<'intake'|'qc'|'bay'|'sync'|'dispatch',{src:string;alt:string}>>={
  intake:{
    src:'/images/walkthrough/step-01-dock-intake.webp',
    alt:'Inbound receiving dock officer verifying arriving pallet cartons with a QR gate scanner at bay door',
  },
  qc:{
    src:'/images/walkthrough/step-02-qc-barcoding.webp',
    alt:'Quality inspection specialist grading SKU condition and applying thermal FNSKU barcode stickers at QC bench',
  },
  bay:{
    src:'/images/walkthrough/step-03-bay-putaway.webp',
    alt:'Reach operator slotting verified inventory cartons into numbered Zone, Rack, and Bay storage coordinates',
  },
  sync:{
    src:'/images/walkthrough/step-04-channel-pack.webp',
    alt:'Fulfillment packer sealing an outbound corrugated shipping carton with tape at a multi-channel pack desk',
  },
  dispatch:{
    src:'/images/walkthrough/step-05-carrier-dispatch.webp',
    alt:'Logistics courier team loading manifested e-commerce parcel cartons into an outbound line-haul delivery van',
  },
};

export const CASE_STUDY_MEDIA:Readonly<Record<string,{src:string;alt:string}>>={
  'amazon-electronics':{
    src:'/images/case-studies/case-amazon-electronics.webp',
    alt:'Wireless audio headphones and consumer electronics packaged with FNSKU barcode labels for Amazon fulfillment',
  },
  'flipkart-home':{
    src:'/images/case-studies/case-flipkart-homeware.webp',
    alt:'Ceramic kitchenware and cookware cushioned inside double-wall corrugated cartons for zero-breakage shipping',
  },
  'meesho-value':{
    src:'/images/case-studies/case-meesho-essentials.webp',
    alt:'High-volume everyday utility parcels sorted into labeled manifest totes for daily regional carrier pickup',
  },
  'myntra-fashion':{
    src:'/images/case-studies/case-myntra-apparel.webp',
    alt:'Apparel stylists inspecting garment quality and tags before branded polybag folding for D2C and fashion orders',
  },
  'warehouse-peak':{
    src:'/images/case-studies/case-warehouse-fmcg.webp',
    alt:'Elevated view of high-capacity pallet racking aisles prepared for peak-season multi-channel FMCG inventory surges',
  },
  'warehouse-qc':{
    src:'/images/case-studies/case-warehouse-fefo.webp',
    alt:'Batch-coded personal care and wellness bottles arranged cleanly on organized FEFO expiry-tracked shelving',
  },
};

export function normalizeMediaSrc(src:string):string {
  return src.trim().replace(/^https?:\/\/[^/]+/i,'').split('?')[0].split('#')[0];
}

export function collectStaticRegistryEntries():Array<{slot:string;src:string}> {
  const entries:Array<{slot:string;src:string}>=[];
  for(const slide of HERO_3D_SLIDES) entries.push({slot:`hero3d:${slide.id}`,src:normalizeMediaSrc(slide.src)});
  for(const slide of LEAD_SLIDES) entries.push({slot:`heroLead:${slide.id}`,src:normalizeMediaSrc(slide.src)});
  for(const slide of OPERATIONS_SLIDES) entries.push({slot:`operations:${slide.id}`,src:normalizeMediaSrc(slide.src)});
  for(const [id,media] of Object.entries(WALKTHROUGH_STAGE_MEDIA)) entries.push({slot:`walkthrough:${id}`,src:normalizeMediaSrc(media.src)});
  for(const [id,media] of Object.entries(CASE_STUDY_MEDIA)) entries.push({slot:`caseStudy:${id}`,src:normalizeMediaSrc(media.src)});
  for(const [id,visual] of Object.entries(visuals)) entries.push({slot:`editorial:${id}`,src:normalizeMediaSrc(visual.src)});
  return entries;
}
