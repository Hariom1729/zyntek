'use client';
import {useMemo,useState} from 'react';
import Link from 'next/link';
import {motion} from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileSpreadsheet,
  Globe2,
  PackageCheck,
  Scale,
  ShieldCheck,
  ShoppingBag,
  Warehouse,
  Zap,
} from 'lucide-react';
import {
  MARKETPLACE_NETWORK_CHANNELS,
  NETWORK_IMPACT_COUNTERS,
  QUICK_COMMERCE_PLATFORMS,
  QUICK_COMMERCE_WORKFLOW_PILLARS,
  RECONCILIATION_PILLARS,
  RECONCILIATION_PLATFORMS,
  type NetworkSegmentId,
} from '@/lib/marketplace-catalog';
import type {MarketplaceCatalogConfig} from '@/lib/cms-modules-shared';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {RollingNumber,useSafeReducedMotion} from './motion-primitives';
import {FreeAuditTriggerButton} from './free-audit-modal';

const SEGMENT_TABS:Array<{id:NetworkSegmentId;label:string;icon:typeof ShoppingBag}>=[
  {id:'indian',label:'Indian Marketplaces',icon:ShoppingBag},
  {id:'quick-commerce',label:'Quick Commerce',icon:Zap},
  {id:'global',label:'Global & UAE',icon:Globe2},
];

export function MarketplaceNetworkGrid({compact=false,catalog}:{compact?:boolean;catalog?:MarketplaceCatalogConfig}) {
  const [segment,setSegment]=useState<NetworkSegmentId>('indian');
  const reduce=useSafeReducedMotion();
  const allChannels=catalog?.networkChannels?.length?catalog.networkChannels:MARKETPLACE_NETWORK_CHANNELS;
  const counters=catalog?.impactCounters?.length?catalog.impactCounters:NETWORK_IMPACT_COUNTERS;

  const channels=useMemo(
    ()=>allChannels.filter(c=>c.segment===segment),
    [allChannels,segment],
  );

  return <section className="mkt-network-section" aria-labelledby="mkt-network-heading">
    <div className="mkt-network-head">
      <div>
        <span className="kicker">Multi-Channel Seller Network</span>
        <h2 id="mkt-network-heading">Indian Marketplaces, Quick Commerce &amp; Global Expansion</h2>
        <p className="muted">One operational partner connecting account management, catalog compliance, fee reconciliation, and 3PL warehousing across {allChannels.length}+ sales channels.</p>
      </div>
      <div className="mkt-network-actions">
        <Link href="/quick-commerce" className="button secondary small">Quick Commerce Hub <ArrowUpRight size={15}/></Link>
        <Link href="/reconciliation" className="button secondary small">Reconciliation <ArrowUpRight size={15}/></Link>
      </div>
    </div>

    {/* Animated Impact Counters */}
    {!compact&&<div className="mkt-impact-strip tabular-nums">
      {counters.map(stat=><div key={stat.label} className="panel mkt-impact-tile">
        <strong>
          <RollingNumber value={stat.value}/>{stat.suffix}
        </strong>
        <span>{stat.label}</span>
      </div>)}
    </div>}

    {/* Segmented Tabs */}
    <div className="mkt-seg-bar" role="tablist" aria-label="Marketplace network segments">
      {SEGMENT_TABS.map(tab=>{
        const Icon=tab.icon;
        const active=segment===tab.id;
        const count=allChannels.filter(c=>c.segment===tab.id).length;
        return <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active}
          className={'mkt-seg-tab'+(active?' is-active':'')}
          onClick={()=>setSegment(tab.id)}
        >
          {active&&!reduce&&<motion.span layoutId="mkt-network-tab-pill" className="mkt-seg-pill" transition={{type:'spring',stiffness:460,damping:34}}/>}
          <span className="mkt-seg-label"><Icon size={15} aria-hidden="true"/> {tab.label} <em className="tabular-nums">{count}</em></span>
        </button>;
      })}
    </div>

    {/* Channel Grid */}
    <AnimatedCardGrid key={segment} className="mkt-channel-grid" disableParallax>
      {channels.map(ch=><AnimatedCard key={ch.id} className="panel mkt-channel-card" disableParallax>
        <div className="mkt-channel-top">
          <strong>{ch.name}</strong>
          <span className="calc-badge">{ch.region}</span>
        </div>
        <small className="card-category">{ch.specialty}</small>
        <p className="muted">{ch.serviceFocus}</p>
        <div className="mkt-channel-links">
          <Link href={ch.actionHref} className="text-link">
            {ch.actionLabel} <ArrowUpRight size={14}/>
          </Link>
          {ch.calculatorHref&&ch.calculatorHref!==ch.actionHref&&<Link href={ch.calculatorHref} className="mkt-calc-chip">
            <Calculator size={13} aria-hidden="true"/> Fee Calculator
          </Link>}
        </div>
      </AnimatedCard>)}
    </AnimatedCardGrid>
  </section>;
}

export function QuickCommerceHomeStrip() {
  return <section className="shell section" aria-labelledby="qc-home-title">
    <div className="panel qc-home-banner">
      <div className="qc-home-copy">
        <span className="kicker"><Zap size={13} aria-hidden="true"/> Quick Commerce Fulfillment</span>
        <h2 id="qc-home-title">Launch &amp; Replenish 10-Minute Dark Stores Without Aging Penalties</h2>
        <p className="muted">Onboard cleanly onto Blinkit, Zepto, Swiggy Instamart, Flipkart Minutes, Amazon Now, and JioMart—backed by ZYNTEK mother-warehouse pallet bays and live margin calculators.</p>
        <div className="qc-home-pill-row">
          <Link href="/calculators/blinkit" className="mkt-calc-chip"><Calculator size={13}/> Blinkit Calculator</Link>
          <Link href="/calculators/zepto" className="mkt-calc-chip"><Calculator size={13}/> Zepto Calculator</Link>
          <Link href="/calculators/swiggy-instamart" className="mkt-calc-chip"><Calculator size={13}/> Instamart Calculator</Link>
          <Link href="/reconciliation" className="mkt-calc-chip"><Scale size={13}/> Account Reconciliation</Link>
        </div>
      </div>
      <div className="qc-home-cta-col">
        <Link href="/quick-commerce" className="button">
          Explore Quick Commerce Hub <ArrowRight size={16}/>
        </Link>
        <Link href="/warehouse-booking" className="button secondary">
          <Warehouse size={15}/> Book Mother-Hub Bays
        </Link>
      </div>
    </div>
  </section>;
}

export function QuickCommerceHub({catalog}:{catalog?:MarketplaceCatalogConfig}) {
  const workflowPillars=catalog?.quickCommerceWorkflowPillars?.length?catalog.quickCommerceWorkflowPillars:QUICK_COMMERCE_WORKFLOW_PILLARS;
  const qcPlatforms=catalog?.quickCommercePlatforms?.length?catalog.quickCommercePlatforms:QUICK_COMMERCE_PLATFORMS;
  return <div className="mkt-hub-stack">
    {/* 3-Step Workflow Strip */}
    <AnimatedCardGrid className="mkt-pillar-grid" disableParallax>
      {workflowPillars.map(p=><AnimatedCard key={p.step+p.title} className="panel mkt-pillar-card" disableParallax>
        <span className="calc-formula-step tabular-nums">{p.step}</span>
        <h3>{p.title}</h3>
        <p className="muted">{p.detail}</p>
      </AnimatedCard>)}
    </AnimatedCardGrid>

    {/* Quick Commerce Platform Cards */}
    <div className="mkt-section-head">
      <span className="kicker">{qcPlatforms.length} Quick Commerce Networks</span>
      <h2>Dark-Store Onboarding, Replenishment &amp; Fee Calculators</h2>
      <p className="muted">Model per-unit commission, inwarding, storage, and fulfillment fees before sending stock—then reserve mother-hub warehouse space with live slot visibility.</p>
    </div>

    <AnimatedCardGrid className="qc-platform-grid" disableParallax>
      {qcPlatforms.map(platform=><AnimatedCard key={platform.id} className="panel qc-platform-card" disableParallax>
        <div className="qc-card-head">
          <div>
            <h3>{platform.name}</h3>
            <small className="card-category">{platform.deliveryPromise}</small>
          </div>
          <span className="calc-badge tabular-nums"><Clock3 size={12}/> {platform.onboardingWindow.split(' ')[0]}d</span>
        </div>

        <div className="qc-meta-block">
          <div>
            <strong>Replenishment Model</strong>
            <p className="muted">{platform.darkStoreModel}</p>
          </div>
          <div>
            <strong>Catalog &amp; Compliance</strong>
            <p className="muted">{platform.complianceFocus}</p>
          </div>
        </div>

        <ul className="qc-check-list">
          {platform.highlights.map(item=><li key={item}>
            <CheckCircle2 size={14} aria-hidden="true"/>
            <span>{item}</span>
          </li>)}
        </ul>

        <div className="qc-card-actions">
          <Link href={platform.calculatorHref} className="button small">
            <Calculator size={14}/> {platform.calculatorLabel}
          </Link>
          <Link href={platform.warehouseHref} className="button secondary small">
            <Warehouse size={14}/> Reserve Bays
          </Link>
        </div>
      </AnimatedCard>)}
    </AnimatedCardGrid>

    {/* Bottom Conversion Band */}
    <div className="panel calc-cta-banner">
      <div className="calc-cta-copy">
        <span className="kicker">Mother-Warehouse + Dark-Store Sync</span>
        <h2>Keep Bulk Stock at ZYNTEK, Replenish Dark Stores Weekly</h2>
        <p className="muted">Cut expensive dark-store shelf-aging penalties by staging reserve cartons in ZYNTEK’s barcode-tracked bays with scheduled dock appointments.</p>
      </div>
      <div className="mkt-network-actions">
        <Link href="/warehouse-booking" className="button">Book Warehouse Space <ArrowRight size={16}/></Link>
        <FreeAuditTriggerButton
          className="button secondary"
          options={{
            marketplaces:['Blinkit','Zepto','Swiggy Instamart'],
            auditType:'Quick Commerce Readiness Audit',
            heading:'Free 48-Hour Quick Commerce Readiness Audit',
            sourcePage:'/quick-commerce',
          }}
        >
          Request Free 48-Hour QC Audit
        </FreeAuditTriggerButton>
      </div>
    </div>
  </div>;
}

export function ReconciliationHub({catalog}:{catalog?:MarketplaceCatalogConfig}) {
  const [monthlyGmv,setMonthlyGmv]=useState(1500000);
  const [leakagePct,setLeakagePct]=useState(2.4);
  const pillars=catalog?.reconciliationPillars?.length?catalog.reconciliationPillars:RECONCILIATION_PILLARS;
  const platforms=catalog?.reconciliationPlatforms?.length?catalog.reconciliationPlatforms:RECONCILIATION_PLATFORMS;

  const estimatedMonthlyRecovery=Math.round(monthlyGmv*(leakagePct/100));
  const estimatedAnnualRecovery=estimatedMonthlyRecovery*12;

  return <div className="mkt-hub-stack">
    {/* Interactive Fee & Claim Leakage Estimator */}
    <section className="panel recon-estimator" aria-labelledby="recon-estimator-title">
      <div className="recon-estimator-copy">
        <span className="kicker"><FileSpreadsheet size={13} aria-hidden="true"/> Leakage Recovery Estimator</span>
        <h2 id="recon-estimator-title">Estimate Unclaimed Marketplace Payouts &amp; Overcharges</h2>
        <p className="muted">Most multi-channel sellers lose 1.5%–4% of GMV to missed SAFE-T/SPF return claims, courier weight-slab inflation, and uncredited RTOs.</p>
        <div className="recon-sliders">
          <label className="recon-slider-row">
            <span>Monthly Marketplace GMV: <strong className="tabular-nums">₹{monthlyGmv.toLocaleString('en-IN')}</strong></span>
            <input type="range" min={200000} max={10000000} step={100000} value={monthlyGmv} onChange={e=>setMonthlyGmv(Number(e.target.value))}/>
          </label>
          <label className="recon-slider-row">
            <span>Estimated Leakage Rate: <strong className="tabular-nums">{leakagePct.toFixed(1)}%</strong></span>
            <input type="range" min={1} max={5} step={0.2} value={leakagePct} onChange={e=>setLeakagePct(Number(e.target.value))}/>
          </label>
        </div>
      </div>

      <div className="recon-estimator-output tabular-nums">
        <div className="calc-kpi-card is-profit">
          <span>Recoverable / Month</span>
          <strong>₹{estimatedMonthlyRecovery.toLocaleString('en-IN')}</strong>
          <small>Typical audit recovery target</small>
        </div>
        <div className="calc-kpi-card">
          <span>Annualized Cash Flow</span>
          <strong>₹{estimatedAnnualRecovery.toLocaleString('en-IN')}</strong>
          <small>12-month protected margin</small>
        </div>
        <FreeAuditTriggerButton
          className="button recon-est-cta"
          options={{
            marketplaces:['Amazon','Flipkart','Meesho'],
            auditType:'Fee & Settlement Reconciliation Audit',
            heading:'Free 48-Hour Fee & Settlement Leakage Audit',
            sourcePage:'/reconciliation',
          }}
        >
          Request Free 48-Hour Settlement Audit <ArrowRight size={15}/>
        </FreeAuditTriggerButton>
      </div>
    </section>

    {/* Reconciliation Pillars */}
    <div className="mkt-section-head">
      <span className="kicker">{pillars.length}-Point Financial Control</span>
      <h2>End-to-End Marketplace &amp; 3PL Reconciliation</h2>
      <p className="muted">Tied directly into ZYNTEK’s barcode receiving, dock weigh-scales, and GST invoicing so every dispute is backed by timestamped operational evidence.</p>
    </div>

    <AnimatedCardGrid className="recon-pillar-grid" disableParallax>
      {pillars.map(pillar=><AnimatedCard key={pillar.id} className="panel recon-pillar-card" disableParallax>
        <div className="qc-card-head">
          <span className="calc-formula-step tabular-nums">{pillar.code}</span>
          <span className="calc-badge tabular-nums">{pillar.typicalLeakage}</span>
        </div>
        <h3>{pillar.title}</h3>
        <p className="muted">{pillar.summary}</p>
        <ul className="qc-check-list">
          {pillar.checks.map(chk=><li key={chk}>
            <ClipboardCheck size={14} aria-hidden="true"/>
            <span>{chk}</span>
          </li>)}
        </ul>
        <p className="recon-3pl-note"><PackageCheck size={14} aria-hidden="true"/> {pillar.fulfillmentLink}</p>
      </AnimatedCard>)}
    </AnimatedCardGrid>

    {/* Supported Platforms */}
    <div className="mkt-section-head">
      <span className="kicker">Platform Coverage</span>
      <h2>Reconciliation Across All {platforms.length} Core Seller Channels</h2>
    </div>

    <div className="mkt-channel-grid">
      {platforms.map(p=><article key={p.id} className="panel mkt-channel-card">
        <div className="mkt-channel-top">
          <strong>{p.name}</strong>
          <span className="calc-badge tabular-nums">{p.settlementCycle}</span>
        </div>
        <p className="muted">{p.commonDiscrepancies}</p>
        <div className="mkt-channel-links">
          <Link href="/contact?service=Account+Reconciliation" className="text-link">
            Audit {p.name} <ArrowUpRight size={14}/>
          </Link>
          {p.calculatorHref&&<Link href={p.calculatorHref} className="mkt-calc-chip">
            <Calculator size={13}/> Fee Calculator
          </Link>}
        </div>
      </article>)}
    </div>

    {/* 3PL Integration CTA */}
    <div className="panel calc-cta-banner">
      <div className="calc-cta-copy">
        <span className="kicker"><ShieldCheck size={13} aria-hidden="true"/> Zero-Blind-Spot Operations</span>
        <h2>Combine ZYNTEK 3PL Fulfillment with Weekly Reconciliation</h2>
        <p className="muted">When ZYNTEK packs your orders and scans every return at our dock, claim evidence is captured automatically—maximizing SAFE-T, SPF, and courier reimbursement rates.</p>
      </div>
      <div className="mkt-network-actions">
        <Link href="/warehouse-booking" className="button">Explore 3PL Warehouses <ArrowRight size={16}/></Link>
        <Link href="/calculators" className="button secondary">Check Platform Fees</Link>
      </div>
    </div>
  </div>;
}
