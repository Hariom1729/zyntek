export const PLAYBOOK_TOPICS=[
  'All',
  'Amazon',
  'Flipkart',
  'Warehousing',
  'GST & Compliance',
  'Festive Prep',
] as const;

export type PlaybookTopic=typeof PLAYBOOK_TOPICS[number];

export type PlaybookSection={
  id:string;
  heading:string;
  body:string;
  bullets?:readonly string[];
};

export type PlaybookChecklistItem={
  id:string;
  label:string;
  detail:string;
};

export type SellerPlaybook={
  slug:string;
  title:string;
  description:string;
  topic:Exclude<PlaybookTopic,'All'>;
  updatedDate:string;
  author:string;
  imageSrc:string;
  imageAlt:string;
  sections:readonly PlaybookSection[];
  checklistTitle:string;
  checklist:readonly PlaybookChecklistItem[];
};

export const BUILTIN_SELLER_PLAYBOOKS:readonly SellerPlaybook[]=[
  {
    slug:'amazon-fba-inbound-prep-checklist',
    title:'Amazon FBA Inbound Prep & FNSKU Standards for Indian Hubs',
    description:'Eliminate inbound receiving holds, scannable label rejections, and carton-weight penalties across Amazon FC appointments.',
    topic:'Amazon',
    updatedDate:'2026-12-01',
    author:'ZYNTEK Seller Operations',
    imageSrc:'/images/walkthrough/step-02-qc-barcoding.webp',
    imageAlt:'Specialist applying crisp thermal FNSKU barcodes on e-commerce inventory cartons',
    sections:[
      {
        id:'fnsku-barcoding',
        heading:'1. FNSKU Barcode & Polybag Compliance',
        body:'Every individual unit entering an Amazon FC must expose a single clean FNSKU barcode on a flat surface, with manufacturer UPCs covered completely so receiving scanners never mis-scan stock.',
        bullets:[
          'Use thermal 300 DPI labels that resist rub-off during line-haul transit.',
          'Seal suffocation warnings on polybags with openings wider than 5 inches.',
          'Bundle multi-pack sets visibly with a "Sold as Set — Do Not Separate" sticker.',
        ],
      },
      {
        id:'carton-weight-limits',
        heading:'2. Master Carton Weight & Cube Rules',
        body:'Keep standard single-SKU cartons below 22.5 kg and max edge dimensions within 63.5 cm unless containing one oversized product. Always reinforce H-taped seams.',
        bullets:[
          'Mark cartons over 15 kg with "Heavy Package" labels on top and two sides.',
          'Maintain uniform weight distribution inside double-wall corrugated cartons.',
        ],
      },
      {
        id:'asn-booking-sync',
        heading:'3. Advance Shipping Notice (ASN) & Dock Verification',
        body:'Upload carton counts and expiry dates into ZYNTEK Seller Hub 24 hours prior to vehicle arrival so dock doors and FBA relay manifests synchronize without demurrage delays.',
      },
    ],
    checklistTitle:'Amazon FBA Inbound Prep Checklist',
    checklist:[
      {id:'amz-1',label:'Verify FNSKU printed cleanly at 300 DPI on every sellable unit',detail:'Cover original EAN/UPC barcodes so FC scanners cannot conflict.'},
      {id:'amz-2',label:'Confirm single master carton gross weight <= 22.5 kg',detail:'Apply Team Lift / Heavy Package warning above 15 kg.'},
      {id:'amz-3',label:'Seal liquid / fragile SKUs with 2-layer bubble wrap + leak cap lock',detail:'Complete 1-meter drop test sample check before staging.'},
      {id:'amz-4',label:'Apply Amazon Box ID & carrier shipping label flat on largest carton face',detail:'Keep tape seams clear of thermal barcodes.'},
      {id:'amz-5',label:'Submit ZYNTEK Inbound ASN & lock 60-minute dock appointment',detail:'Include driver vehicle number and exact carton count.'},
    ],
  },
  {
    slug:'festive-peak-storage-readiness',
    title:'Festive Peak Storage Readiness & 2x Throughput Playbook',
    description:'Scale rack allocations, pre-packed fast-mover buffers, and carrier cutoffs cleanly before Big Billion Days and Great Indian Festival.',
    topic:'Festive Prep',
    updatedDate:'2026-11-24',
    author:'ZYNTEK Network Planning',
    imageSrc:'/images/case-studies/case-warehouse-fmcg.webp',
    imageAlt:'High-capacity pallet aisles organized ahead of peak marketplace sale events',
    sections:[
      {
        id:'demand-buffering',
        heading:'1. Pre-Book Overflow Bays 3 Weeks Ahead',
        body:'Forecast your top 20% velocity SKUs (typically 75% of peak order volume) and lock contiguous pallet bays early via 10-minute online holds before regional storage closes.',
      },
      {
        id:'pre-kitting',
        heading:'2. Pre-Kit Combo Packs & High-Velocity Singles',
        body:'Pre-wrap fast-moving combos during off-peak hours so pickers simply apply shipping AWBs during surge waves, doubling orders dispatched per shift.',
        bullets:[
          'Stage thermal 4×6 shipping labels and courier polybags at every pack bench.',
          'Reserve a dedicated Returns QC lane so festive RTOs re-enter live inventory within 24 hours.',
        ],
      },
      {
        id:'sla-buffer',
        heading:'3. Stagger Carrier Pickup Cutoffs',
        body:'Split Amazon Easy Ship, Flipkart Express, and D2C courier handoffs across morning and evening dock windows to avoid single-cutoff bottlenecks.',
      },
    ],
    checklistTitle:'Festive Peak Storage Readiness Checklist',
    checklist:[
      {id:'fst-1',label:'Calculate 4-week peak carton volume & lock overflow pallet bays',detail:'Include +15% aisle/kitting buffer above baseline stock.'},
      {id:'fst-2',label:'Pre-pack top 15 velocity SKUs & promotional bundles in advance',detail:'Tag staged pallets cleanly with bundle SKU barcodes.'},
      {id:'fst-3',label:'Stock 14 days of 3-ply cartons, POD polybags & 4×6 thermal rolls',detail:'Verify zero consumable stockout risk before sale T-minus 7.'},
      {id:'fst-4',label:'Verify morning + evening loading dock appointments with couriers',detail:'Assign fallback regional courier for overflow air/surface loads.'},
    ],
  },
  {
    slug:'flipkart-fbf-dispatch-rto-reduction',
    title:'Flipkart FBF Dispatch SLA & RTO Reduction Playbook',
    description:'Protect Flipkart Seller Tier ratings by hitting tight RTD deadlines and cutting preventable Return-to-Origin losses.',
    topic:'Flipkart',
    updatedDate:'2026-11-18',
    author:'ZYNTEK Marketplace Desk',
    imageSrc:'/images/case-studies/case-flipkart-homeware.webp',
    imageAlt:'Cushioned homeware parcels prepared to cut courier transit breakage',
    sections:[
      {
        id:'rtd-discipline',
        heading:'1. Zero-Miss Ready-to-Dispatch (RTD) Discipline',
        body:'Flipkart seller tier algorithms heavily penalize late RTD breaches. Sync warehouse inventory hourly and separate express-tier orders onto priority pick carts at 09:00 and 14:00 IST.',
      },
      {
        id:'packaging-audit',
        heading:'2. Video-Verified Packaging & Return Grading',
        body:'Record pack-bench scans and outbound weights for fragile categories so courier damage claims and switched-item RTO disputes win approval with photographic audit trails.',
      },
    ],
    checklistTitle:'Flipkart SLA & RTO Control Checklist',
    checklist:[
      {id:'flp-1',label:'Enable 2x daily express RTD pick waves (09:00 & 14:00 IST)',detail:'Audit pending manifests 90 minutes before carrier cutoff.'},
      {id:'flp-2',label:'Upgrade fragile SKUs to double-wall cartons with edge dividers',detail:'Log sample drop-test sign-off inside pack desk SOP.'},
      {id:'flp-3',label:'Capture pack-bench barcode + weight verification photo on every high-value parcel',detail:'Required evidence for Flipkart Seller Protection Fund claims.'},
      {id:'flp-4',label:'Grade returned parcels within 24 hours of dock arrival',detail:'Restock clean units immediately and isolate damaged stock.'},
    ],
  },
  {
    slug:'gst-apob-warehouse-compliance-india',
    title:'GST APOB Registration & E-Way Bill Warehousing Guide',
    description:'Keep multi-state marketplace stock compliant across Additional Place of Business (APOB) rules, SAC 996729 billing, and e-way transfers.',
    topic:'GST & Compliance',
    updatedDate:'2026-11-10',
    author:'ZYNTEK Finance & Compliance',
    imageSrc:'/images/warehouses/resources-editorial-cover.webp',
    imageAlt:'GST tax invoices and warehouse compliance manifest documentation on a clean desk',
    sections:[
      {
        id:'apob-setup',
        heading:'1. Registering ZYNTEK Hub Address as APOB',
        body:'Before transferring inventory across state borders into regional fulfillment bays, add the facility address and rent/storage agreement under your state GST portal as an Additional Place of Business.',
      },
      {
        id:'sac-996729-invoicing',
        heading:'2. Understanding SAC 996729 Input Tax Credit (ITC)',
        body:'ZYNTEK issues B2B tax invoices under SAC 996729 (Storage & Warehousing Services), splitting 18% GST cleanly into CGST + SGST for intra-state clients and IGST for inter-state GSTINs so your CA claims full ITC.',
      },
    ],
    checklistTitle:'GST & Warehouse Compliance Checklist',
    checklist:[
      {id:'gst-1',label:'Collect facility NOC, lease addendum, and electricity proof from ZYNTEK',detail:'Upload under GST Reg-14 amendment for APOB activation.'},
      {id:'gst-2',label:'Verify company 15-digit GSTIN in ZYNTEK Seller Profile & Checkout',detail:'Determines automatic CGST+SGST vs IGST breakdown.'},
      {id:'gst-3',label:'Generate Stock Transfer Challan + E-Way Bill for inter-state shipments > INR 50,000',detail:'Match HSN codes and carton counts on delivery note.'},
    ],
  },
  {
    slug:'multi-zone-3pl-slotting-playbook',
    title:'How to Slot High-Velocity vs Slow-Moving SKUs Across Zones',
    description:'Structure Zone A pallets, Zone B bins, and Zone C shelves to lower walking pick time and monthly per-unit storage cost.',
    topic:'Warehousing',
    updatedDate:'2026-11-02',
    author:'ZYNTEK Industrial Engineering',
    imageSrc:'/images/walkthrough/step-03-bay-putaway.webp',
    imageAlt:'Forklift slotting verified pallets cleanly into numbered warehouse zones',
    sections:[
      {
        id:'abc-zoning',
        heading:'1. ABC Velocity Zoning (Zone A vs B vs C)',
        body:'Allocate ground-level Zone A pallets near loading docks for A-class bulk replenishment, Zone B ergonomic bins for rapid single-unit picking, and tiered Zone C shelves for B/C seasonal stock.',
      },
      {
        id:'fefo-batching',
        heading:'2. Batch & Expiry (FEFO) Hygiene',
        body:'Record batch codes and expiry dates at ASN receiving so wellness, beauty, and packaged food SKUs dispatch strictly on First-Expired, First-Out priority.',
      },
    ],
    checklistTitle:'3PL Warehouse Slotting Checklist',
    checklist:[
      {id:'wh-1',label:'Classify top 20% daily-order SKUs as A-class fast movers',detail:'Assign bays closest to the pack floor and dock doors.'},
      {id:'wh-2',label:'Separate bin-size accessories into Zone B high-density bins',detail:'Avoid paying full-pallet floor rates for small cartons.'},
      {id:'wh-3',label:'Enforce batch code & expiry capture at inbound receiving',detail:'Required for FEFO alerts on FMCG & personal care inventory.'},
    ],
  },
];

export function estimateReadTimeMinutes(text:string):number {
  const words=String(text??'').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1,Math.ceil(words/180));
}

export function playbookTotalWords(playbook:SellerPlaybook):number {
  const chunk=[
    playbook.title,
    playbook.description,
    ...playbook.sections.flatMap(s=>[s.heading,s.body,...(s.bullets??[])]),
    ...playbook.checklist.flatMap(c=>[c.label,c.detail]),
  ].join(' ');
  return chunk.trim().split(/\s+/).filter(Boolean).length;
}

export function normalizePlaybookTopic(raw?:string):Exclude<PlaybookTopic,'All'> {
  const text=String(raw??'').toLowerCase();
  if(text.includes('amazon'))return 'Amazon';
  if(text.includes('flipkart'))return 'Flipkart';
  if(text.includes('gst')||text.includes('compliance')||text.includes('tax'))return 'GST & Compliance';
  if(text.includes('festive')||text.includes('peak')||text.includes('sale'))return 'Festive Prep';
  return 'Warehousing';
}

export type CmsPostLike={
  key:string;
  title?:string;
  description?:string;
  body?:string;
  topic?:string;
  contentType?:string;
  updatedAt?:string;
  visual?:{src:string;alt:string};
};

export function mergePlaybooksWithCms(
  cmsPosts:CmsPostLike[],
  fallbackVisual:{src:string;alt:string},
  customBuiltins?:readonly SellerPlaybook[],
):SellerPlaybook[] {
  const seen=new Set<string>();
  const merged:SellerPlaybook[]=[];

  for(const post of cmsPosts) {
    if(!post.key||seen.has(post.key))continue;
    seen.add(post.key);
    const bodyText=String(post.body??post.description??'');
    const paragraphs=bodyText.split(/\n{2,}/).map(p=>p.trim()).filter(Boolean);
    merged.push({
      slug:post.key,
      title:String(post.title??'Seller Playbook'),
      description:String(post.description??paragraphs[0]??'Operational playbook from ZYNTEK.'),
      topic:normalizePlaybookTopic(post.topic??post.title),
      updatedDate:String(post.updatedAt??'2026-12-01').slice(0,10),
      author:'ZYNTEK Operations Team',
      imageSrc:post.visual?.src??fallbackVisual.src,
      imageAlt:post.visual?.alt??String(post.title??'ZYNTEK Seller Playbook'),
      sections:(paragraphs.length?paragraphs:[String(post.description??'Contact our operations team for full setup details.')]).map((p,idx)=>({
        id:`section-${idx+1}`,
        heading:`Section ${idx+1}`,
        body:p,
      })),
      checklistTitle:`${post.title??'Operations'} Action Checklist`,
      checklist:[
        {id:`${post.key}-1`,label:'Confirm SKU inventory & packaging readiness',detail:'Verify barcodes, unit counts, and carton specs.'},
        {id:`${post.key}-2`,label:'Align carrier pickup and warehouse receiving windows',detail:'Confirm cutoff timings in ZYNTEK Seller Hub.'},
        {id:`${post.key}-3`,label:'Review weekly SLA & GST reconciliation summary',detail:'Track billing and fill-rate health cleanly.'},
      ],
    });
  }

  const builtins=customBuiltins&&customBuiltins.length?customBuiltins:BUILTIN_SELLER_PLAYBOOKS;
  for(const pb of builtins) {
    if(!seen.has(pb.slug)) {
      seen.add(pb.slug);
      merged.push(pb);
    }
  }

  return merged;
}
