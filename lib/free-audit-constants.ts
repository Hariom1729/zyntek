export const AUDIT_MARKETPLACES=[
  'Amazon',
  'Flipkart',
  'Meesho',
  'Myntra',
  'Ajio',
  'JioMart',
  'Blinkit',
  'Zepto',
  'Swiggy Instamart',
] as const;

export type AuditMarketplace=typeof AUDIT_MARKETPLACES[number];

export const AUDIT_LANGUAGES=[
  {code:'English',label:'English'},
  {code:'हिन्दी',label:'हिन्दी'},
  {code:'தமிழ்',label:'தமிழ்'},
  {code:'ಕನ್ನಡ',label:'ಕನ್ನಡ'},
  {code:'తెలుగు',label:'తెలుగు'},
  {code:'मराठी',label:'मराठी'},
] as const;

export type AuditLanguage=typeof AUDIT_LANGUAGES[number]['code'];

export const AUDIT_TYPES=[
  'Full Seller Account Audit',
  'Fee & Settlement Reconciliation Audit',
  'Quick Commerce Readiness Audit',
  'Listing SEO & Buy-Box Audit',
  '3PL & Storage Optimization Audit',
] as const;

export type AuditType=typeof AUDIT_TYPES[number];

export const AUDIT_DELIVERABLES=[
  {
    code:'01',
    title:'Account health & policy risk flags',
    detail:'Spot ODR, late dispatch, cancellation, and IP/catalog suppression risks before they trigger suspensions.',
  },
  {
    code:'02',
    title:'Listing & SEO gaps',
    detail:'Audit titles, backend search terms, A+ imagery, browse nodes, and conversion blockers across top SKUs.',
  },
  {
    code:'03',
    title:'Pricing, buy-box & fee leakage review',
    detail:'Identify weight-slab overcharges, missed SAFE-T/SPF claims, ad bleed, and negative-margin listings.',
  },
  {
    code:'04',
    title:'30-day growth & 3PL action plan',
    detail:'Walk away with a prioritized 30-day roadmap combining marketplace growth and ZYNTEK regional fulfillment.',
  },
] as const;

export function normalizeAuditIndianPhone(raw:string):string|null {
  const cleaned=raw.replace(/[\s\-().]/g,'');
  let digits=cleaned;
  if(digits.startsWith('+91'))digits=digits.slice(3);
  else if(digits.startsWith('91')&&digits.length===12)digits=digits.slice(2);
  else if(digits.startsWith('0')&&digits.length===11)digits=digits.slice(1);
  if(!/^[6-9]\d{9}$/.test(digits))return null;
  return `+91${digits}`;
}

export function mapPlatformSlugToAuditMarketplace(slug?:string):AuditMarketplace|undefined {
  if(!slug)return undefined;
  const map:Record<string,AuditMarketplace>={
    'amazon-india':'Amazon',
    'amazon-uae':'Amazon',
    flipkart:'Flipkart',
    meesho:'Meesho',
    jiomart:'JioMart',
    blinkit:'Blinkit',
    zepto:'Zepto',
    'swiggy-instamart':'Swiggy Instamart',
  };
  return map[slug];
}
