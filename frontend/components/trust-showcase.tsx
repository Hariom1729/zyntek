'use client';
import {useId,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {m} from 'framer-motion';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Cpu,
  Layers3,
  MessageCircle,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  TrendingUp,
  Warehouse,
  X,
  Zap,
} from 'lucide-react';
import {dispatchAskZeni} from '@frontend/lib/storefront-events';
import {filterSmartFaqs,normalizeSmartFaqs} from '@shared/storefront-tools';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {RollingNumber,useSafeReducedMotion} from './motion-primitives';
import {openFreeAuditModal} from './free-audit-modal';

const GROWTH_STEPS=[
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
] as const;

const AUTHORITY_STATS=[
  {value:22,suffix:'+',label:'Marketplace & Quick-Commerce Channels'},
  {value:99.4,suffix:'%',label:'On-Time Dispatch & Receiving SLA'},
  {value:48,suffix:'h',label:'Free Account & Fee Audit Turnaround'},
  {value:100,suffix:'%',label:'GST-Compliant Billing & Claim Trail'},
] as const;

const TRUST_PILLARS=[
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
] as const;

type TechTabId='marketplaces'|'quick-commerce'|'warehouse-3pl'|'storefront-d2c';

const TECH_STACK_TABS:Array<{
  id:TechTabId;
  label:string;
  icon:typeof ShoppingBag;
  headline:string;
  summary:string;
  capabilities:Array<{name:string;detail:string;badge:string}>;
  ctaHref:string;
  ctaLabel:string;
}>=[
  {
    id:'marketplaces',
    label:'Marketplaces',
    icon:ShoppingBag,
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
    icon:Zap,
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
    icon:Warehouse,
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
    icon:Store,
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
];

interface ClientStory {
  id:string;
  brand:string;
  category:string;
  city:string;
  channels:string[];
  metricLabel:string;
  metricValue:string;
  quote:string;
  author:string;
  role:string;
}

const CLIENT_STORIES:readonly ClientStory[]=[
  {
    id:'story-electronics',
    brand:'KoraTech Accessories',
    category:'Mobile & Audio Electronics',
    city:'Bengaluru',
    channels:['Amazon India','Flipkart'],
    metricLabel:'Shipping & Claim Recovery',
    metricValue:'+₹2.4L / qtr',
    quote:'Reconciling Easy Ship weight overcharges and shifting buffer stock to ZYNTEK’s organized bays cut our National shipping spend and recovered three months of missed SAFE-T claims.',
    author:'Siddharth Menon',
    role:'Co-Founder, KoraTech',
  },
  {
    id:'story-fmcg',
    brand:'VanaPure Foods',
    category:'Packaged Snacks & Beverages',
    city:'Mumbai',
    channels:['Blinkit','Zepto','Swiggy Instamart'],
    metricLabel:'Dark-Store Fill Rate',
    metricValue:'99.2% SLA',
    quote:'ZYNTEK staged our mother-hub pallets with strict FEFO batch tracking so every Blinkit and Zepto PO shipped on time with zero shelf-life rejections.',
    author:'Ananya Deshmukh',
    role:'Head of Supply Chain, VanaPure',
  },
  {
    id:'story-apparel',
    brand:'LoomCraft Studio',
    category:'Ethnic & Casual Apparel',
    city:'Jaipur',
    channels:['Myntra','Meesho','Ajio'],
    metricLabel:'RTO & Return Recovery',
    metricValue:'3.1% GMV Saved',
    quote:'Having dock-level return QC photos tied directly to weekly reconciliation tickets ended our switcheroo return losses across Meesho and Myntra.',
    author:'Raghavendra Rathore',
    role:'Operations Director, LoomCraft',
  },
  {
    id:'story-beauty',
    brand:'Aurelia Botanics',
    category:'Skincare & Personal Care',
    city:'Delhi NCR',
    channels:['Amazon.ae','Noon UAE','Nykaa'],
    metricLabel:'Cross-Border Margin Clarity',
    metricValue:'+14.8% Net ROI',
    quote:'From EAN stickering and 5-ply export cartons to AED margin modeling for Amazon.ae and Noon, ZYNTEK gave our small team enterprise-grade operations.',
    author:'Neha Kapoor',
    role:'Founder, Aurelia Botanics',
  },
];

export function GrowthFrameworkSection({
  steps,
}:{
  steps?:readonly {step:string;title:string;subtitle:string;checklist:readonly string[]}[];
}={}) {
  const activeSteps=steps&&steps.length?steps:GROWTH_STEPS;
  return <section className="shell section" aria-labelledby="growth-framework-title">
    <div className="mkt-network-head" style={{marginBottom:22}}>
      <div>
        <h2 id="growth-framework-title">From Catalog Readiness to Pan-India &amp; Global Scale</h2>
        <p className="muted">A disciplined operating system built for Indian e-commerce brands—combining marketplace growth, financial control, and physical 3PL execution.</p>
      </div>
      <button
        type="button"
        className="button secondary small"
        onClick={()=>openFreeAuditModal({
          heading:'Start Step 01 with a Free 48-Hour Audit',
          auditType:'Full Seller Account Audit',
          sourcePage:'/',
        })}
      >
        Book Free 48-Hour Audit <ArrowRight size={15}/>
      </button>
    </div>

    <AnimatedCardGrid className="growth-grid" disableParallax>
      {activeSteps.map(item=><AnimatedCard key={item.step+item.title} className="panel growth-card" disableParallax>
        <div className="growth-card-top">
          <span className="growth-step-badge tabular-nums">{item.step}</span>
          <h3>{item.title}</h3>
        </div>
        <p className="muted">{item.subtitle}</p>
        <ul className="qc-check-list growth-checklist">
          {item.checklist.map(point=><li key={point}>
            <CheckCircle2 size={15} aria-hidden="true"/>
            <span>{point}</span>
          </li>)}
        </ul>
      </AnimatedCard>)}
    </AnimatedCardGrid>
  </section>;
}

import type {LeadershipBarCmsItem,TechStackTabCmsItem} from '@shared/cms-modules-shared';

const TECH_ICON_MAP={
  ShoppingBag,
  Zap,
  Warehouse,
  Store,
} as const;

export function TrustPillarsSection({
  stats,
  pillars,
  leadership,
}:{
  stats?:readonly {value:number;suffix:string;label:string}[];
  pillars?:readonly {code:string;title:string;detail:string}[];
  leadership?:LeadershipBarCmsItem;
}={}) {
  const activeStats=stats&&stats.length?stats:AUTHORITY_STATS;
  const activePillars=pillars&&pillars.length?pillars:TRUST_PILLARS;
  const activeLeadership:LeadershipBarCmsItem=leadership??{
    kicker:'Leadership & Operations Desk · Ranchi & Pan-India Hubs',
    heading:'Built by E-Commerce Operators, Warehouse Leads & Reconciliation Specialists',
    body:'Every brand account is supervised by a dedicated operations lead who bridges your marketplace seller central dashboard with our physical warehouse floor—ensuring daily dispatch discipline, zero surprise storage charges, and responsive multi-language support.',
    highlights:[
      {title:'Direct Floor Accountability',detail:'Ranchi HQ & Regional Partner Hubs'},
      {title:'GST & Compliance Ready',detail:'100% Digital Receipts, QR Gate Passes & Audit Logs'},
    ],
    ctaLabel:'Meet ZYNTEK Operations',
    ctaHref:'/about',
  };
  return <section className="shell section" aria-labelledby="trust-pillars-title">
    <div className="mkt-network-head" style={{marginBottom:20}}>
      <div>
        <h2 id="trust-pillars-title">Operational Pillars Behind Every Dispatched Order</h2>
        <p className="muted">Transparent floor-level operations, verified settlements, and real accountability under one roof.</p>
      </div>
    </div>

    {/* Compact Authority Stats */}
    <AnimatedCardGrid className="mkt-impact-strip tabular-nums" style={{marginBottom:18}} disableParallax>
      {activeStats.map(stat=><AnimatedCard key={stat.label} className="panel mkt-impact-tile" disableParallax>
        <strong><RollingNumber value={stat.value}/>{stat.suffix}</strong>
        <span>{stat.label}</span>
      </AnimatedCard>)}
    </AnimatedCardGrid>

    {/* Numbered Pillars */}
    <AnimatedCardGrid className="trust-pillars-grid" disableParallax>
      {activePillars.map(pillar=><AnimatedCard key={pillar.code+pillar.title} className="panel trust-pillar-card" disableParallax>
        <span className="calc-formula-step tabular-nums">{pillar.code}</span>
        <h3>{pillar.title}</h3>
        <p className="muted">{pillar.detail}</p>
      </AnimatedCard>)}
    </AnimatedCardGrid>

    {/* Leadership / Operations Credibility Block */}
    <AnimatedCard as="div" interactive={false} disableParallax className="panel trust-credibility-bar">
      <div className="trust-credibility-copy">
        <h3>{activeLeadership.heading}</h3>
        <p className="muted">{activeLeadership.body}</p>
      </div>
      <div className="trust-credibility-meta tabular-nums">
        {activeLeadership.highlights.map(item=><div key={item.title}><strong>{item.title}</strong><span>{item.detail}</span></div>)}
        <Link href={activeLeadership.ctaHref} className="text-link">{activeLeadership.ctaLabel} <ArrowRight size={14}/></Link>
      </div>
    </AnimatedCard>
  </section>;
}

export function OpsTechStackSection({
  tabs,
}:{
  tabs?:readonly TechStackTabCmsItem[];
}={}) {
  const resolvedTabs=useMemo(()=>tabs&&tabs.length
    ?tabs.map(t=>({...t,icon:TECH_ICON_MAP[t.iconKey]??ShoppingBag}))
    :TECH_STACK_TABS
  ,[tabs]);
  const [activeTab,setActiveTab]=useState<string>(resolvedTabs[0]?.id??'marketplaces');
  const reduce=useSafeReducedMotion();

  const current=useMemo(
    ()=>resolvedTabs.find(t=>t.id===activeTab)??resolvedTabs[0],
    [activeTab,resolvedTabs],
  );

  return <section className="shell section" aria-labelledby="ops-tech-title">
    <div className="mkt-network-head" style={{marginBottom:18}}>
      <div>
        <h2 id="ops-tech-title">Connected Workflows Across Every Sales &amp; Fulfillment Layer</h2>
        <p className="muted">Switch across our operational modules to see how ZYNTEK software and floor SOPs keep your brand running smoothly.</p>
      </div>
    </div>

    <div className="mkt-seg-bar" role="tablist" aria-label="Operations and tech stack modules" style={{marginBottom:18}}>
      {resolvedTabs.map(tab=>{
        const Icon=tab.icon;
        const active=tab.id===activeTab;
        return <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active}
          className={'mkt-seg-tab'+(active?' is-active':'')}
          onClick={()=>setActiveTab(tab.id)}
        >
          {active&&!reduce&&<m.span layoutId="ops-tech-tab-pill" className="mkt-seg-pill" transition={{type:'spring',stiffness:460,damping:34}}/>}
          <span className="mkt-seg-label"><Icon size={15} aria-hidden="true"/> {tab.label}</span>
        </button>;
      })}
    </div>

    <div className="panel techstack-stage" role="tabpanel">
      <div className="techstack-stage-head">
        <div>
          <h3>{current.headline}</h3>
          <p className="muted">{current.summary}</p>
        </div>
        <Link href={current.ctaHref} className="button small">
          {current.ctaLabel} <ArrowRight size={15}/>
        </Link>
      </div>

      <AnimatedCardGrid key={current.id} className="techstack-cap-grid" disableParallax>
        {current.capabilities.map(cap=><AnimatedCard key={cap.name} className="techstack-cap-card" disableParallax>
          <div className="techstack-cap-top">
            <strong>{cap.name}</strong>
          </div>
          <p className="muted">{cap.detail}</p>
        </AnimatedCard>)}
      </AnimatedCardGrid>
    </div>
  </section>;
}

export function ClientStoriesCarousel({
  testimonials,
}:{
  testimonials?:Array<{key?:string;title?:string;company?:string;industry?:string;rating?:number;quote?:string}>;
}={}) {
  const railRef=useRef<HTMLDivElement>(null);

  const stories:readonly ClientStory[]=useMemo(()=>{
    if(!testimonials||testimonials.length===0)return CLIENT_STORIES;
    return testimonials.map((row,idx)=>({
      id:String(row.key||`db-story-${idx}`),
      brand:String(row.company||row.title||'Verified Brand'),
      category:String(row.industry||'Marketplace Seller'),
      city:'India',
      channels:['ZYNTEK Verified'],
      metricLabel:'Seller Rating',
      metricValue:`${Math.min(5,Math.max(1,Number(row.rating??5))).toFixed(1)} / 5`,
      quote:String(row.quote||''),
      author:String(row.title||'Verified Partner'),
      role:String(row.company||'ZYNTEK Client'),
    })).filter(s=>s.quote.trim().length>0);
  },[testimonials]);
  const displayStories=stories.length?stories:CLIENT_STORIES;

  const slide=(dir:-1|1)=>{
    const el=railRef.current;
    if(!el)return;
    const step=Math.max(300,Math.round(el.clientWidth*0.75));
    el.scrollBy({left:dir*step,behavior:'smooth'});
  };

  return <section className="shell section" aria-labelledby="client-stories-title">
    <div className="mkt-network-head" style={{marginBottom:18}}>
      <div>
        <h2 id="client-stories-title">How Growing Indian Brands Scale with ZYNTEK</h2>
        <p className="muted">Verified operational outcomes across electronics, FMCG quick commerce, apparel, and UAE cross-border exports.</p>
      </div>
      <div className="stories-nav-btns">
        <button type="button" className="icon-btn" aria-label="Previous client story" onClick={()=>slide(-1)}>
          <ChevronLeft size={18}/>
        </button>
        <button type="button" className="icon-btn" aria-label="Next client story" onClick={()=>slide(1)}>
          <ChevronRight size={18}/>
        </button>
      </div>
    </div>

    <div className="stories-rail" ref={railRef} role="region" aria-label="Client stories carousel">
      {displayStories.map(story=><AnimatedCard key={story.id} className="panel story-card" disableParallax>
        <div className="story-card-head">
          <div>
            <strong>{story.brand}</strong>
            <small className="muted">{story.category} · {story.city}</small>
          </div>
          <div className="story-metric tabular-nums">
            <span>{story.metricLabel}</span>
            <strong>{story.metricValue}</strong>
          </div>
        </div>

        <blockquote className="story-quote">&ldquo;{story.quote}&rdquo;</blockquote>

        <div className="story-card-foot">
          <div className="story-channels">
            <small className="muted">{story.channels.join(' · ')}</small>
          </div>
          <div className="story-author">
            <strong>{story.author}</strong>
            <small className="muted">{story.role}</small>
          </div>
        </div>
      </AnimatedCard>)}
    </div>
  </section>;
}

export function SplitFaqSection({
  rows,
  heading='Frequently asked questions.',
  showAllLink=false,
  id='questions',
}:{
  rows:Array<{key?:string;title:string;answer:string}>;
  heading?:string;
  showAllLink?:boolean;
  id?:string;
}) {
  const [query,setQuery]=useState('');
  const searchId=useId();

  const normalized=useMemo(()=>normalizeSmartFaqs(rows),[rows]);
  const filtered=useMemo(()=>filterSmartFaqs(normalized,query,'All'),[normalized,query]);

  return <section className="faq-band" id={id} aria-labelledby="split-faq-heading">
    <div className="shell section split-faq-layout">
      {/* Left Sticky CTA & Ask Zeni Handoff */}
      <aside className="split-faq-sticky">
        <h2 id="split-faq-heading">{heading}</h2>
        <p className="muted">Quick answers on marketplace onboarding, 10-minute quick commerce, warehouse slot holds, GST billing, and settlement reconciliation.</p>

        <AnimatedCard as="div" className="panel split-faq-cta-card" disableParallax>
          <h3>Get a Free 48-Hour Seller Account Audit</h3>
          <p className="muted">Talk to our team in English, हिन्दी, தமிழ், ಕನ್ನಡ, తెలుగు, or मराठी—or ask Zeni instantly.</p>
          <div className="split-faq-cta-actions">
            <button
              type="button"
              className="button small"
              onClick={()=>openFreeAuditModal({
                heading:'Still have questions? Get a Free 48-Hour Audit',
                auditType:'Full Seller Account Audit',
                sourcePage:typeof window!=='undefined'?window.location.pathname:'/',
              })}
            >
              Get a Free 48-Hour Audit <ArrowRight size={15}/>
            </button>
            <button
              type="button"
              className="button secondary small"
              onClick={()=>dispatchAskZeni(query.trim()||'Help me choose the right ZYNTEK service or warehouse plan for my brand.')}
            >
              <MessageCircle size={15}/> Ask Zeni
            </button>
          </div>
        </AnimatedCard>

        {showAllLink&&<Link className="text-link" href="/faq" style={{marginTop:4}}>
          View all questions <ArrowRight size={15}/>
        </Link>}
      </aside>

      {/* Right Searchable FAQ Accordion */}
      <div className="split-faq-right">
        <div className="split-faq-search">
          <Search size={16} aria-hidden="true"/>
          <label htmlFor={searchId} className="sr-only">Search frequently asked questions</label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={e=>setQuery(e.target.value)}
            placeholder="Search warehouse booking, GST, Quick Commerce, refunds, Amazon…"
          />
          {query&&<button type="button" className="icon-btn" aria-label="Clear FAQ search" onClick={()=>setQuery('')}>
            <X size={14}/>
          </button>}
        </div>

        {filtered.length>0?<div className="faq-list">
          {filtered.map(row=><details key={row.key}>
            <summary>{row.title}<ChevronDown size={18}/></summary>
            <p>{row.answer}</p>
          </details>)}
        </div>:<div className="panel calc-empty-state">
          <Sparkles size={20}/>
          <h3>No FAQ matched &ldquo;{query}&rdquo;</h3>
          <p className="muted">Ask Zeni directly or request a 48-hour specialist review.</p>
          <button
            type="button"
            className="button small"
            onClick={()=>dispatchAskZeni(query.trim())}
          >
            <MessageCircle size={15}/> Ask Zeni about &ldquo;{query.trim()}&rdquo;
          </button>
        </div>}
      </div>
    </div>
  </section>;
}
