import {z} from 'zod';
import {
  MARKETPLACE_NETWORK_CHANNELS,
  NETWORK_IMPACT_COUNTERS,
  QUICK_COMMERCE_PLATFORMS,
  QUICK_COMMERCE_WORKFLOW_PILLARS,
  RECONCILIATION_PILLARS,
  RECONCILIATION_PLATFORMS,
  type MarketplaceNetworkChannel,
  type QuickCommercePlatform,
  type ReconciliationPillar,
  type ReconciliationPlatformSupport,
} from './marketplace-catalog';
import {OPERATIONS_SLIDES} from './hero-media';
import {WALKTHROUGH_STAGE_MEDIA} from './media-manifest';
import {
  BRAND_CASE_STUDIES,
  STOREFRONT_HUBS,
  WORKFLOW_COMPARISON_ROWS,
  type BrandCaseStudy,
  type StorefrontHub,
  type WorkflowComparisonRow,
} from './storefront-tools';
import {
  GRADER_MARKETPLACES,
  type GraderPillarId,
} from './readiness-grader';
import {
  BUILTIN_SELLER_PLAYBOOKS,
  PLAYBOOK_TOPICS,
  type SellerPlaybook,
} from './playbooks-data';
import {DOCK_DOORS,DOCK_TIME_SLOTS} from './logistics-shared';

export const CMS_MODULE_KEYS=[
  'navigation_i18n',
  'marketplace_catalog',
  'home_media_walkthrough',
  'tech_stack_leadership',
  'network_cases_workflow',
  'readiness_grader',
  'seller_playbooks',
  'dock_defaults',
] as const;

export type CmsModuleKey=(typeof CMS_MODULE_KEYS)[number];

export function isCmsModuleKey(value:string):value is CmsModuleKey {
  return (CMS_MODULE_KEYS as readonly string[]).includes(value);
}

const safeHref=z.string().trim().min(1).max(300).refine(
  v=>v.startsWith('/')||v.startsWith('https://')||v.startsWith('http://')||v.startsWith('mailto:')||v.startsWith('tel:'),
  'Link must start with /, https://, http://, mailto:, or tel:.',
);

const safeMediaSrc=z.string().trim().min(1).max(600).refine(
  v=>v.startsWith('/')||v.startsWith('https://')||v.startsWith('http://'),
  'Image source must be a site path or http(s) URL.',
);

/* ── Module 7: Navigation, Mega-Footer & EN/HI Dictionary Overrides ── */
export const navLinkSchema=z.object({
  key:z.string().trim().max(60).optional(),
  label:z.string().trim().min(1).max(60),
  href:safeHref,
  enabled:z.boolean().optional().default(true),
});

export const servicesDropdownExtraSchema=z.object({
  title:z.string().trim().min(1).max(80),
  description:z.string().trim().min(1).max(200),
  href:safeHref,
});

export const footerColumnSchema=z.object({
  id:z.string().trim().min(1).max(60),
  title:z.string().trim().min(1).max(80),
  links:z.array(z.object({
    label:z.string().trim().min(1).max(80),
    href:safeHref,
  })).min(1).max(12),
});

export const i18nOverrideEntrySchema=z.object({
  en:z.string().trim().max(320).optional(),
  hi:z.string().trim().max(320).optional(),
});

export const navigationI18nSchema=z.object({
  headerNav:z.array(navLinkSchema).min(1).max(12),
  servicesDropdownExtras:z.array(servicesDropdownExtraSchema).max(8),
  footerColumns:z.array(footerColumnSchema).min(1).max(6),
  i18nOverrides:z.record(z.string().trim().min(1).max(80),i18nOverrideEntrySchema),
});

export type NavigationI18nConfig=z.infer<typeof navigationI18nSchema>;

/* ── Module 1: Marketplace, Quick Commerce & Reconciliation Catalogs ── */
export const impactCounterSchema=z.object({
  value:z.number().finite().min(0).max(1000000),
  suffix:z.string().max(12),
  label:z.string().trim().min(1).max(120),
});

export const quickCommercePlatformSchema=z.object({
  id:z.string().trim().min(1).max(60),
  name:z.string().trim().min(1).max(80),
  deliveryPromise:z.string().trim().min(1).max(120),
  onboardingWindow:z.string().trim().min(1).max(120),
  darkStoreModel:z.string().trim().min(1).max(240),
  complianceFocus:z.string().trim().min(1).max(260),
  highlights:z.array(z.string().trim().min(1).max(220)).min(1).max(8),
  calculatorHref:safeHref,
  calculatorLabel:z.string().trim().min(1).max(80),
  warehouseHref:safeHref,
});

export const quickCommerceWorkflowPillarSchema=z.object({
  step:z.string().trim().min(1).max(10),
  title:z.string().trim().min(1).max(120),
  detail:z.string().trim().min(1).max(400),
});

export const marketplaceChannelSchema=z.object({
  id:z.string().trim().min(1).max(60),
  name:z.string().trim().min(1).max(80),
  segment:z.enum(['indian','quick-commerce','global']),
  region:z.string().trim().min(1).max(80),
  specialty:z.string().trim().min(1).max(140),
  serviceFocus:z.string().trim().min(1).max(240),
  calculatorHref:safeHref.optional(),
  actionHref:safeHref,
  actionLabel:z.string().trim().min(1).max(80),
});

export const reconciliationPillarSchema=z.object({
  id:z.string().trim().min(1).max(60),
  code:z.string().trim().min(1).max(10),
  title:z.string().trim().min(1).max(140),
  typicalLeakage:z.string().trim().min(1).max(120),
  summary:z.string().trim().min(1).max(420),
  checks:z.array(z.string().trim().min(1).max(240)).min(1).max(8),
  fulfillmentLink:z.string().trim().min(1).max(240),
});

export const reconciliationPlatformSchema=z.object({
  id:z.string().trim().min(1).max(60),
  name:z.string().trim().min(1).max(80),
  settlementCycle:z.string().trim().min(1).max(120),
  commonDiscrepancies:z.string().trim().min(1).max(300),
  calculatorHref:safeHref.optional(),
});

export const marketplaceCatalogSchema=z.object({
  impactCounters:z.array(impactCounterSchema).min(1).max(8),
  quickCommercePlatforms:z.array(quickCommercePlatformSchema).min(1).max(16),
  quickCommerceWorkflowPillars:z.array(quickCommerceWorkflowPillarSchema).min(1).max(8),
  networkChannels:z.array(marketplaceChannelSchema).min(1).max(40),
  reconciliationPillars:z.array(reconciliationPillarSchema).min(1).max(12),
  reconciliationPlatforms:z.array(reconciliationPlatformSchema).min(1).max(16),
});

export type MarketplaceCatalogConfig=z.infer<typeof marketplaceCatalogSchema>;

/* ── Module 2: Homepage Operations Slideshow & Fulfillment Walkthrough ── */
export const operationsSlideItemSchema=z.object({
  id:z.string().trim().min(1).max(60),
  src:safeMediaSrc,
  alt:z.string().trim().min(1).max(240),
  eyebrow:z.string().trim().max(80).optional(),
  title:z.string().trim().max(140).optional(),
  subtitle:z.string().trim().max(320).optional(),
  ctaLabel:z.string().trim().max(80).optional(),
  ctaHref:safeHref.optional(),
  mediaKey:z.string().trim().max(80).optional(),
  objectPosition:z.string().trim().max(40).optional(),
});

export const walkthroughStepItemSchema=z.object({
  id:z.string().trim().min(1).max(60),
  num:z.string().trim().min(1).max(10),
  title:z.string().trim().min(1).max(120),
  headline:z.string().trim().min(1).max(180),
  description:z.string().trim().min(1).max(420),
  image:safeMediaSrc,
  alt:z.string().trim().min(1).max(240),
  mediaKey:z.string().trim().max(80).optional(),
  icon:z.enum(['intake','qc','bay','sync','dispatch']),
  metrics:z.array(z.object({
    label:z.string().trim().min(1).max(60),
    value:z.string().trim().min(1).max(60),
  })).min(1).max(4),
});

export const homeMediaWalkthroughSchema=z.object({
  operationsSlides:z.array(operationsSlideItemSchema).min(1).max(16),
  walkthroughSteps:z.array(walkthroughStepItemSchema).min(1).max(8),
});

export type OperationsSlideCmsItem=z.infer<typeof operationsSlideItemSchema>;
export type WalkthroughStepCmsItem=z.infer<typeof walkthroughStepItemSchema>;
export type HomeMediaWalkthroughConfig=z.infer<typeof homeMediaWalkthroughSchema>;

/* ── Module 3: Operations & Tech Stack 4-Tab Showcase + Leadership Bar ── */
export const techStackTabItemSchema=z.object({
  id:z.enum(['marketplaces','quick-commerce','warehouse-3pl','storefront-d2c']),
  label:z.string().trim().min(1).max(60),
  iconKey:z.enum(['ShoppingBag','Zap','Warehouse','Store']),
  headline:z.string().trim().min(1).max(180),
  summary:z.string().trim().min(1).max(420),
  capabilities:z.array(z.object({
    name:z.string().trim().min(1).max(120),
    detail:z.string().trim().min(1).max(320),
    badge:z.string().trim().min(1).max(40),
  })).min(1).max(8),
  ctaHref:safeHref,
  ctaLabel:z.string().trim().min(1).max(80),
});

export const leadershipBarSchema=z.object({
  kicker:z.string().trim().min(1).max(140),
  heading:z.string().trim().min(1).max(200),
  body:z.string().trim().min(1).max(520),
  highlights:z.array(z.object({
    title:z.string().trim().min(1).max(100),
    detail:z.string().trim().min(1).max(180),
  })).min(1).max(4),
  ctaLabel:z.string().trim().min(1).max(80),
  ctaHref:safeHref,
});

export const techStackLeadershipSchema=z.object({
  techStackTabs:z.array(techStackTabItemSchema).min(1).max(6),
  leadership:leadershipBarSchema,
});

export type TechStackTabCmsItem=z.infer<typeof techStackTabItemSchema>;
export type LeadershipBarCmsItem=z.infer<typeof leadershipBarSchema>;
export type TechStackLeadershipConfig=z.infer<typeof techStackLeadershipSchema>;

/* ── Module 4: Hub Network Pin-Code Lookup, Case Studies & Workflow Comparison ── */
export const storefrontHubSchema=z.object({
  id:z.string().trim().min(1).max(60),
  key:z.string().trim().max(80).optional(),
  name:z.string().trim().min(1).max(120),
  city:z.string().trim().min(1).max(80),
  state:z.string().trim().min(1).max(80),
  x:z.number().finite().min(0).max(500),
  y:z.number().finite().min(0).max(500),
  prefixes:z.array(z.string().trim().regex(/^\d{2}$/,'Prefix must be 2 digits')).min(1).max(40),
  cutoffTime:z.string().trim().min(1).max(60),
  marketplaces:z.array(z.string().trim().min(1).max(60)).min(1).max(10),
  defaultOpenBays:z.number().int().min(0).max(5000),
  mapped:z.boolean(),
  bookingHref:safeHref,
  detailsHref:safeHref,
});

export const brandCaseStudySchema=z.object({
  id:z.string().trim().min(1).max(60),
  platform:z.enum(['Amazon','Flipkart','Meesho','Myntra & D2C','Warehousing']),
  brandSector:z.string().trim().min(1).max(120),
  title:z.string().trim().min(1).max(180),
  summary:z.string().trim().min(1).max(400),
  imageSrc:safeMediaSrc,
  imageAlt:z.string().trim().min(1).max(240),
  mediaKey:z.string().trim().max(80).optional(),
  stats:z.array(z.object({
    value:z.string().trim().min(1).max(40),
    label:z.string().trim().min(1).max(80),
  })).min(1).max(4),
  href:safeHref,
});

export const workflowComparisonRowSchema=z.object({
  dimension:z.string().trim().min(1).max(80),
  selfLabel:z.string().trim().min(1).max(140),
  selfMetric:z.string().trim().min(1).max(80),
  selfDetail:z.string().trim().min(1).max(320),
  zyntekLabel:z.string().trim().min(1).max(140),
  zyntekMetric:z.string().trim().min(1).max(80),
  zyntekDetail:z.string().trim().min(1).max(320),
});

export const networkCasesWorkflowSchema=z.object({
  hubs:z.array(storefrontHubSchema).min(1).max(20),
  caseStudies:z.array(brandCaseStudySchema).min(1).max(16),
  workflowComparisonRows:z.array(workflowComparisonRowSchema).min(1).max(12),
});

export type NetworkCasesWorkflowConfig=z.infer<typeof networkCasesWorkflowSchema>;

/* ── Module 5: Marketplace Readiness Grader Config ── */
export const graderPillarConfigSchema=z.object({
  id:z.enum(['listingQuality','dispatchSla','rtoControl','adsRoas','warehouseSplit']),
  label:z.string().trim().min(1).max(120),
  question:z.string().trim().min(1).max(320),
  lowHint:z.string().trim().min(1).max(120),
  highHint:z.string().trim().min(1).max(120),
  weight:z.number().finite().min(1).max(100),
  actionTitle:z.string().trim().min(1).max(160),
  actionDetailTemplate:z.string().trim().min(1).max(420),
  serviceHref:safeHref,
});

export const readinessGraderSchema=z.object({
  marketplaces:z.array(z.string().trim().min(1).max(40)).min(1).max(12),
  pillars:z.array(graderPillarConfigSchema).length(5),
  tierThresholds:z.object({
    leaderMin:z.number().int().min(40).max(99),
    scalingMin:z.number().int().min(10).max(90),
  }).refine(t=>t.leaderMin>t.scalingMin,'Leader threshold must exceed Scaling threshold.'),
  tierSummaries:z.object({
    leader:z.string().trim().min(1).max(320),
    scaling:z.string().trim().min(1).max(320),
    foundation:z.string().trim().min(1).max(320),
  }),
  levelLabels:z.array(z.string().trim().min(1).max(40)).length(5),
});

export type ReadinessGraderConfig=z.infer<typeof readinessGraderSchema>;

/* ── Module 6: Built-In Seller Playbooks & Print Checklists ── */
const playbookTopicValues=PLAYBOOK_TOPICS.filter((t):t is Exclude<(typeof PLAYBOOK_TOPICS)[number],'All'>=>t!=='All') as [
  'Amazon',
  'Flipkart',
  'Warehousing',
  'GST & Compliance',
  'Festive Prep',
];

export const sellerPlaybookSchema=z.object({
  slug:z.string().trim().min(2).max(120).regex(/^[a-z0-9-]+$/,'Slug must be lowercase letters, numbers, and hyphens.'),
  title:z.string().trim().min(2).max(200),
  description:z.string().trim().min(2).max(420),
  topic:z.enum(playbookTopicValues),
  updatedDate:z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/,'Date must be YYYY-MM-DD.'),
  author:z.string().trim().min(1).max(120),
  imageSrc:safeMediaSrc,
  imageAlt:z.string().trim().min(1).max(240),
  mediaKey:z.string().trim().max(80).optional(),
  sections:z.array(z.object({
    id:z.string().trim().min(1).max(80),
    heading:z.string().trim().min(1).max(160),
    body:z.string().trim().min(1).max(1400),
    bullets:z.array(z.string().trim().min(1).max(280)).max(12).optional(),
  })).min(1).max(12),
  checklistTitle:z.string().trim().min(2).max(180),
  checklist:z.array(z.object({
    id:z.string().trim().min(1).max(60),
    label:z.string().trim().min(1).max(240),
    detail:z.string().trim().max(400),
  })).min(1).max(30),
});

export const sellerPlaybooksSchema=z.object({
  playbooks:z.array(sellerPlaybookSchema).min(1).max(24),
});

export type SellerPlaybooksConfig=z.infer<typeof sellerPlaybooksSchema>;

/* ── Module 8: Default Dock Doors & Time Slots ── */
export const dockDefaultsSchema=z.object({
  doors:z.array(z.string().trim().min(1).max(60)).min(1).max(24),
  timeSlots:z.array(z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/,'Use HH:MM 24-hour format (e.g. 08:00)')).min(1).max(48),
  slotDurationMinutes:z.number().int().min(15).max(120).default(30),
});

export type DockDefaultsConfig=z.infer<typeof dockDefaultsSchema>;

/* ── Unified Map & Types ── */
export type CmsModuleMap={
  navigation_i18n:NavigationI18nConfig;
  marketplace_catalog:MarketplaceCatalogConfig;
  home_media_walkthrough:HomeMediaWalkthroughConfig;
  tech_stack_leadership:TechStackLeadershipConfig;
  network_cases_workflow:NetworkCasesWorkflowConfig;
  readiness_grader:ReadinessGraderConfig;
  seller_playbooks:SellerPlaybooksConfig;
  dock_defaults:DockDefaultsConfig;
};

export const CMS_MODULE_SCHEMAS:{[K in CmsModuleKey]:z.ZodType<CmsModuleMap[K]>}={
  navigation_i18n:navigationI18nSchema,
  marketplace_catalog:marketplaceCatalogSchema,
  home_media_walkthrough:homeMediaWalkthroughSchema,
  tech_stack_leadership:techStackLeadershipSchema,
  network_cases_workflow:networkCasesWorkflowSchema,
  readiness_grader:readinessGraderSchema,
  seller_playbooks:sellerPlaybooksSchema,
  dock_defaults:dockDefaultsSchema,
};

/* ── Exact Typed Defaults (Preserving 100% of Existing Storefront Copy & Media) ── */
export const DEFAULT_NAVIGATION_I18N:NavigationI18nConfig={
  headerNav:[
    {key:'nav.home',label:'Home',href:'/',enabled:true},
    {key:'nav.warehouseBooking',label:'Warehouse Booking',href:'/warehouse-booking',enabled:true},
    {key:'nav.products',label:'Products',href:'/products',enabled:true},
    {key:'nav.calculators',label:'Calculators',href:'/calculators',enabled:true},
    {key:'nav.about',label:'About',href:'/about',enabled:true},
    {key:'nav.contact',label:'Contact',href:'/contact',enabled:true},
  ],
  servicesDropdownExtras:[
    {title:'Quick Commerce Hub',description:'Blinkit, Zepto, Instamart & 10-minute dark-store fulfillment.',href:'/quick-commerce'},
    {title:'Account Reconciliation',description:'Payment, return, weight-overcharge, claim & GST recovery.',href:'/reconciliation'},
  ],
  footerColumns:[
    {
      id:'marketplace-management',
      title:'Marketplace Management',
      links:[
        {label:'Marketplace Operations',href:'/marketplace-management'},
        {label:'Ecommerce Growth Services',href:'/growth-services'},
        {label:'Amazon Account Management',href:'/services/amazon-account-management'},
        {label:'Flipkart Account Management',href:'/services/flipkart-account-management'},
        {label:'All Seller Services',href:'/services'},
      ],
    },
    {
      id:'quick-commerce',
      title:'Quick Commerce',
      links:[
        {label:'Quick Commerce Hub',href:'/quick-commerce'},
        {label:'Blinkit Profit Calculator',href:'/calculators/blinkit'},
        {label:'Zepto Profit Calculator',href:'/calculators/zepto'},
        {label:'Instamart Profit Calculator',href:'/calculators/swiggy-instamart'},
        {label:'Fulfillment & Dark-Store Prep',href:'/fulfillment'},
      ],
    },
    {
      id:'warehouse-fulfillment',
      title:'Warehouse & Fulfillment',
      links:[
        {label:'Book Warehouse Slots',href:'/warehouse-booking'},
        {label:'Warehouse Directory',href:'/warehouses'},
        {label:'Packaging & Supplies (50+)',href:'/products'},
        {label:'How It Works',href:'/how-it-works'},
        {label:'Track Order / Booking',href:'/track'},
      ],
    },
    {
      id:'reconciliation-calculators',
      title:'Reconciliation & Calculators',
      links:[
        {label:'Account Reconciliation',href:'/reconciliation'},
        {label:'All 11 Seller Calculators',href:'/calculators'},
        {label:'Amazon India Calculator',href:'/calculators/amazon-india'},
        {label:'Flipkart Fee Calculator',href:'/calculators/flipkart'},
        {label:'Meesho Profit Calculator',href:'/calculators/meesho'},
        {label:'Amazon UAE & Noon (AED)',href:'/calculators/amazon-uae'},
      ],
    },
    {
      id:'resources-policies',
      title:'Resources & Policies',
      links:[
        {label:'Seller Playbooks',href:'/blog'},
        {label:'FAQs',href:'/faq'},
        {label:'About ZYNTEK',href:'/about'},
        {label:'Contact Team',href:'/contact'},
        {label:'Privacy Policy',href:'/privacy-policy'},
        {label:'Terms & Conditions',href:'/terms'},
      ],
    },
  ],
  i18nOverrides:{},
};

export const DEFAULT_MARKETPLACE_CATALOG:MarketplaceCatalogConfig={
  impactCounters:NETWORK_IMPACT_COUNTERS.map(c=>({...c})),
  quickCommercePlatforms:QUICK_COMMERCE_PLATFORMS.map((p:QuickCommercePlatform)=>({...p,highlights:[...p.highlights]})),
  quickCommerceWorkflowPillars:QUICK_COMMERCE_WORKFLOW_PILLARS.map(p=>({...p})),
  networkChannels:MARKETPLACE_NETWORK_CHANNELS.map((c:MarketplaceNetworkChannel)=>({...c})),
  reconciliationPillars:RECONCILIATION_PILLARS.map((p:ReconciliationPillar)=>({...p,checks:[...p.checks]})),
  reconciliationPlatforms:RECONCILIATION_PLATFORMS.map((p:ReconciliationPlatformSupport)=>({...p})),
};

export const DEFAULT_HOME_MEDIA_WALKTHROUGH:HomeMediaWalkthroughConfig={
  operationsSlides:OPERATIONS_SLIDES.map(slide=>({
    id:slide.id,
    src:slide.src,
    alt:slide.alt,
    ...(slide.eyebrow?{eyebrow:slide.eyebrow}:{}),
    ...(slide.title?{title:slide.title}:{}),
    ...(slide.subtitle?{subtitle:slide.subtitle}:{}),
    ...(slide.cta?.label?{ctaLabel:slide.cta.label}:{}),
    ...(slide.cta?.href?{ctaHref:slide.cta.href}:{}),
    ...(slide.objectPosition?{objectPosition:slide.objectPosition}:{}),
  })),
  walkthroughSteps:[
    {
      id:'intake',
      num:'01',
      title:'Inbound & Intake',
      headline:'Verified loading dock check-in.',
      description:'Every inbound ASN arrives at its scheduled Dock 1–4 window with a signed QR gate pass for rapid gate authorization and carton count verification.',
      image:WALKTHROUGH_STAGE_MEDIA.intake.src,
      alt:WALKTHROUGH_STAGE_MEDIA.intake.alt,
      metrics:[{label:'Dock turnaround',value:'< 18 min'},{label:'ASN verify',value:'100% QR'}],
      icon:'intake',
    },
    {
      id:'qc',
      num:'02',
      title:'Quality Check & Barcoding',
      headline:'Batch, expiry & SKU-level grading.',
      description:'Items are unboxed, inspected for transit damage, assigned batch codes and expiry tags, and labeled with GST-ready warehouse barcodes.',
      image:WALKTHROUGH_STAGE_MEDIA.qc.src,
      alt:WALKTHROUGH_STAGE_MEDIA.qc.alt,
      metrics:[{label:'Scan accuracy',value:'99.94%'},{label:'Grading SLA',value:'< 4 hrs'}],
      icon:'qc',
    },
    {
      id:'bay',
      num:'03',
      title:'Smart Bay Storage',
      headline:'Exact Zone, Aisle, Rack & Bay putaway.',
      description:'Stock is slotted into your reserved 3D-mapped bays and atomically added to live bay inventory with automated low-stock and capacity monitoring.',
      image:WALKTHROUGH_STAGE_MEDIA.bay.src,
      alt:WALKTHROUGH_STAGE_MEDIA.bay.alt,
      metrics:[{label:'Bay telemetry',value:'Real-time'},{label:'Hold lock',value:'10:00 min'}],
      icon:'bay',
    },
    {
      id:'sync',
      num:'04',
      title:'Pick, Pack & Marketplace Sync',
      headline:'Synced across Amazon, Flipkart & D2C.',
      description:'As marketplace orders clear via webhook or CSV sync, stock deducts automatically from your bay pool and moves straight to FBA/FBF/B2C pack stations.',
      image:WALKTHROUGH_STAGE_MEDIA.sync.src,
      alt:WALKTHROUGH_STAGE_MEDIA.sync.alt,
      metrics:[{label:'Channels',value:'5+ live'},{label:'Inventory lag',value:'< 2 sec'}],
      icon:'sync',
    },
    {
      id:'dispatch',
      num:'05',
      title:'Same-Day Dispatch',
      headline:'Manifested carrier handoff & e-invoices.',
      description:'Sealed parcels route to outbound loading bays with automated courier manifests, SAC 996729 GST tax invoices, and full chain-of-custody logs.',
      image:WALKTHROUGH_STAGE_MEDIA.dispatch.src,
      alt:WALKTHROUGH_STAGE_MEDIA.dispatch.alt,
      metrics:[{label:'Same-day cutoff',value:'16:00 IST'},{label:'On-time dispatch',value:'99.2%'}],
      icon:'dispatch',
    },
  ],
};

export const DEFAULT_TECH_STACK_LEADERSHIP:TechStackLeadershipConfig={
  techStackTabs:[
    {
      id:'marketplaces',
      label:'Marketplaces',
      iconKey:'ShoppingBag',
      headline:'Unified Marketplace Operations & Account Health Stack',
      summary:'Centralized catalog management, buy-box protection, ad optimization, and weekly payout reconciliation across India’s top 10 marketplaces.',
      capabilities:[
        {name:'Catalog & Listing SEO Engine',detail:'Structured attribute feeds, A+ content modules, and keyword indexing across Amazon, Flipkart, Myntra & Ajio.',badge:'Listing Ops'},
        {name:'Settlement & Claim Reconciliation',detail:'Automated order-to-UTR matching, weight-overcharge disputes, and SAFE-T/SPF reimbursement filing.',badge:'Finance'},
        {name:'Account Health Guardrails',detail:'Proactive ODR, late-dispatch, and compliance tracking so high-volume accounts never face surprise holds.',badge:'SLA'},
        {name:'Multi-Platform Margin Modeling',detail:'Real-time fee, GST/VAT, and ROI calculators across 42 product categories before launching promos.',badge:'Pricing'},
      ],
      ctaHref:'/marketplace-management',
      ctaLabel:'Explore Marketplace Management',
    },
    {
      id:'quick-commerce',
      label:'Quick Commerce',
      iconKey:'Zap',
      headline:'10-Minute Dark-Store Readiness & Replenishment Stack',
      summary:'Purpose-built SOPs for Blinkit, Zepto, Swiggy Instamart, Flipkart Minutes, and Amazon Now—from EAN barcoding to weekly PO batching.',
      capabilities:[
        {name:'Dark-Store Compliance Prep',detail:'EAN/UPC stickering, FSSAI/MRP verification, and 70%+ shelf-life validation before inbound dispatch.',badge:'Compliance'},
        {name:'Mother-Hub Buffer Staging',detail:'Hold bulk cartons at lower ZYNTEK monthly bay rates and feed dark stores in rapid right-sized POs.',badge:'Cost Control'},
        {name:'GRN Shortage & Aging Audit',detail:'Match every feeder-hub GRN receipt against ZYNTEK dock manifests and dispute short receipts promptly.',badge:'Accuracy'},
        {name:'Quick-Commerce Margin Calculators',detail:'Model inwarding, storage, pick-pack fulfillment, and 18% GST before agreeing to PO margins.',badge:'Unit Economics'},
      ],
      ctaHref:'/quick-commerce',
      ctaLabel:'Open Quick Commerce Hub',
    },
    {
      id:'warehouse-3pl',
      label:'Warehouse & 3PL',
      iconKey:'Warehouse',
      headline:'Live Slot-Mapped 3PL Warehousing & Dispatch Infrastructure',
      summary:'Visual bay selection, digital QR gate passes, barcode-verified receiving, and dock appointment scheduling built into one portal.',
      capabilities:[
        {name:'Interactive 2D/3D Floor Maps',detail:'Pick exact racks, bins, or pallet bays with real-time availability and 10-minute checkout hold protection.',badge:'Booking'},
        {name:'Inbound ASN & Dock Scheduling',detail:'Pre-declare shipments, book receiving dock slots, and inspect live batch/FEFO stock from your Seller Hub.',badge:'Inbound'},
        {name:'QR Gate Pass & Discrepancy Logs',detail:'Mobile staff check-in captures actual received vs. damaged counts with instant digital goods receipts.',badge:'Receiving'},
        {name:'GST Invoices & Automated Restock',detail:'Downloadable CGST/SGST/IGST receipts plus SKU velocity restock alerts across linked channels.',badge:'Billing'},
      ],
      ctaHref:'/warehouse-booking',
      ctaLabel:'Inspect Live Warehouse Map',
    },
    {
      id:'storefront-d2c',
      label:'Storefront & D2C',
      iconKey:'Store',
      headline:'D2C Packaging, Courier Reconciliation & Omnichannel Sync',
      summary:'Pair your Shopify or custom D2C storefront with ZYNTEK’s commercial packaging supplies, same-day pick-pack, and COD remittance audits.',
      capabilities:[
        {name:'50+ Commercial Packaging SKUs',detail:'Corrugated 5-ply cartons, tamper-proof polybags, thermal labels, barcode scanners & pallet wrap ready to ship.',badge:'Supplies'},
        {name:'Multi-Channel Inventory Sync',detail:'Prevent overselling across Shopify, Amazon, Flipkart, and Meesho with unified bay-level stock counts.',badge:'Inventory'},
        {name:'COD & RTO Remittance Tracking',detail:'Reconcile courier COD payouts and return-to-origin parcels against physical dock scan-ins.',badge:'D2C Finance'},
        {name:'Branded Unboxing & Kitting',detail:'Custom inserts, bundle assembly, and protective bubble/foam packing for fragile and high-AOV orders.',badge:'Fulfillment'},
      ],
      ctaHref:'/products',
      ctaLabel:'Browse Commercial Supplies',
    },
  ],
  leadership:{
    kicker:'Leadership & Operations Desk · Ranchi & Pan-India Hubs',
    heading:'Built by E-Commerce Operators, Warehouse Leads & Reconciliation Specialists',
    body:'Every brand account is supervised by a dedicated operations lead who bridges your marketplace seller central dashboard with our physical warehouse floor—ensuring daily dispatch discipline, zero surprise storage charges, and responsive multi-language support.',
    highlights:[
      {title:'Direct Floor Accountability',detail:'Ranchi HQ & Regional Partner Hubs'},
      {title:'GST & Compliance Ready',detail:'100% Digital Receipts, QR Gate Passes & Audit Logs'},
    ],
    ctaLabel:'Meet ZYNTEK Operations',
    ctaHref:'/about',
  },
};

export const DEFAULT_NETWORK_CASES_WORKFLOW:NetworkCasesWorkflowConfig={
  hubs:STOREFRONT_HUBS.map((h:StorefrontHub)=>({...h,prefixes:[...h.prefixes],marketplaces:[...h.marketplaces]})),
  caseStudies:BRAND_CASE_STUDIES.map((c:BrandCaseStudy)=>({...c,stats:c.stats.map(s=>({...s}))})),
  workflowComparisonRows:WORKFLOW_COMPARISON_ROWS.map((r:WorkflowComparisonRow)=>({...r})),
};

export const DEFAULT_READINESS_GRADER:ReadinessGraderConfig={
  marketplaces:[...GRADER_MARKETPLACES],
  pillars:[
    {
      id:'listingQuality',
      label:'Listing Quality & A+ Content',
      question:'Do active SKUs carry A+ graphics, rich bullet copy, and verified backend search terms?',
      lowHint:'Basic title + 1–2 photos',
      highHint:'Full A+ visuals & keyword-indexed bullets',
      weight:20,
      actionTitle:'Upgrade A+ Catalogue & Search Indexing',
      actionDetailTemplate:'Standardize attribute trees, crisp white-background photography, and A+ visual modules across {{marketplaces}} to raise organic conversion.',
      serviceHref:'/services/product-listing-and-catalog-management',
    },
    {
      id:'dispatchSla',
      label:'Dispatch SLA & Order Defect Rate',
      question:'What share of daily orders clear same-day or <24 hr carrier handoff without late-dispatch penalties?',
      lowHint:'Frequent cutoff misses',
      highHint:'>99% same-day scan & <1% defect rate',
      weight:20,
      actionTitle:'Lock Same-Day Cutoff & Pick-Pack SLA',
      actionDetailTemplate:'Route orders to barcode-verified ZYNTEK pick-and-pack desks with automated courier manifest cutoffs to keep Order Defect Rate under marketplace thresholds.',
      serviceHref:'/services/complete-order-fulfillment',
    },
    {
      id:'rtoControl',
      label:'Return-to-Origin (RTO) & QC Control',
      question:'Do you run structured NDR verification, tamper-proof packaging, and grading QC on returned units?',
      lowHint:'High RTO & untracked returns',
      highHint:'Video QC + fast restock grading',
      weight:20,
      actionTitle:'Deploy Return Grading QC & Protective Packaging',
      actionDetailTemplate:'Introduce inbound return grading within 24 hours, POD polybags, and NDR pin-code filtering so salvageable stock returns to sellable inventory immediately.',
      serviceHref:'/services/return-management',
    },
    {
      id:'adsRoas',
      label:'Marketplace Ads & ROAS Efficiency',
      question:'Are Sponsored Products campaigns segmented by SKU contribution margin and wasted-spend negatives?',
      lowHint:'Blended auto-campaigns only',
      highHint:'Margin-capped ACOS & weekly negative harvesting',
      weight:20,
      actionTitle:'Restructure High-Intent PPC & ACOS Caps',
      actionDetailTemplate:'Segment branded vs competitor keyword bids across {{marketplaces}} ad consoles and pause low-margin SKUs weekly.',
      serviceHref:'/services/ppc-advertising-management',
    },
    {
      id:'warehouseSplit',
      label:'Multi-City Warehouse Split',
      question:'Is inventory pre-positioned close to top buyer demand zones rather than dispatched from a single godown?',
      lowHint:'Single-hub long-haul shipping',
      highHint:'Distributed regional pallet allocation',
      weight:20,
      actionTitle:'Allocate Regional Bays Closer to Demand',
      actionDetailTemplate:'Split high-velocity SKUs across ZYNTEK 3D-mapped bays near top pin-code clusters to cut national line-haul zones and reduce transit damage.',
      serviceHref:'/warehouse-booking',
    },
  ],
  tierThresholds:{leaderMin:80,scalingMin:52},
  tierSummaries:{
    leader:'Your seller operations are well structured for multi-hub scale and high-volume festive events.',
    scaling:'Strong commercial traction with clear operational wins available in SLA reliability, return QC, and regional stock.',
    foundation:'Critical foundational gaps in listing conversion, SLA handling, and stock placement are costing buy-box share.',
  },
  levelLabels:['Manual / Ad-Hoc','Early Process','Consistent','Structured','Best-in-Class'],
};

export const DEFAULT_SELLER_PLAYBOOKS:SellerPlaybooksConfig={
  playbooks:BUILTIN_SELLER_PLAYBOOKS.map((p:SellerPlaybook)=>({
    ...p,
    sections:p.sections.map(s=>({
      id:s.id,
      heading:s.heading,
      body:s.body,
      ...(s.bullets?{bullets:[...s.bullets]}:{}),
    })),
    checklist:p.checklist.map(c=>({...c})),
  })),
};

export const DEFAULT_DOCK_DEFAULTS:DockDefaultsConfig={
  doors:[...DOCK_DOORS],
  timeSlots:[...DOCK_TIME_SLOTS],
  slotDurationMinutes:30,
};

export const DEFAULT_CMS_MODULES:CmsModuleMap={
  navigation_i18n:DEFAULT_NAVIGATION_I18N,
  marketplace_catalog:DEFAULT_MARKETPLACE_CATALOG,
  home_media_walkthrough:DEFAULT_HOME_MEDIA_WALKTHROUGH,
  tech_stack_leadership:DEFAULT_TECH_STACK_LEADERSHIP,
  network_cases_workflow:DEFAULT_NETWORK_CASES_WORKFLOW,
  readiness_grader:DEFAULT_READINESS_GRADER,
  seller_playbooks:DEFAULT_SELLER_PLAYBOOKS,
  dock_defaults:DEFAULT_DOCK_DEFAULTS,
};

export type CmsModuleMetaItem={
  key:CmsModuleKey;
  label:string;
  shortLabel:string;
  description:string;
  liveHref:string;
  liveLabel:string;
  hasImages:boolean;
  permission:'settings'|'warehouse';
};

export const CMS_MODULE_META:readonly CmsModuleMetaItem[]=[
  {
    key:'navigation_i18n',
    label:'Navigation, Mega-Footer & EN/HI Labels',
    shortLabel:'Nav & EN/HI',
    description:'Control top navbar links, Services dropdown highlights, 5 mega-footer columns, and English/Hindi UI label overrides.',
    liveHref:'/',
    liveLabel:'View Storefront Header & Footer',
    hasImages:false,
    permission:'settings',
  },
  {
    key:'marketplace_catalog',
    label:'Quick Commerce, Network & Reconciliation',
    shortLabel:'Marketplaces',
    description:'Edit 6 Quick Commerce platforms, 22 Marketplace Network channels, impact counters, and Account Reconciliation pillars.',
    liveHref:'/quick-commerce',
    liveLabel:'View Quick Commerce Hub',
    hasImages:false,
    permission:'settings',
  },
  {
    key:'home_media_walkthrough',
    label:'Operations Slideshow & Walkthrough',
    shortLabel:'Slides & Stages',
    description:'Manage the 8 "Inside ZYNTEK" slideshow frames and 5 sticky Fulfillment Walkthrough stages with Media Library pickers.',
    liveHref:'/',
    liveLabel:'View Homepage Showcase',
    hasImages:true,
    permission:'settings',
  },
  {
    key:'tech_stack_leadership',
    label:'Operations Tech Stack & Leadership',
    shortLabel:'Tech & Leadership',
    description:'Edit the 4 Operations & Tech Stack showcase tabs and the Leadership & Operations credibility bar on the homepage.',
    liveHref:'/',
    liveLabel:'View Homepage Tech Stack',
    hasImages:false,
    permission:'settings',
  },
  {
    key:'network_cases_workflow',
    label:'Hub Network, Case Studies & Comparison',
    shortLabel:'Hubs & Cases',
    description:'Configure pin-code reach hubs, cutoff times, 6 Brand Impact case studies, and Self-Managed vs. ZYNTEK comparison rows.',
    liveHref:'/how-it-works',
    liveLabel:'View How It Works',
    hasImages:true,
    permission:'settings',
  },
  {
    key:'readiness_grader',
    label:'Marketplace Readiness Grader',
    shortLabel:'Readiness Grader',
    description:'Customize grader marketplaces, 5 scoring pillar questions, weights, tier thresholds, summaries, and action templates.',
    liveHref:'/marketplace-management',
    liveLabel:'View Readiness Grader',
    hasImages:false,
    permission:'settings',
  },
  {
    key:'seller_playbooks',
    label:'Built-In Seller Playbooks & Checklists',
    shortLabel:'Playbooks',
    description:'Edit built-in seller operational playbooks, sections, and printable PDF checklists synced to /blog and checklist PDFs.',
    liveHref:'/blog',
    liveLabel:'View Seller Playbooks',
    hasImages:true,
    permission:'settings',
  },
  {
    key:'dock_defaults',
    label:'Default Dock Doors & Time Slots',
    shortLabel:'Dock Defaults',
    description:'Manage global default dock doors and 24-hour appointment windows (per-warehouse DB dock lists always take precedence).',
    liveHref:'/seller',
    liveLabel:'View Seller Hub Docks',
    hasImages:false,
    permission:'warehouse',
  },
] as const;

export function cloneCmsModule<T>(value:T):T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Safely merges a raw/partial persisted DB payload with DEFAULT_CMS_MODULES[key],
 * returning a strictly Zod-validated object and never throwing on partial/legacy payloads.
 */
export function mergeCmsModule<K extends CmsModuleKey>(key:K,raw:unknown):CmsModuleMap[K] {
  const fallback=cloneCmsModule(DEFAULT_CMS_MODULES[key]);
  if(!raw||typeof raw!=='object'||Array.isArray(raw)) return fallback;
  const obj=raw as Record<string,unknown>;

  let candidate:unknown;
  if(key==='navigation_i18n') {
    const def=fallback as NavigationI18nConfig;
    candidate={
      headerNav:Array.isArray(obj.headerNav)&&obj.headerNav.length?obj.headerNav:def.headerNav,
      servicesDropdownExtras:Array.isArray(obj.servicesDropdownExtras)?obj.servicesDropdownExtras:def.servicesDropdownExtras,
      footerColumns:Array.isArray(obj.footerColumns)&&obj.footerColumns.length?obj.footerColumns:def.footerColumns,
      i18nOverrides:obj.i18nOverrides&&typeof obj.i18nOverrides==='object'&&!Array.isArray(obj.i18nOverrides)?obj.i18nOverrides:def.i18nOverrides,
    };
  } else if(key==='marketplace_catalog') {
    const def=fallback as MarketplaceCatalogConfig;
    candidate={
      impactCounters:Array.isArray(obj.impactCounters)&&obj.impactCounters.length?obj.impactCounters:def.impactCounters,
      quickCommercePlatforms:Array.isArray(obj.quickCommercePlatforms)&&obj.quickCommercePlatforms.length?obj.quickCommercePlatforms:def.quickCommercePlatforms,
      quickCommerceWorkflowPillars:Array.isArray(obj.quickCommerceWorkflowPillars)&&obj.quickCommerceWorkflowPillars.length?obj.quickCommerceWorkflowPillars:def.quickCommerceWorkflowPillars,
      networkChannels:Array.isArray(obj.networkChannels)&&obj.networkChannels.length?obj.networkChannels:def.networkChannels,
      reconciliationPillars:Array.isArray(obj.reconciliationPillars)&&obj.reconciliationPillars.length?obj.reconciliationPillars:def.reconciliationPillars,
      reconciliationPlatforms:Array.isArray(obj.reconciliationPlatforms)&&obj.reconciliationPlatforms.length?obj.reconciliationPlatforms:def.reconciliationPlatforms,
    };
  } else if(key==='home_media_walkthrough') {
    const def=fallback as HomeMediaWalkthroughConfig;
    candidate={
      operationsSlides:Array.isArray(obj.operationsSlides)&&obj.operationsSlides.length?obj.operationsSlides:def.operationsSlides,
      walkthroughSteps:Array.isArray(obj.walkthroughSteps)&&obj.walkthroughSteps.length?obj.walkthroughSteps:def.walkthroughSteps,
    };
  } else if(key==='tech_stack_leadership') {
    const def=fallback as TechStackLeadershipConfig;
    const rawLead=obj.leadership&&typeof obj.leadership==='object'&&!Array.isArray(obj.leadership)?(obj.leadership as Record<string,unknown>):{};
    candidate={
      techStackTabs:Array.isArray(obj.techStackTabs)&&obj.techStackTabs.length?obj.techStackTabs:def.techStackTabs,
      leadership:{
        ...def.leadership,
        ...rawLead,
        highlights:Array.isArray(rawLead.highlights)&&rawLead.highlights.length?rawLead.highlights:def.leadership.highlights,
      },
    };
  } else if(key==='network_cases_workflow') {
    const def=fallback as NetworkCasesWorkflowConfig;
    candidate={
      hubs:Array.isArray(obj.hubs)&&obj.hubs.length?obj.hubs:def.hubs,
      caseStudies:Array.isArray(obj.caseStudies)&&obj.caseStudies.length?obj.caseStudies:def.caseStudies,
      workflowComparisonRows:Array.isArray(obj.workflowComparisonRows)&&obj.workflowComparisonRows.length?obj.workflowComparisonRows:def.workflowComparisonRows,
    };
  } else if(key==='readiness_grader') {
    const def=fallback as ReadinessGraderConfig;
    const rawThresholds=obj.tierThresholds&&typeof obj.tierThresholds==='object'&&!Array.isArray(obj.tierThresholds)?(obj.tierThresholds as Record<string,unknown>):{};
    const rawSummaries=obj.tierSummaries&&typeof obj.tierSummaries==='object'&&!Array.isArray(obj.tierSummaries)?(obj.tierSummaries as Record<string,unknown>):{};
    candidate={
      marketplaces:Array.isArray(obj.marketplaces)&&obj.marketplaces.length?obj.marketplaces:def.marketplaces,
      pillars:Array.isArray(obj.pillars)&&obj.pillars.length===5?obj.pillars:def.pillars,
      tierThresholds:{...def.tierThresholds,...rawThresholds},
      tierSummaries:{...def.tierSummaries,...rawSummaries},
      levelLabels:Array.isArray(obj.levelLabels)&&obj.levelLabels.length===5?obj.levelLabels:def.levelLabels,
    };
  } else if(key==='seller_playbooks') {
    const def=fallback as SellerPlaybooksConfig;
    candidate={
      playbooks:Array.isArray(obj.playbooks)&&obj.playbooks.length?obj.playbooks:def.playbooks,
    };
  } else if(key==='dock_defaults') {
    const def=fallback as DockDefaultsConfig;
    candidate={
      doors:Array.isArray(obj.doors)&&obj.doors.length?obj.doors:def.doors,
      timeSlots:Array.isArray(obj.timeSlots)&&obj.timeSlots.length?obj.timeSlots:def.timeSlots,
      slotDurationMinutes:typeof obj.slotDurationMinutes==='number'?obj.slotDurationMinutes:def.slotDurationMinutes,
    };
  }

  const parsed=CMS_MODULE_SCHEMAS[key].safeParse(candidate);
  return parsed.success?parsed.data:fallback;
}

export function computeEndTime(startTime:string,durationMinutes:number):string {
  const [h,m]=startTime.split(':').map(Number);
  const total=(h||0)*60+(m||0)+durationMinutes;
  const eh=Math.min(23,Math.floor(total/60));
  const em=total>=24*60?59:total%60;
  return `${String(eh).padStart(2,'0')}:${String(em).padStart(2,'0')}`;
}

export function resolveDockMaxEndTime(timeSlots:readonly string[],slotDurationMinutes=30):string {
  const sorted=[...timeSlots].sort();
  const last=sorted[sorted.length-1];
  if(!last)return '20:00';
  return computeEndTime(last,Math.max(30,slotDurationMinutes));
}

export type CmsModuleAdminItem<K extends CmsModuleKey=CmsModuleKey>={
  key:K;
  label:string;
  shortLabel:string;
  description:string;
  liveHref:string;
  liveLabel:string;
  hasImages:boolean;
  permission:'settings'|'warehouse';
  isCustomized:boolean;
  updatedAt:string|null;
  data:CmsModuleMap[K];
  defaults:CmsModuleMap[K];
};

export type GraderPillarIdCompat=GraderPillarId;
