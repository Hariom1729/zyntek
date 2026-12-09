'use client';
import {useState} from 'react';
import Link from 'next/link';
import {AnimatePresence,motion,useReducedMotion} from 'framer-motion';
import {ArrowRight,Sparkles} from 'lucide-react';
import {BILLING_CYCLES,applyBillingCycleDiscount,type BillingCycle} from '@/lib/ui-helpers';
import {rupees} from '@/lib/space-shared';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {RollingNumber} from './motion-primitives';

const BASE_PLANS=[
  {
    key:'marketplace-ops',
    title:'Marketplace Account Ops',
    monthly:4999,
    detail:'Amazon, Flipkart & Meesho catalogue setup, SLA monitoring & daily hygiene',
    href:'/marketplace-management',
  },
  {
    key:'growth-ads',
    title:'Growth & Performance',
    monthly:8999,
    detail:'Sponsored ads, pricing elasticity, A+ listings & velocity analytics',
    href:'/growth-services',
  },
  {
    key:'bay-storage',
    title:'3PL Pallet & Bay Storage',
    monthly:3200,
    detail:'Per-bay 3D-mapped pallet/rack storage with 10-minute hold & GST invoicing',
    href:'/warehouse-booking',
  },
];

export function BillingCycleShowcase({context='services'}:{context?:'services'|'storage'}) {
  const [cycle,setCycle]=useState<BillingCycle>('quarterly');
  const reduce=useReducedMotion();
  const activeDef=BILLING_CYCLES.find(c=>c.id===cycle)??BILLING_CYCLES[0];

  const items=context==='storage'?BASE_PLANS.slice(2):BASE_PLANS;

  return <div className={'billing-cycle-showcase panel'+(context==='storage'?' is-compact':'')}>
    <div className="billing-cycle-head">
      <div>
        <span className="kicker"><Sparkles size={12} aria-hidden="true"/> Flexible Commit Pricing</span>
        <h3>{context==='storage'?'Estimate bay commitment savings':'Compare monthly & committed plans'}</h3>
      </div>

      <div className="billing-segmented" role="tablist" aria-label="Billing cycle">
        {BILLING_CYCLES.map(c=>{
          const active=c.id===cycle;
          return <button key={c.id} type="button" role="tab" aria-selected={active}
            className={'billing-seg-btn'+(active?' is-active':'')}
            onClick={()=>setCycle(c.id)}>
            {active&&<motion.span layoutId={`billing-pill-${context}`} className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
            <span className="glide-label">
              {c.label}
              {c.badge&&<span className="billing-save-tag">{c.badge}</span>}
            </span>
          </button>;
        })}
      </div>
    </div>

    <AnimatedCardGrid className={'billing-cards-grid'+(context==='storage'?' is-single':'')} disableParallax>
      {items.map(plan=>{
        const calc=applyBillingCycleDiscount(plan.monthly,cycle);
        return <AnimatedCard key={plan.key} disableParallax className="billing-rate-card">
          <div className="billing-rate-top">
            <strong>{plan.title}</strong>
            {calc.savingsPercent>0&&<span className="billing-savings-pill">Save {calc.savingsPercent}% ({rupees(calc.savingsInr)})</span>}
          </div>
          <div className="billing-rate-value">
            <strong className="tabular-nums">
              <RollingNumber value={calc.effectiveMonthly} prefix="₹"/>
            </strong>
            <span>/ month{activeDef.months>1?` · billed ${activeDef.label.toLowerCase()} (${rupees(calc.totalForCycle)})`:''}</span>
          </div>
          <p className="muted">{plan.detail}</p>
          <div className="billing-card-footer">
            <Link className="text-link animated-link cta-learn-more" href={plan.href}><span>Explore plan</span> <ArrowRight size={14}/></Link>
          </div>
        </AnimatedCard>;
      })}
    </AnimatedCardGrid>
  </div>;
}
