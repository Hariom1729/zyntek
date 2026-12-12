import {z} from 'zod';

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

export const freeAuditSubmissionSchema=z.object({
  name:z.string().trim().min(2,'Enter your full name (at least 2 characters).').max(150),
  phone:z.string().trim().min(10,'Enter a valid 10-digit Indian mobile number (+91).').max(24)
    .refine(val=>normalizeAuditIndianPhone(val)!==null,'Enter a valid 10-digit Indian mobile number starting with 6–9.'),
  email:z.union([z.literal(''),z.string().trim().max(180).pipe(z.email('Enter a valid email address.'))]).optional().default(''),
  marketplaces:z.array(z.enum(AUDIT_MARKETPLACES)).min(1,'Select at least one marketplace to audit.').max(9),
  language:z.enum(['English','हिन्दी','தமிழ்','ಕನ್ನಡ','తెలుగు','मराठी']).default('English'),
  auditType:z.enum(AUDIT_TYPES).default('Full Seller Account Audit'),
  notes:z.string().trim().max(600).optional().default(''),
  pageUrl:z.string().trim().max(320).optional().default('/'),
  website_url:z.string().max(200).optional().default(''),
});

export type FreeAuditSubmissionInput=z.infer<typeof freeAuditSubmissionSchema>;
