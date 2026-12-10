export const GRADER_MARKETPLACES=[
  'Amazon',
  'Flipkart',
  'Meesho',
  'Myntra',
  'JioMart',
] as const;

export type GraderMarketplace=typeof GRADER_MARKETPLACES[number];

export type GraderPillarId=
  |'listingQuality'
  |'dispatchSla'
  |'rtoControl'
  |'adsRoas'
  |'warehouseSplit';

export type GraderInputs={
  marketplaces:GraderMarketplace[];
  scores:Record<GraderPillarId,1|2|3|4|5>;
};

export type GraderPillarOutput={
  id:GraderPillarId;
  label:string;
  score:number;
  maxScore:20;
  level:1|2|3|4|5;
  actionTitle:string;
  actionDetail:string;
  serviceHref:string;
};

export type GraderTier='Foundation'|'Scaling'|'Marketplace Leader';

export type GraderResult={
  totalScore:number;
  tier:GraderTier;
  tierSummary:string;
  pillars:GraderPillarOutput[];
  topFixes:GraderPillarOutput[];
};

type PillarMeta={
  id:GraderPillarId;
  label:string;
  question:string;
  lowHint:string;
  highHint:string;
  actionTitle:string;
  serviceHref:string;
  detailBuilder:(marketplaces:GraderMarketplace[])=>string;
};

export const GRADER_PILLAR_META:readonly PillarMeta[]=[
  {
    id:'listingQuality',
    label:'Listing Quality & A+ Content',
    question:'Do active SKUs carry A+ graphics, rich bullet copy, and verified backend search terms?',
    lowHint:'Basic title + 1–2 photos',
    highHint:'Full A+ visuals & keyword-indexed bullets',
    actionTitle:'Upgrade A+ Catalogue & Search Indexing',
    serviceHref:'/services/product-listing-and-catalog-management',
    detailBuilder:mps=>`Standardize attribute trees, crisp white-background photography, and A+ visual modules across ${mps.length?mps.join(', '):'active channels'} to raise organic conversion.`,
  },
  {
    id:'dispatchSla',
    label:'Dispatch SLA & Order Defect Rate',
    question:'What share of daily orders clear same-day or <24 hr carrier handoff without late-dispatch penalties?',
    lowHint:'Frequent cutoff misses',
    highHint:'>99% same-day scan & <1% defect rate',
    actionTitle:'Lock Same-Day Cutoff & Pick-Pack SLA',
    serviceHref:'/services/complete-order-fulfillment',
    detailBuilder:()=>'Route orders to barcode-verified ZYNTEK pick-and-pack desks with automated courier manifest cutoffs to keep Order Defect Rate under marketplace thresholds.',
  },
  {
    id:'rtoControl',
    label:'Return-to-Origin (RTO) & QC Control',
    question:'Do you run structured NDR verification, tamper-proof packaging, and grading QC on returned units?',
    lowHint:'High RTO & untracked returns',
    highHint:'Video QC + fast restock grading',
    actionTitle:'Deploy Return Grading QC & Protective Packaging',
    serviceHref:'/services/return-management',
    detailBuilder:()=>'Introduce inbound return grading within 24 hours, POD polybags, and NDR pin-code filtering so salvageable stock returns to sellable inventory immediately.',
  },
  {
    id:'adsRoas',
    label:'Marketplace Ads & ROAS Efficiency',
    question:'Are Sponsored Products campaigns segmented by SKU contribution margin and wasted-spend negatives?',
    lowHint:'Blended auto-campaigns only',
    highHint:'Margin-capped ACOS & weekly negative harvesting',
    actionTitle:'Restructure High-Intent PPC & ACOS Caps',
    serviceHref:'/services/ppc-advertising-management',
    detailBuilder:mps=>`Segment branded vs competitor keyword bids across ${mps.includes('Amazon')?'Amazon Ads & Flipkart PLA':'marketplace ad consoles'} and pause low-margin SKUs weekly.`,
  },
  {
    id:'warehouseSplit',
    label:'Multi-City Warehouse Split',
    question:'Is inventory pre-positioned close to top buyer demand zones rather than dispatched from a single godown?',
    lowHint:'Single-hub long-haul shipping',
    highHint:'Distributed regional pallet allocation',
    actionTitle:'Allocate Regional Bays Closer to Demand',
    serviceHref:'/warehouse-booking',
    detailBuilder:()=>'Split high-velocity SKUs across ZYNTEK 3D-mapped bays near top pin-code clusters to cut national line-haul zones and reduce transit damage.',
  },
];

function clampLevel(val:number):1|2|3|4|5 {
  const n=Math.round(Number(val)||1);
  if(n<=1)return 1;
  if(n>=5)return 5;
  return n as 1|2|3|4|5;
}

export function evaluateMarketplaceReadiness(inputs:GraderInputs):GraderResult {
  const marketplaces:GraderMarketplace[]=inputs.marketplaces.length?[...inputs.marketplaces]:['Amazon'];
  const pillars:GraderPillarOutput[]=GRADER_PILLAR_META.map(meta=>{
    const level=clampLevel(inputs.scores[meta.id]??3);
    const score=level*4; // 5 pillars × 20 max = 100
    return {
      id:meta.id,
      label:meta.label,
      score,
      maxScore:20,
      level,
      actionTitle:meta.actionTitle,
      actionDetail:meta.detailBuilder(marketplaces),
      serviceHref:meta.serviceHref,
    };
  });

  const totalScore=pillars.reduce((sum,p)=>sum+p.score,0);
  const tier:GraderTier=totalScore>=80
    ?'Marketplace Leader'
    :totalScore>=52
      ?'Scaling'
      :'Foundation';

  const tierSummary=tier==='Marketplace Leader'
    ?'Your seller operations are well structured for multi-hub scale and high-volume festive events.'
    :tier==='Scaling'
      ?'Strong commercial traction with clear operational wins available in SLA reliability, return QC, and regional stock.'
      :'Critical foundational gaps in listing conversion, SLA handling, and stock placement are costing buy-box share.';

  // Top 3 lowest-scoring pillars prioritized first
  const topFixes=[...pillars]
    .sort((a,b)=>a.score-b.score)
    .slice(0,3);

  return {
    totalScore,
    tier,
    tierSummary,
    pillars,
    topFixes,
  };
}

export function buildGraderContactHref(result:GraderResult,marketplaces:GraderMarketplace[]) {
  const params=new URLSearchParams({
    service:'Marketplace Account Management',
    auditScore:String(result.totalScore),
    platforms:marketplaces.join(', ')||'Amazon',
    fixes:result.topFixes.map(f=>f.actionTitle).join(' | '),
  });
  return `/contact?${params.toString()}`;
}
