/**
 * Pure, client-safe Multi-Platform Seller Profit & Fee Calculation Engine
 * Supports 11 platforms across 3 groups (Indian E-Commerce, Quick Commerce, Global / UAE)
 * with a searchable 42-category commission table, shipping weight slabs, and GST/VAT math.
 */

export type CalculatorGroupId='indian-ecommerce'|'quick-commerce'|'global-uae';

export type PlatformSlug=
  |'amazon-india'
  |'flipkart'
  |'meesho'
  |'jiomart'
  |'ebay'
  |'etsy'
  |'blinkit'
  |'zepto'
  |'swiggy-instamart'
  |'amazon-uae'
  |'noon-uae';

export type ShippingTier='local'|'regional'|'national';

export type CurrencyCode='INR'|'AED';

export interface CalculatorGroupMeta {
  id:CalculatorGroupId;
  label:string;
  shortLabel:string;
  description:string;
}

export interface CategoryFeeEntry {
  id:string;
  name:string;
  segment:string;
  indianCommissionPct:number;
  quickCommerceCommissionPct:number;
  uaeCommissionPct:number;
  ebayCommissionPct:number;
  etsyCommissionPct:number;
}

export interface CalculatorDefaults {
  categoryId:string;
  sellingPrice:number;
  sourcingCost:number;
  commissionPct:number;
  // Marketplace fields
  closingFee:number;
  shippingTier:ShippingTier;
  weightGrams:number;
  packagingStorageCost:number;
  // Quick Commerce fields
  inwardingFee:number;
  storageFee:number;
  fulfillmentFee:number;
  // Tax on platform fees (18% GST in India, 5% VAT in UAE)
  taxRatePct:number;
}

export interface CalculatorFaq {
  question:string;
  answer:string;
}

export interface CalculatorPlatformConfig {
  slug:PlatformSlug;
  name:string;
  shortName:string;
  group:CalculatorGroupId;
  currency:CurrencyCode;
  currencySymbol:string;
  taxLabel:string;
  defaultTaxRatePct:number;
  commissionLabel:string;
  tagline:string;
  summary:string;
  feeHighlights:string[];
  shippingBaseRates?:Record<ShippingTier,{base500g:number;perExtra500g:number}>;
  defaults:CalculatorDefaults;
  formulaSteps:Array<{label:string;expression:string;note:string}>;
  faqs:CalculatorFaq[];
}

export interface CalculatorInputs {
  sellingPrice:number;
  sourcingCost:number;
  commissionPct:number;
  closingFee?:number;
  shippingTier?:ShippingTier;
  weightGrams?:number;
  shippingOverride?:number|null;
  packagingStorageCost?:number;
  inwardingFee?:number;
  storageFee?:number;
  fulfillmentFee?:number;
  taxRatePct?:number;
}

export interface FeeLineItem {
  key:string;
  label:string;
  hint:string;
  amount:number;
  kind:'fee'|'tax'|'cost';
}

export interface CalculatorResult {
  platform:PlatformSlug;
  group:CalculatorGroupId;
  currency:CurrencyCode;
  currencySymbol:string;
  sellingPrice:number;
  sourcingCost:number;
  commissionFee:number;
  closingFee:number;
  shippingFee:number;
  inwardingFee:number;
  storageFee:number;
  fulfillmentFee:number;
  packagingStorageCost:number;
  feesSubtotal:number;
  taxRatePct:number;
  taxOnFees:number;
  totalFees:number;
  estimatedPayout:number;
  netProfit:number;
  profitMarginPct:number;
  roiPct:number;
  isLoss:boolean;
  breakEvenPrice:number;
  lines:FeeLineItem[];
}

export const CALCULATOR_GROUPS:readonly CalculatorGroupMeta[]=[
  {
    id:'indian-ecommerce',
    label:'Indian E-Commerce',
    shortLabel:'Indian Marketplaces',
    description:'Referral commissions, closing fees, slab-based shipping tiers, packaging, and 18% GST on marketplace fees.',
  },
  {
    id:'quick-commerce',
    label:'Quick Commerce',
    shortLabel:'Quick Commerce',
    description:'Dark-store inwarding, storage, pick-pack fulfillment, category commission, and 18% GST for 10-minute delivery platforms.',
  },
  {
    id:'global-uae',
    label:'Global / UAE',
    shortLabel:'Global / UAE (AED)',
    description:'AED selling prices, referral fees, FBA/FBN fulfillment & storage rates, and 5% UAE VAT on platform fees.',
  },
] as const;

/** Searchable 42-category reference fee table (editable by the user on any calculator). */
export const CATEGORY_FEE_TABLE:readonly CategoryFeeEntry[]=[
  {id:'mobile-accessories',name:'Mobile & Tablet Accessories',segment:'Electronics',indianCommissionPct:17,quickCommerceCommissionPct:18,uaeCommissionPct:15,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'smartphones',name:'Smartphones & Feature Phones',segment:'Electronics',indianCommissionPct:6,quickCommerceCommissionPct:8,uaeCommissionPct:5,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'audio-headphones',name:'Headphones, Earbuds & Speakers',segment:'Electronics',indianCommissionPct:14,quickCommerceCommissionPct:16,uaeCommissionPct:11,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'laptops-tablets',name:'Laptops, Tablets & Monitors',segment:'Electronics',indianCommissionPct:6.5,quickCommerceCommissionPct:9,uaeCommissionPct:5.5,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'computer-peripherals',name:'Computer Keyboards, Mice & Storage',segment:'Electronics',indianCommissionPct:12,quickCommerceCommissionPct:15,uaeCommissionPct:9,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'smartwatches',name:'Smartwatches & Fitness Trackers',segment:'Electronics',indianCommissionPct:13,quickCommerceCommissionPct:15,uaeCommissionPct:10,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'cameras-photography',name:'Cameras, Lenses & Tripods',segment:'Electronics',indianCommissionPct:9,quickCommerceCommissionPct:12,uaeCommissionPct:8,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'small-appliances',name:'Small Kitchen & Home Appliances',segment:'Appliances',indianCommissionPct:10.5,quickCommerceCommissionPct:14,uaeCommissionPct:9,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'mens-apparel',name:'Men’s Apparel & Casual Wear',segment:'Fashion',indianCommissionPct:16,quickCommerceCommissionPct:19,uaeCommissionPct:15,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'womens-apparel',name:'Women’s Western & Ethnic Wear',segment:'Fashion',indianCommissionPct:17.5,quickCommerceCommissionPct:20,uaeCommissionPct:15,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'kids-apparel',name:'Kids & Infant Clothing',segment:'Fashion',indianCommissionPct:15,quickCommerceCommissionPct:18,uaeCommissionPct:14,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'footwear-casual',name:'Casual & Sports Footwear',segment:'Fashion',indianCommissionPct:15,quickCommerceCommissionPct:18,uaeCommissionPct:14,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'bags-luggage',name:'Backpacks, Handbags & Luggage',segment:'Fashion',indianCommissionPct:16,quickCommerceCommissionPct:18,uaeCommissionPct:15,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'eyewear-sunglasses',name:'Sunglasses & Optical Frames',segment:'Fashion',indianCommissionPct:18,quickCommerceCommissionPct:20,uaeCommissionPct:15,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'fashion-jewellery',name:'Fashion & Imitation Jewellery',segment:'Fashion',indianCommissionPct:21,quickCommerceCommissionPct:22,uaeCommissionPct:18,ebayCommissionPct:15,etsyCommissionPct:6.5},
  {id:'watches-analog',name:'Analog & Luxury Watches',segment:'Fashion',indianCommissionPct:15,quickCommerceCommissionPct:17,uaeCommissionPct:14,ebayCommissionPct:15,etsyCommissionPct:6.5},
  {id:'skincare-cosmetics',name:'Skincare, Serums & Cosmetics',segment:'Beauty & Health',indianCommissionPct:12,quickCommerceCommissionPct:18,uaeCommissionPct:12,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'haircare-grooming',name:'Haircare & Personal Grooming',segment:'Beauty & Health',indianCommissionPct:11,quickCommerceCommissionPct:17,uaeCommissionPct:11,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'fragrances-perfumes',name:'Perfumes, Deodorants & Mists',segment:'Beauty & Health',indianCommissionPct:13,quickCommerceCommissionPct:18,uaeCommissionPct:12,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'health-supplements',name:'Health Supplements & Protein',segment:'Beauty & Health',indianCommissionPct:11.5,quickCommerceCommissionPct:16,uaeCommissionPct:10,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'ayurveda-wellness',name:'Ayurveda & Herbal Wellness',segment:'Beauty & Health',indianCommissionPct:12,quickCommerceCommissionPct:16,uaeCommissionPct:11,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'medical-devices',name:'Home Medical Devices & Monitors',segment:'Beauty & Health',indianCommissionPct:9,quickCommerceCommissionPct:13,uaeCommissionPct:9,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'packaged-snacks',name:'Packaged Snacks & Dry Fruits',segment:'Grocery & FMCG',indianCommissionPct:8.5,quickCommerceCommissionPct:15,uaeCommissionPct:8,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'beverages-tea-coffee',name:'Tea, Coffee & Ready Beverages',segment:'Grocery & FMCG',indianCommissionPct:9,quickCommerceCommissionPct:16,uaeCommissionPct:8.5,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'staples-oils',name:'Grocery Staples, Grains & Oils',segment:'Grocery & FMCG',indianCommissionPct:7,quickCommerceCommissionPct:11,uaeCommissionPct:7,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'dairy-chilled',name:'Dairy, Bakery & Chilled Goods',segment:'Grocery & FMCG',indianCommissionPct:8,quickCommerceCommissionPct:13,uaeCommissionPct:8,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'household-cleaning',name:'Household Cleaning & Detergents',segment:'Grocery & FMCG',indianCommissionPct:8.5,quickCommerceCommissionPct:14,uaeCommissionPct:9,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'cookware-dining',name:'Cookware, Dining & Kitchen Tools',segment:'Home & Kitchen',indianCommissionPct:12.5,quickCommerceCommissionPct:16,uaeCommissionPct:12,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'home-decor',name:'Home Decor, Candles & Wall Art',segment:'Home & Kitchen',indianCommissionPct:16,quickCommerceCommissionPct:19,uaeCommissionPct:15,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'bedding-furnishings',name:'Bedsheets, Curtains & Furnishings',segment:'Home & Kitchen',indianCommissionPct:15,quickCommerceCommissionPct:18,uaeCommissionPct:14,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'storage-organizers',name:'Home Storage & Organizers',segment:'Home & Kitchen',indianCommissionPct:14,quickCommerceCommissionPct:17,uaeCommissionPct:13,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'lighting-led',name:'LED Bulbs, Lamps & Home Lighting',segment:'Home & Kitchen',indianCommissionPct:13.5,quickCommerceCommissionPct:16,uaeCommissionPct:12,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'furniture-flatpack',name:'Flat-Pack Furniture & Desks',segment:'Home & Kitchen',indianCommissionPct:14,quickCommerceCommissionPct:18,uaeCommissionPct:13,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'baby-diapers-care',name:'Baby Diapers, Wipes & Feeding',segment:'Baby & Toys',indianCommissionPct:8,quickCommerceCommissionPct:12,uaeCommissionPct:9,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'toys-board-games',name:'Toys, Puzzles & Board Games',segment:'Baby & Toys',indianCommissionPct:11.5,quickCommerceCommissionPct:16,uaeCommissionPct:12,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'fitness-equipment',name:'Fitness Gear, Yoga Mats & Weights',segment:'Sports & Outdoors',indianCommissionPct:13,quickCommerceCommissionPct:16,uaeCommissionPct:12,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'outdoor-camping',name:'Outdoor, Cycling & Travel Gear',segment:'Sports & Outdoors',indianCommissionPct:13.5,quickCommerceCommissionPct:16,uaeCommissionPct:12,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'books-education',name:'Books & Educational Material',segment:'Books & Office',indianCommissionPct:9,quickCommerceCommissionPct:14,uaeCommissionPct:12,ebayCommissionPct:14.95,etsyCommissionPct:6.5},
  {id:'office-stationery',name:'Office Supplies & Stationery',segment:'Books & Office',indianCommissionPct:11.5,quickCommerceCommissionPct:16,uaeCommissionPct:12,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'automotive-care',name:'Car & Bike Accessories & Care',segment:'Automotive',indianCommissionPct:13,quickCommerceCommissionPct:16,uaeCommissionPct:12,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'pet-food-supplies',name:'Pet Food, Treats & Accessories',segment:'Pet Care',indianCommissionPct:10.5,quickCommerceCommissionPct:15,uaeCommissionPct:10,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
  {id:'handmade-crafts',name:'Handmade Gifts, Ceramics & Crafts',segment:'Artisan & Gifts',indianCommissionPct:14,quickCommerceCommissionPct:18,uaeCommissionPct:13,ebayCommissionPct:13.25,etsyCommissionPct:6.5},
] as const;

export function getCategoryCommissionForPlatform(categoryId:string,platform:PlatformSlug):number {
  const cat=CATEGORY_FEE_TABLE.find(c=>c.id===categoryId)??CATEGORY_FEE_TABLE[0];
  if(platform==='meesho')return 0;
  if(platform==='ebay')return cat.ebayCommissionPct;
  if(platform==='etsy')return cat.etsyCommissionPct;
  if(platform==='blinkit'||platform==='zepto'||platform==='swiggy-instamart')return cat.quickCommerceCommissionPct;
  if(platform==='amazon-uae'||platform==='noon-uae')return cat.uaeCommissionPct;
  if(platform==='jiomart')return Number(Math.max(4,cat.indianCommissionPct-2).toFixed(2));
  return cat.indianCommissionPct;
}

export function searchCategories(query:string):readonly CategoryFeeEntry[] {
  const q=query.trim().toLowerCase();
  if(!q)return CATEGORY_FEE_TABLE;
  return CATEGORY_FEE_TABLE.filter(
    c=>c.name.toLowerCase().includes(q)||c.segment.toLowerCase().includes(q)||c.id.includes(q),
  );
}

const DEFAULT_IN_SHIPPING:Record<ShippingTier,{base500g:number;perExtra500g:number}>={
  local:{base500g:44,perExtra500g:13},
  regional:{base500g:54,perExtra500g:17},
  national:{base500g:75,perExtra500g:25},
};

export const CALCULATOR_PLATFORMS:readonly CalculatorPlatformConfig[]=[
  {
    slug:'amazon-india',
    name:'Amazon India',
    shortName:'Amazon.in',
    group:'indian-ecommerce',
    currency:'INR',
    currencySymbol:'₹',
    taxLabel:'GST on Fees',
    defaultTaxRatePct:18,
    commissionLabel:'Referral Fee (%)',
    tagline:'Calculate Amazon.in referral, closing, Easy Ship/FBA weight-handling, and 18% GST.',
    summary:'Estimate your exact net payout and unit profit on Amazon India across Local, Regional, and National shipping zones.',
    feeHighlights:['Category Referral %','Fixed Closing Fee','500g Weight-Slab Shipping','18% GST on Marketplace Fees'],
    shippingBaseRates:{
      local:{base500g:44,perExtra500g:13},
      regional:{base500g:54.5,perExtra500g:17},
      national:{base500g:75,perExtra500g:25},
    },
    defaults:{
      categoryId:'mobile-accessories',
      sellingPrice:999,
      sourcingCost:380,
      commissionPct:17,
      closingFee:26,
      shippingTier:'national',
      weightGrams:450,
      packagingStorageCost:25,
      inwardingFee:0,
      storageFee:0,
      fulfillmentFee:0,
      taxRatePct:18,
    },
    formulaSteps:[
      {label:'Referral Fee',expression:'Selling Price × (Referral % ÷ 100)',note:'Category-specific commission charged on the item selling price.'},
      {label:'Shipping Fee',expression:'Zone Base Rate + Extra 500g Slabs',note:'Computed from Local, Regional, or National tier and billable shipment weight.'},
      {label:'GST on Fees (18%)',expression:'(Referral + Closing + Shipping) × 18%',note:'Statutory 18% GST levied by Amazon India on seller service fees.'},
      {label:'Estimated Payout',expression:'Selling Price − Total Marketplace Fees',note:'Amount credited to your bank settlement before your sourcing & packaging costs.'},
    ],
    faqs:[
      {question:'How is Amazon India closing fee decided?',answer:'Amazon India charges a slab-based fixed closing fee based on the item selling price band and fulfillment channel (FBA, Easy Ship, or Self-Ship). You can edit the closing fee directly to match your exact slab.'},
      {question:'Does Amazon charge 18% GST on shipping and referral fees?',answer:'Yes. All Amazon India seller service fees—referral, closing, and weight-handling/shipping—attract 18% GST, which you can typically claim as Input Tax Credit (ITC) if GST-registered.'},
      {question:'How can ZYNTEK warehouses reduce my Amazon shipping costs?',answer:'Storing stock closer to regional demand hubs shifts orders from National to Regional/Local shipping tiers and lowers per-order pick-pack overhead.'},
    ],
  },
  {
    slug:'flipkart',
    name:'Flipkart',
    shortName:'Flipkart',
    group:'indian-ecommerce',
    currency:'INR',
    currencySymbol:'₹',
    taxLabel:'GST on Fees',
    defaultTaxRatePct:18,
    commissionLabel:'Commission Fee (%)',
    tagline:'Calculate Flipkart commission, fixed fee, forward shipping slab, and 18% GST.',
    summary:'Model Flipkart Seller Hub settlements across Local, Zonal (Regional), and National tiers with instant margin & ROI tracking.',
    feeHighlights:['Category Commission %','Fixed / Collection Fee','Local / Regional / National Slabs','18% GST on Fees'],
    shippingBaseRates:{
      local:{base500g:44,perExtra500g:14},
      regional:{base500g:52,perExtra500g:18},
      national:{base500g:68,perExtra500g:24},
    },
    defaults:{
      categoryId:'mens-apparel',
      sellingPrice:1199,
      sourcingCost:460,
      commissionPct:16,
      closingFee:28,
      shippingTier:'national',
      weightGrams:500,
      packagingStorageCost:24,
      inwardingFee:0,
      storageFee:0,
      fulfillmentFee:0,
      taxRatePct:18,
    },
    formulaSteps:[
      {label:'Commission Fee',expression:'Selling Price × (Commission % ÷ 100)',note:'Varies by vertical and price tier on Flipkart Seller Hub.'},
      {label:'Fixed & Shipping Fees',expression:'Fixed Fee + Weight-Slab Shipping',note:'Covers order processing and forward courier charges by delivery zone.'},
      {label:'GST on Fees (18%)',expression:'(Commission + Fixed + Shipping) × 18%',note:'18% GST applies on total marketplace service charges.'},
      {label:'Net Profit & ROI',expression:'Estimated Payout − Sourcing − Packaging',note:'Shows true take-home profit per unit and return on invested capital.'},
    ],
    faqs:[
      {question:'Does Flipkart charge a collection fee on prepaid and COD orders?',answer:'Flipkart bundles fixed/closing and payment handling charges depending on seller tier (Bronze, Silver, Gold). Enter your tier’s combined closing/fixed fee in the Closing Fee field.'},
      {question:'How do weight slabs work on Flipkart shipping?',answer:'Forward shipping is billed on the higher of dead weight or volumetric weight in 500g increments across Local, Zonal (Regional), and National lanes.'},
    ],
  },
  {
    slug:'meesho',
    name:'Meesho',
    shortName:'Meesho',
    group:'indian-ecommerce',
    currency:'INR',
    currencySymbol:'₹',
    taxLabel:'GST on Fees',
    defaultTaxRatePct:18,
    commissionLabel:'Commission (%)',
    tagline:'Calculate Meesho 0%-commission settlements, forward shipping, packaging, and net profit.',
    summary:'Meesho offers 0% marketplace commission on most categories—model shipping weight slabs, packaging cost, and true unit ROI cleanly.',
    feeHighlights:['0% Default Commission (Editable)','Weight-Slab Courier Cost','Packaging & Storage Overhead','18% GST on Shipping Fees'],
    shippingBaseRates:{
      local:{base500g:42,perExtra500g:14},
      regional:{base500g:51,perExtra500g:17},
      national:{base500g:66,perExtra500g:22},
    },
    defaults:{
      categoryId:'womens-apparel',
      sellingPrice:599,
      sourcingCost:260,
      commissionPct:0,
      closingFee:0,
      shippingTier:'national',
      weightGrams:450,
      packagingStorageCost:20,
      inwardingFee:0,
      storageFee:0,
      fulfillmentFee:0,
      taxRatePct:18,
    },
    formulaSteps:[
      {label:'Commission (0% Default)',expression:'Selling Price × (Commission % ÷ 100)',note:'Meesho charges 0% commission for standard suppliers; editable if you factor ad/promo spend.'},
      {label:'Forward Shipping',expression:'Zone Base Rate + Extra 500g Slabs',note:'Shipping fee deducted per delivered order based on weight and zone.'},
      {label:'GST on Shipping (18%)',expression:'(Commission + Closing + Shipping) × 18%',note:'18% GST applies to logistics/platform service charges.'},
      {label:'Net Profit',expression:'Estimated Payout − Sourcing − Packaging',note:'Factor in polybags, labels, and storage cost for accurate margins.'},
    ],
    faqs:[
      {question:'Is Meesho truly 0% commission?',answer:'Yes, Meesho defaults to 0% seller commission on standard catalog listings, making logistics weight, packaging cost, and RTO rate the primary drivers of profitability.'},
      {question:'Can I include RTO or ad allowance inside the Meesho calculator?',answer:'Yes—you can add a per-order RTO or marketing allowance inside Packaging/Storage Cost or Closing Fee to stress-test your net margin.'},
    ],
  },
  {
    slug:'jiomart',
    name:'JioMart',
    shortName:'JioMart',
    group:'indian-ecommerce',
    currency:'INR',
    currencySymbol:'₹',
    taxLabel:'GST on Fees',
    defaultTaxRatePct:18,
    commissionLabel:'Commission Fee (%)',
    tagline:'Calculate JioMart seller commission, fixed fee, shipping slab, and 18% GST.',
    summary:'Plan JioMart pricing across grocery, fashion, electronics, and home categories with instant payout and margin calculations.',
    feeHighlights:['Competitive Category Commission','Fixed Order Processing Fee','Tiered Shipping Calculator','18% GST on Fees'],
    shippingBaseRates:{
      local:{base500g:40,perExtra500g:12},
      regional:{base500g:50,perExtra500g:16},
      national:{base500g:65,perExtra500g:22},
    },
    defaults:{
      categoryId:'cookware-dining',
      sellingPrice:849,
      sourcingCost:370,
      commissionPct:10.5,
      closingFee:20,
      shippingTier:'regional',
      weightGrams:650,
      packagingStorageCost:22,
      inwardingFee:0,
      storageFee:0,
      fulfillmentFee:0,
      taxRatePct:18,
    },
    formulaSteps:[
      {label:'Category Commission',expression:'Selling Price × (Commission % ÷ 100)',note:'Based on your JioMart seller category agreement.'},
      {label:'Fixed & Shipping Fees',expression:'Closing Fee + Weight-Slab Shipping',note:'Calculated by zone and billable parcel weight.'},
      {label:'GST on Fees (18%)',expression:'Marketplace Fees Subtotal × 18%',note:'18% GST charged on marketplace service invoices.'},
      {label:'Net Profit & Margin',expression:'(Estimated Payout − Cost) ÷ Selling Price',note:'Instant profitability readout before listing your SKU.'},
    ],
    faqs:[
      {question:'How do JioMart commissions compare to Amazon and Flipkart?',answer:'JioMart often offers lower headline commission percentages in grocery, home, and select lifestyle verticals, though exact rates depend on your seller onboarding schedule.'},
      {question:'Does JioMart support regional warehouse dispatch?',answer:'Yes. Fulfilling from organized regional hubs reduces shipping transit zones and improves SLA compliance.'},
    ],
  },
  {
    slug:'ebay',
    name:'eBay Cross-Border',
    shortName:'eBay',
    group:'indian-ecommerce',
    currency:'INR',
    currencySymbol:'₹',
    taxLabel:'GST on Fees',
    defaultTaxRatePct:18,
    commissionLabel:'Final Value Fee (%)',
    tagline:'Calculate eBay final value fee, per-order fixed fee, courier tier, and 18% GST.',
    summary:'Estimate INR net margins for Indian exporters and cross-border sellers listing inventory on eBay.',
    feeHighlights:['Final Value Fee %','Per-Order Fixed Fee','Parcel Weight Shipping','18% GST on Service Fees'],
    shippingBaseRates:{
      local:{base500g:95,perExtra500g:40},
      regional:{base500g:180,perExtra500g:75},
      national:{base500g:320,perExtra500g:140},
    },
    defaults:{
      categoryId:'automotive-care',
      sellingPrice:2499,
      sourcingCost:950,
      commissionPct:13.25,
      closingFee:35,
      shippingTier:'national',
      weightGrams:500,
      packagingStorageCost:45,
      inwardingFee:0,
      storageFee:0,
      fulfillmentFee:0,
      taxRatePct:18,
    },
    formulaSteps:[
      {label:'Final Value Fee',expression:'Selling Price × (Final Value % ÷ 100)',note:'Standard eBay category percentage fee (editable for store subscribers).'},
      {label:'Per-Order & Shipping',expression:'Closing Fee + Parcel Weight Tier',note:'Accounts for fixed transaction fees and domestic/export courier dispatch.'},
      {label:'GST on Service Fees (18%)',expression:'Fees Subtotal × 18%',note:'Applicable tax on marketplace and logistics service charges.'},
      {label:'Net Profit & ROI',expression:'Estimated Payout − Sourcing − Packaging',note:'Measure true export/domestic profit in INR.'},
    ],
    faqs:[
      {question:'Why are eBay shipping presets higher than domestic marketplaces?',answer:'Indian eBay sellers frequently ship cross-border parcels; you can adjust the Shipping Tier or edit the weight/override to model domestic or international courier tariffs.'},
      {question:'Can I override the Final Value Fee for an eBay Store subscription?',answer:'Yes—edit the Final Value Fee % field directly to reflect your eBay Store tier discount.'},
    ],
  },
  {
    slug:'etsy',
    name:'Etsy India / Global',
    shortName:'Etsy',
    group:'indian-ecommerce',
    currency:'INR',
    currencySymbol:'₹',
    taxLabel:'GST on Fees',
    defaultTaxRatePct:18,
    commissionLabel:'Transaction Fee (%)',
    tagline:'Calculate Etsy 6.5% transaction fee, listing/payment processing fees, shipping, and 18% GST.',
    summary:'Built for Indian craft, decor, apparel, and artisan brands selling on Etsy with transparent fee and margin projections.',
    feeHighlights:['6.5% Etsy Transaction Fee','Listing + Payment Processing Fee','Export / Domestic Shipping Slab','18% GST on Seller Fees'],
    shippingBaseRates:{
      local:{base500g:75,perExtra500g:30},
      regional:{base500g:140,perExtra500g:60},
      national:{base500g:260,perExtra500g:110},
    },
    defaults:{
      categoryId:'handmade-crafts',
      sellingPrice:1899,
      sourcingCost:620,
      commissionPct:6.5,
      closingFee:68,
      shippingTier:'national',
      weightGrams:450,
      packagingStorageCost:55,
      inwardingFee:0,
      storageFee:0,
      fulfillmentFee:0,
      taxRatePct:18,
    },
    formulaSteps:[
      {label:'Transaction Fee (6.5%)',expression:'Selling Price × (Transaction % ÷ 100)',note:'Etsy’s standard marketplace transaction fee (editable if factoring Offsite Ads).'},
      {label:'Listing & Payment Fees',expression:'Closing Fee + Courier Shipping',note:'Captures listing renewal, payment gateway, and courier dispatch costs.'},
      {label:'GST on Fees (18%)',expression:'Marketplace Fees Subtotal × 18%',note:'18% GST on applicable digital marketplace and courier invoices.'},
      {label:'Artisan Net Profit',expression:'Estimated Payout − Material/Sourcing − Packaging',note:'Ensures custom gift-ready packaging never erodes your margin.'},
    ],
    faqs:[
      {question:'How should I account for Etsy Offsite Ads (12%–15%)?',answer:'Simply add your blended Offsite Ads percentage to the Transaction Fee % field to instantly preview your post-ad net profit.'},
      {question:'What goes into the Closing Fee field for Etsy?',answer:'Use the Closing Fee field for the combined per-order listing fee (~₹17) plus payment processing fee (~3%–4% + fixed fee).'},
    ],
  },
  {
    slug:'blinkit',
    name:'Blinkit',
    shortName:'Blinkit',
    group:'quick-commerce',
    currency:'INR',
    currencySymbol:'₹',
    taxLabel:'GST on Fees',
    defaultTaxRatePct:18,
    commissionLabel:'Category Commission (%)',
    tagline:'Calculate Blinkit quick-commerce commission, inwarding, dark-store storage, fulfillment, and 18% GST.',
    summary:'Model unit economics for Blinkit feeder warehouses and dark stores before dispatching your inbound ASN stock.',
    feeHighlights:['Category Commission %','Inwarding / GRN Fee','Dark-Store Storage Fee','Pick-Pack Fulfillment + 18% GST'],
    defaults:{
      categoryId:'packaged-snacks',
      sellingPrice:299,
      sourcingCost:135,
      commissionPct:15,
      closingFee:0,
      shippingTier:'local',
      weightGrams:250,
      packagingStorageCost:0,
      inwardingFee:6,
      storageFee:8,
      fulfillmentFee:24,
      taxRatePct:18,
    },
    formulaSteps:[
      {label:'Category Commission',expression:'Selling Price × (Commission % ÷ 100)',note:'Platform margin/commission agreed on your Blinkit SKU category.'},
      {label:'Dark-Store Ops Fees',expression:'Inwarding + Storage + Fulfillment Fee',note:'Per-unit GRN inwarding, shelf storage, and 10-minute pick-pack fulfillment.'},
      {label:'GST on Fees (18%)',expression:'(Commission + Inwarding + Storage + Fulfillment) × 18%',note:'18% GST charged on all platform & fulfillment service fees.'},
      {label:'Estimated Payout & Net Profit',expression:'Selling Price − Total Fees − Sourcing Cost',note:'Verify SKU viability before committing inventory to dark stores.'},
    ],
    faqs:[
      {question:'What is the Inwarding Fee on Blinkit?',answer:'Inwarding (or GRN) fee covers unloading, barcode verification, and put-away when your brand delivers stock to a Blinkit feeder hub or dark store.'},
      {question:'How does ZYNTEK help lower Blinkit storage & fulfillment costs?',answer:'Using a ZYNTEK mother warehouse lets you hold bulk inventory at lower monthly bay rates and replenish Blinkit dark stores in smaller, faster batches—cutting high dark-store aging storage fees.'},
    ],
  },
  {
    slug:'zepto',
    name:'Zepto',
    shortName:'Zepto',
    group:'quick-commerce',
    currency:'INR',
    currencySymbol:'₹',
    taxLabel:'GST on Fees',
    defaultTaxRatePct:18,
    commissionLabel:'Category Commission (%)',
    tagline:'Calculate Zepto commission, inwarding, storage, fulfillment fee, and 18% GST on fees.',
    summary:'Forecast Zepto brand margins accurately across FMCG, beauty, personal care, and D2C essentials.',
    feeHighlights:['Category Commission %','Hub Inwarding Fee','Per-Unit Storage Fee','Fulfillment Fee + 18% GST'],
    defaults:{
      categoryId:'skincare-cosmetics',
      sellingPrice:499,
      sourcingCost:190,
      commissionPct:18,
      closingFee:0,
      shippingTier:'local',
      weightGrams:200,
      packagingStorageCost:0,
      inwardingFee:7,
      storageFee:10,
      fulfillmentFee:28,
      taxRatePct:18,
    },
    formulaSteps:[
      {label:'Category Commission',expression:'Selling Price × (Commission % ÷ 100)',note:'Zepto category margin/commission percentage on MRP/selling price.'},
      {label:'Operations Fees',expression:'Inwarding + Storage + Fulfillment Fee',note:'Covers mother-hub inwarding, dark-store shelf rent, and last-mile fulfillment.'},
      {label:'GST on Fees (18%)',expression:'Fees Subtotal × 18%',note:'18% GST applied to all Zepto seller service charges.'},
      {label:'Net Profit & ROI',expression:'(Selling Price − Total Fees) − Sourcing Cost',note:'Instant check on whether your unit price sustains quick-commerce fees.'},
    ],
    faqs:[
      {question:'Why do Quick Commerce storage fees escalate on slow-moving SKUs?',answer:'Dark-store shelf space is scarce, so holding excess weeks of cover inside dark stores increases storage charges. Staging buffer stock in a ZYNTEK 3PL warehouse protects your unit margin.'},
      {question:'Are Zepto fees negotiable by volume?',answer:'Yes—every numeric input in this calculator is editable so you can enter your exact commercial rate card.'},
    ],
  },
  {
    slug:'swiggy-instamart',
    name:'Swiggy Instamart',
    shortName:'Instamart',
    group:'quick-commerce',
    currency:'INR',
    currencySymbol:'₹',
    taxLabel:'GST on Fees',
    defaultTaxRatePct:18,
    commissionLabel:'Category Commission (%)',
    tagline:'Calculate Swiggy Instamart commission, inwarding, storage, fulfillment, and 18% GST.',
    summary:'Evaluate unit profitability for Swiggy Instamart listings across groceries, beverages, personal care, and home staples.',
    feeHighlights:['Category Commission %','Inwarding Fee','Pod Storage Fee','Fulfillment Fee + 18% GST'],
    defaults:{
      categoryId:'beverages-tea-coffee',
      sellingPrice:349,
      sourcingCost:155,
      commissionPct:16,
      closingFee:0,
      shippingTier:'local',
      weightGrams:350,
      packagingStorageCost:0,
      inwardingFee:6,
      storageFee:9,
      fulfillmentFee:25,
      taxRatePct:18,
    },
    formulaSteps:[
      {label:'Category Commission',expression:'Selling Price × (Commission % ÷ 100)',note:'Instamart margin/commission percentage for your SKU category.'},
      {label:'Pod Operations Fees',expression:'Inwarding + Storage + Fulfillment Fee',note:'Per-unit inbound handling, pod storage, and rapid fulfillment fee.'},
      {label:'GST on Fees (18%)',expression:'Fees Subtotal × 18%',note:'18% GST levied on marketplace and logistics services.'},
      {label:'Estimated Payout & ROI',expression:'Selling Price − Total Fees − Sourcing Cost',note:'Clear margin and ROI readout per delivered unit.'},
    ],
    faqs:[
      {question:'What is included in Swiggy Instamart’s fulfillment fee?',answer:'Fulfillment covers picking, packing, and last-mile delivery dispatch from Instamart pods to the customer.'},
      {question:'Can I calculate negative margins on discounted promo SKUs?',answer:'Yes—if your selling price drops below fees + sourcing cost, the calculator flags the exact per-unit loss and negative margin %.'},
    ],
  },
  {
    slug:'amazon-uae',
    name:'Amazon UAE',
    shortName:'Amazon.ae',
    group:'global-uae',
    currency:'AED',
    currencySymbol:'AED ',
    taxLabel:'UAE VAT on Fees',
    defaultTaxRatePct:5,
    commissionLabel:'Referral Fee (%)',
    tagline:'Calculate Amazon.ae AED referral fees, FBA fulfillment, storage, and 5% UAE VAT.',
    summary:'Designed for UAE & GCC sellers expanding from India or operating locally on Amazon.ae with exact 5% VAT math.',
    feeHighlights:['AED Pricing & Settlement','Category Referral %','FBA Fulfillment & Storage (AED)','5% UAE VAT on Fees'],
    defaults:{
      categoryId:'audio-headphones',
      sellingPrice:149,
      sourcingCost:58,
      commissionPct:11,
      closingFee:0,
      shippingTier:'local',
      weightGrams:350,
      packagingStorageCost:0,
      inwardingFee:0,
      storageFee:2.5,
      fulfillmentFee:11.5,
      taxRatePct:5,
    },
    formulaSteps:[
      {label:'Referral Fee (AED)',expression:'Selling Price × (Referral % ÷ 100)',note:'Amazon.ae category referral fee calculated on the AED selling price.'},
      {label:'Fulfillment & Storage',expression:'Fulfillment Fee + Monthly Storage Fee',note:'FBA / Easy Ship pick-pack-deliver charge plus per-unit storage cost in AED.'},
      {label:'UAE VAT on Fees (5%)',expression:'(Referral + Fulfillment + Storage) × 5%',note:'Standard 5% UAE Value Added Tax applied on Amazon.ae seller service fees.'},
      {label:'Net Profit & ROI (AED)',expression:'Estimated Payout − Sourcing Cost',note:'Shows exact net profit in AED, margin %, and ROI %.'},
    ],
    faqs:[
      {question:'What VAT rate applies to Amazon UAE seller fees?',answer:'Amazon.ae charges 5% UAE VAT on referral, FBA fulfillment, and storage fees (editable if your VAT registration treatment differs).'},
      {question:'Can Indian export brands use this calculator for Amazon.ae?',answer:'Yes—enter your landed cost per unit in AED (product + freight + customs) as Sourcing Cost to get true AED net profit and ROI.'},
    ],
  },
  {
    slug:'noon-uae',
    name:'Noon UAE',
    shortName:'Noon.com',
    group:'global-uae',
    currency:'AED',
    currencySymbol:'AED ',
    taxLabel:'UAE VAT on Fees',
    defaultTaxRatePct:5,
    commissionLabel:'Referral Fee (%)',
    tagline:'Calculate Noon UAE AED referral commission, FBN fulfillment, storage, and 5% UAE VAT.',
    summary:'Estimate Fulfilled by Noon (FBN) and cross-dock payouts, 5% VAT on fees, and net AED profit per order.',
    feeHighlights:['AED Pricing & Payouts','Noon Category Referral %','FBN Fulfillment & Storage (AED)','5% UAE VAT on Fees'],
    defaults:{
      categoryId:'skincare-cosmetics',
      sellingPrice:119,
      sourcingCost:44,
      commissionPct:12,
      closingFee:0,
      shippingTier:'local',
      weightGrams:250,
      packagingStorageCost:0,
      inwardingFee:0,
      storageFee:2,
      fulfillmentFee:10,
      taxRatePct:5,
    },
    formulaSteps:[
      {label:'Noon Referral Fee',expression:'Selling Price × (Referral % ÷ 100)',note:'Noon UAE category referral percentage applied to selling price in AED.'},
      {label:'FBN Fulfillment & Storage',expression:'Fulfillment Fee + Storage Fee',note:'Fulfilled by Noon outbound handling and warehousing charge per unit.'},
      {label:'UAE VAT on Fees (5%)',expression:'(Referral + Fulfillment + Storage) × 5%',note:'5% UAE VAT on seller platform and logistics charges.'},
      {label:'Net Profit & Margin (AED)',expression:'(Estimated Payout − Sourcing Cost) ÷ Selling Price',note:'Check true unit margin before launching campaigns on Noon.'},
    ],
    faqs:[
      {question:'Does Noon charge different fees for FBN vs. Cross-Dock?',answer:'Yes—FBN (Fulfilled by Noon) combines storage and fulfillment fees, while Cross-Dock has different outbound handling rates. Adjust the Fulfillment and Storage fields to match your Noon contract.'},
      {question:'Is 5% VAT charged on Noon seller fees?',answer:'Yes, standard 5% UAE VAT applies to Noon marketplace and fulfillment service fees.'},
    ],
  },
] as const;

export const CALCULATOR_PLATFORM_SLUGS:readonly PlatformSlug[]=CALCULATOR_PLATFORMS.map(p=>p.slug);

export function getCalculatorPlatform(slug:string):CalculatorPlatformConfig|undefined {
  return CALCULATOR_PLATFORMS.find(p=>p.slug===slug);
}

export function getPlatformsByGroup(group:CalculatorGroupId):CalculatorPlatformConfig[] {
  return CALCULATOR_PLATFORMS.filter(p=>p.group===group);
}

function cleanNonNegative(value:number|undefined|null,fallback=0):number {
  if(typeof value!=='number'||!Number.isFinite(value))return fallback;
  return Math.max(0,value);
}

function round2(value:number):number {
  if(!Number.isFinite(value))return 0;
  return Math.round((value+Number.EPSILON)*100)/100;
}

export function computeMarketplaceShippingFee(
  platform:CalculatorPlatformConfig,
  tier:ShippingTier,
  weightGrams:number,
):number {
  const rates=platform.shippingBaseRates??DEFAULT_IN_SHIPPING;
  const spec=rates[tier]??rates.national;
  const safeWeight=cleanNonNegative(weightGrams,500);
  if(safeWeight<=0)return 0;
  const slabs=Math.max(1,Math.ceil(safeWeight/500));
  return round2(spec.base500g+(slabs-1)*spec.perExtra500g);
}

export function calculatePlatformProfit(
  slug:PlatformSlug,
  rawInputs:CalculatorInputs,
):CalculatorResult {
  const platform=getCalculatorPlatform(slug);
  if(!platform)throw new Error(`Unknown calculator platform: ${slug}`);

  const sellingPrice=cleanNonNegative(rawInputs.sellingPrice,0);
  const sourcingCost=cleanNonNegative(rawInputs.sourcingCost,0);
  const commissionPct=Math.min(100,cleanNonNegative(rawInputs.commissionPct,platform.defaults.commissionPct));
  const taxRatePct=Math.min(100,cleanNonNegative(rawInputs.taxRatePct??platform.defaultTaxRatePct,platform.defaultTaxRatePct));

  const commissionFee=round2(sellingPrice*(commissionPct/100));
  let closingFee=0;
  let shippingFee=0;
  let inwardingFee=0;
  let storageFee=0;
  let fulfillmentFee=0;
  let packagingStorageCost=0;
  let feesSubtotal=0;
  const lines:FeeLineItem[]=[];

  if(platform.group==='quick-commerce') {
    inwardingFee=round2(cleanNonNegative(rawInputs.inwardingFee,0));
    storageFee=round2(cleanNonNegative(rawInputs.storageFee,0));
    fulfillmentFee=round2(cleanNonNegative(rawInputs.fulfillmentFee,0));
    feesSubtotal=round2(commissionFee+inwardingFee+storageFee+fulfillmentFee);

    lines.push(
      {key:'commission',label:platform.commissionLabel,hint:`${commissionPct}% of selling price`,amount:commissionFee,kind:'fee'},
      {key:'inwarding',label:'Inwarding / GRN Fee',hint:'Per-unit dark-store inbound',amount:inwardingFee,kind:'fee'},
      {key:'storage',label:'Storage Fee',hint:'Per-unit dark-store shelf storage',amount:storageFee,kind:'fee'},
      {key:'fulfillment',label:'Fulfillment Fee',hint:'Pick, pack & quick delivery',amount:fulfillmentFee,kind:'fee'},
    );
  } else if(platform.group==='global-uae') {
    fulfillmentFee=round2(cleanNonNegative(rawInputs.fulfillmentFee,0));
    storageFee=round2(cleanNonNegative(rawInputs.storageFee,0));
    feesSubtotal=round2(commissionFee+fulfillmentFee+storageFee);

    lines.push(
      {key:'commission',label:platform.commissionLabel,hint:`${commissionPct}% of AED selling price`,amount:commissionFee,kind:'fee'},
      {key:'fulfillment',label:'Fulfillment Fee',hint:'FBA / FBN outbound handling',amount:fulfillmentFee,kind:'fee'},
      {key:'storage',label:'Storage Fee',hint:'Warehouse unit storage',amount:storageFee,kind:'fee'},
    );
  } else {
    const tier:ShippingTier=rawInputs.shippingTier??platform.defaults.shippingTier;
    const weightGrams=cleanNonNegative(rawInputs.weightGrams??platform.defaults.weightGrams,platform.defaults.weightGrams);
    closingFee=round2(cleanNonNegative(rawInputs.closingFee,0));
    shippingFee=rawInputs.shippingOverride!=null
      ?round2(cleanNonNegative(rawInputs.shippingOverride,0))
      :computeMarketplaceShippingFee(platform,tier,weightGrams);
    packagingStorageCost=round2(cleanNonNegative(rawInputs.packagingStorageCost,0));
    feesSubtotal=round2(commissionFee+closingFee+shippingFee);

    lines.push(
      {key:'commission',label:platform.commissionLabel,hint:`${commissionPct}% of selling price`,amount:commissionFee,kind:'fee'},
      {key:'closing',label:'Closing / Fixed Fee',hint:'Per-order processing slab',amount:closingFee,kind:'fee'},
      {
        key:'shipping',
        label:`Shipping Fee (${tier.charAt(0).toUpperCase()+tier.slice(1)})`,
        hint:`${Math.round(weightGrams)}g billable weight`,
        amount:shippingFee,
        kind:'fee',
      },
    );
  }

  const taxOnFees=round2(feesSubtotal*(taxRatePct/100));
  const totalFees=round2(feesSubtotal+taxOnFees);
  const estimatedPayout=round2(sellingPrice-totalFees);
  const totalSellerCost=round2(sourcingCost+packagingStorageCost);
  const netProfit=round2(estimatedPayout-totalSellerCost);
  const profitMarginPct=sellingPrice>0?round2((netProfit/sellingPrice)*100):0;
  const roiPct=totalSellerCost>0?round2((netProfit/totalSellerCost)*100):0;

  // Deterministic break-even selling price where Net Profit = 0
  const effectiveCommissionFactor=(commissionPct/100)*(1+taxRatePct/100);
  const fixedNonCommissionFees=round2((feesSubtotal-commissionFee)*(1+taxRatePct/100));
  const denominator=1-effectiveCommissionFactor;
  const breakEvenPrice=denominator>0.001?round2((totalSellerCost+fixedNonCommissionFees)/denominator):0;

  lines.push({
    key:'tax',
    label:`${platform.taxLabel} (${taxRatePct}%)`,
    hint:`${taxRatePct}% on platform fees subtotal`,
    amount:taxOnFees,
    kind:'tax',
  });
  if(packagingStorageCost>0) {
    lines.push({
      key:'packaging',
      label:'Packaging & Storage Cost',
      hint:'Seller box, polybag, label & warehousing',
      amount:packagingStorageCost,
      kind:'cost',
    });
  }
  lines.push({
    key:'sourcing',
    label:'Product Sourcing Cost',
    hint:'Landed cost per unit',
    amount:sourcingCost,
    kind:'cost',
  });

  return {
    platform:platform.slug,
    group:platform.group,
    currency:platform.currency,
    currencySymbol:platform.currencySymbol,
    sellingPrice,
    sourcingCost,
    commissionFee,
    closingFee,
    shippingFee,
    inwardingFee,
    storageFee,
    fulfillmentFee,
    packagingStorageCost,
    feesSubtotal,
    taxRatePct,
    taxOnFees,
    totalFees,
    estimatedPayout,
    netProfit,
    profitMarginPct,
    roiPct,
    isLoss:netProfit<0,
    breakEvenPrice,
    lines,
  };
}

export function formatCalculatorMoney(amount:number,currency:CurrencyCode):string {
  const safe=Number.isFinite(amount)?amount:0;
  const sign=safe<0?'−':'';
  const abs=Math.abs(safe);
  if(currency==='AED') {
    return `${sign}AED ${abs.toLocaleString('en-AE',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  }
  return `${sign}₹${abs.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
}

export function formatCalculatorPct(pct:number):string {
  const safe=Number.isFinite(pct)?pct:0;
  return `${safe.toFixed(2)}%`;
}

export function buildBreakdownCopyText(
  platform:CalculatorPlatformConfig,
  result:CalculatorResult,
  categoryName:string,
):string {
  const fmt=(v:number)=>formatCalculatorMoney(v,result.currency);
  const feeLines=result.lines.map(l=>`- ${l.label}: ${fmt(l.amount)}`).join('\n');
  return [
    `ZYNTEK ${platform.name} Profit & Fee Breakdown`,
    `Category: ${categoryName}`,
    `Selling Price: ${fmt(result.sellingPrice)}`,
    '',
    'Itemized Breakdown:',
    feeLines,
    '',
    `Total Platform Fees (incl. ${result.taxRatePct}% tax): ${fmt(result.totalFees)}`,
    `Estimated Payout: ${fmt(result.estimatedPayout)}`,
    `Net Profit: ${fmt(result.netProfit)}`,
    `Profit Margin: ${formatCalculatorPct(result.profitMarginPct)}`,
    `ROI: ${formatCalculatorPct(result.roiPct)}`,
    `Break-Even Selling Price: ${fmt(result.breakEvenPrice)}`,
  ].join('\n');
}

export interface DynamicSellerCalculatorOverrides {
  indiaGstPct?:number|null;
  uaeVatPct?:number|null;
  shippingSlabs?:Record<ShippingTier,{base500g:number;perExtra500g:number}>;
  platformOverrides?:Record<string,{
    defaultTaxRatePct?:number|null;
    closingFee?:number|null;
    inwardingFee?:number|null;
    storageFee?:number|null;
    fulfillmentFee?:number|null;
    packagingStorageCost?:number|null;
  }>;
  categoryCommissionOverrides?:Record<string,{
    indian?:number|null;
    quickCommerce?:number|null;
    uae?:number|null;
    ebay?:number|null;
    etsy?:number|null;
  }>;
}

export function resolveCategoryFeeTable(
  overrides?:DynamicSellerCalculatorOverrides['categoryCommissionOverrides'],
):CategoryFeeEntry[] {
  if(!overrides||!Object.keys(overrides).length)return [...CATEGORY_FEE_TABLE];
  return CATEGORY_FEE_TABLE.map(cat=>{
    const ov=overrides[cat.id];
    if(!ov)return cat;
    return {
      ...cat,
      indianCommissionPct:ov.indian!=null?ov.indian:cat.indianCommissionPct,
      quickCommerceCommissionPct:ov.quickCommerce!=null?ov.quickCommerce:cat.quickCommerceCommissionPct,
      uaeCommissionPct:ov.uae!=null?ov.uae:cat.uaeCommissionPct,
      ebayCommissionPct:ov.ebay!=null?ov.ebay:cat.ebayCommissionPct,
      etsyCommissionPct:ov.etsy!=null?ov.etsy:cat.etsyCommissionPct,
    };
  });
}

export function resolveCalculatorPlatform(
  slug:string,
  overrides?:DynamicSellerCalculatorOverrides,
  fallbackIndiaGstPct?:number,
  fallbackUaeVatPct?:number,
):CalculatorPlatformConfig|undefined {
  const base=CALCULATOR_PLATFORMS.find(p=>p.slug===slug);
  if(!base)return undefined;
  const platOv=overrides?.platformOverrides?.[base.slug];
  const resolvedTax=platOv?.defaultTaxRatePct!=null
    ?platOv.defaultTaxRatePct
    :base.currency==='AED'
      ?(overrides?.uaeVatPct!=null?overrides.uaeVatPct:(fallbackUaeVatPct??base.defaultTaxRatePct))
      :(overrides?.indiaGstPct!=null?overrides.indiaGstPct:(fallbackIndiaGstPct??base.defaultTaxRatePct));
  const taxTag=`${resolvedTax}% ${base.currency==='AED'?'VAT':'GST'}`;
  const updatedHighlights=base.feeHighlights.map(h=>h.replace(/\d+(?:\.\d+)?%\s*(?:GST|VAT)/gi,taxTag));
  const updatedTagline=base.tagline.replace(/\d+(?:\.\d+)?%\s*(?:GST|VAT)/gi,taxTag);
  const updatedFormulaSteps=base.formulaSteps.map(step=>({
    ...step,
    label:step.label.replace(/\(\d+(?:\.\d+)?%\)/g,`(${resolvedTax}%)`),
    expression:step.expression.replace(/\d+(?:\.\d+)?%/g,`${resolvedTax}%`),
    note:step.note.replace(/\d+(?:\.\d+)?%\s*(?:GST|VAT)/gi,taxTag),
  }));
  const shippingBaseRates=base.shippingBaseRates&&overrides?.shippingSlabs
    ?{
      local:overrides.shippingSlabs.local??base.shippingBaseRates.local,
      regional:overrides.shippingSlabs.regional??base.shippingBaseRates.regional,
      national:overrides.shippingSlabs.national??base.shippingBaseRates.national,
    }
    :base.shippingBaseRates;
  return {
    ...base,
    defaultTaxRatePct:resolvedTax,
    tagline:updatedTagline,
    feeHighlights:updatedHighlights,
    formulaSteps:updatedFormulaSteps,
    shippingBaseRates,
    defaults:{
      ...base.defaults,
      taxRatePct:resolvedTax,
      ...(platOv?.closingFee!=null?{closingFee:platOv.closingFee}:{}),
      ...(platOv?.inwardingFee!=null?{inwardingFee:platOv.inwardingFee}:{}),
      ...(platOv?.storageFee!=null?{storageFee:platOv.storageFee}:{}),
      ...(platOv?.fulfillmentFee!=null?{fulfillmentFee:platOv.fulfillmentFee}:{}),
      ...(platOv?.packagingStorageCost!=null?{packagingStorageCost:platOv.packagingStorageCost}:{}),
    },
  };
}

export function resolveAllCalculatorPlatforms(
  overrides?:DynamicSellerCalculatorOverrides,
  fallbackIndiaGstPct?:number,
  fallbackUaeVatPct?:number,
):CalculatorPlatformConfig[] {
  return CALCULATOR_PLATFORMS.map(p=>resolveCalculatorPlatform(p.slug,overrides,fallbackIndiaGstPct,fallbackUaeVatPct)??p);
}
