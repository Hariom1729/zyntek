'use client';

import {useId,useMemo,useState} from 'react';
import {motion,useReducedMotion} from 'framer-motion';
import Link from 'next/link';
import {ArrowRight,Calculator,Clock,IndianRupee,Package,RotateCcw,Sparkles} from 'lucide-react';
import {
  buildSavingsQuoteHref,
  calculate3plSavings,
  STOREFRONT_PLATFORMS,
  type PlatformId,
  type SavingsModelOverrides,
} from '@/lib/storefront-tools';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {MagneticButton,MaskedHeadline,RollingNumber,ScrollScaleFrame} from './motion-primitives';

function inr(value:number) {
  return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(value);
}

export function SavingsCalculator({compact=false,rates}:{compact?:boolean;rates?:SavingsModelOverrides}) {
  const [platforms,setPlatforms]=useState<PlatformId[]>(['Amazon','Flipkart']);
  const [monthlyOrders,setMonthlyOrders]=useState(1800);
  const [cartons,setCartons]=useState(140);
  const [returnRatePct,setReturnRatePct]=useState(12);
  const reduce=useReducedMotion();
  const headingId=useId();

  const result=useMemo(
    ()=>calculate3plSavings({platforms,monthlyOrders,cartons,returnRatePct},rates),
    [platforms,monthlyOrders,cartons,returnRatePct,rates]
  );

  const quoteHref=useMemo(
    ()=>buildSavingsQuoteHref({platforms,monthlyOrders,cartons,returnRatePct},result),
    [platforms,monthlyOrders,cartons,returnRatePct,result]
  );

  function togglePlatform(id:PlatformId) {
    setPlatforms(cur=>{
      if(cur.includes(id)){
        return cur.length>1?cur.filter(p=>p!==id):cur;
      }
      return [...cur,id];
    });
  }

  return <ScrollScaleFrame><section className={'sf-calc-section'+(compact?' is-compact':'')} aria-labelledby={headingId}>
    <div className="sf-section-head">
      <div>
        <span className="kicker">3PL ROI Estimator</span>
        <MaskedHeadline as="h2" id={headingId}>Calculate your monthly time &amp; warehouse savings</MaskedHeadline>
        <p className="sf-lead">Compare running a leased godown and in-house packing crew against ZYNTEK pay-per-slot storage and automated fulfillment.</p>
      </div>
    </div>

    <AnimatedCardGrid className="sf-calc-grid" disableParallax>
      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-calc-inputs">
        <div className="sf-calc-group">
          <span className="sf-calc-label">Active selling channels</span>
          <div className="sf-chip-group" role="group" aria-label="Select marketplace platforms">
            {STOREFRONT_PLATFORMS.map(platform=>{
              const active=platforms.includes(platform);
              return <button
                key={platform}
                type="button"
                aria-pressed={active}
                className={'sf-filter-chip'+(active?' is-active':'')}
                onClick={()=>togglePlatform(platform)}
              >
                {platform}
              </button>;
            })}
          </div>
        </div>

        <div className="sf-slider-field">
          <div className="sf-slider-head">
            <label htmlFor={headingId+'-orders'}>Monthly orders dispatched</label>
            <input
              type="number"
              min={100}
              max={25000}
              step={50}
              value={monthlyOrders}
              aria-label="Monthly orders numeric input"
              className="sf-num-input tabular-nums"
              onChange={e=>setMonthlyOrders(Math.max(100,Math.min(25000,Number(e.target.value)||100)))}
            />
          </div>
          <input
            id={headingId+'-orders'}
            type="range"
            min={100}
            max={25000}
            step={50}
            value={monthlyOrders}
            onChange={e=>setMonthlyOrders(Number(e.target.value))}
          />
          <div className="sf-slider-ticks tabular-nums"><span>100</span><span>5,000</span><span>15,000</span><span>25,000+</span></div>
        </div>

        <div className="sf-slider-field">
          <div className="sf-slider-head">
            <label htmlFor={headingId+'-cartons'}>Cartons / pallet equivalents stored</label>
            <input
              type="number"
              min={10}
              max={2000}
              step={10}
              value={cartons}
              aria-label="Cartons stored numeric input"
              className="sf-num-input tabular-nums"
              onChange={e=>setCartons(Math.max(10,Math.min(2000,Number(e.target.value)||10)))}
            />
          </div>
          <input
            id={headingId+'-cartons'}
            type="range"
            min={10}
            max={2000}
            step={10}
            value={cartons}
            onChange={e=>setCartons(Number(e.target.value))}
          />
          <div className="sf-slider-ticks tabular-nums"><span>10</span><span>500</span><span>1,200</span><span>2,000</span></div>
        </div>

        <div className="sf-slider-field">
          <div className="sf-slider-head">
            <label htmlFor={headingId+'-returns'}>Average return / RTO rate (%)</label>
            <input
              type="number"
              min={2}
              max={30}
              step={1}
              value={returnRatePct}
              aria-label="Average return rate percentage input"
              className="sf-num-input tabular-nums"
              onChange={e=>setReturnRatePct(Math.max(2,Math.min(30,Number(e.target.value)||2)))}
            />
          </div>
          <input
            id={headingId+'-returns'}
            type="range"
            min={2}
            max={30}
            step={1}
            value={returnRatePct}
            onChange={e=>setReturnRatePct(Number(e.target.value))}
          />
          <div className="sf-slider-ticks tabular-nums"><span>2%</span><span>10%</span><span>20%</span><span>30%</span></div>
        </div>

        <div className="sf-preset-row">
          <span className="muted"><RotateCcw size={13} aria-hidden="true"/> Quick presets:</span>
          <button type="button" className="button secondary small" onClick={()=>{setMonthlyOrders(450);setCartons(45);setReturnRatePct(8);}}>Growing Brand</button>
          <button type="button" className="button secondary small" onClick={()=>{setMonthlyOrders(3200);setCartons(280);setReturnRatePct(14);}}>Multi-Channel Scale</button>
          <button type="button" className="button secondary small" onClick={()=>{setMonthlyOrders(12000);setCartons(950);setReturnRatePct(11);}}>Enterprise Festive</button>
        </div>
      </AnimatedCard>

      <AnimatedCard
        as="aside"
        interactive={false}
        disableParallax
        className="panel layer-stack sf-calc-output"
        aria-live="polite"
      >
        <div className="sf-calc-output-head">
          <span className="kicker"><Calculator size={13} aria-hidden="true"/> Estimated Monthly Impact</span>
          <span className="sf-savings-badge tabular-nums">Save ~<RollingNumber value={result.savingsPct} suffix="%"/></span>
        </div>

        <div className="sf-calc-hero-figures">
          <div>
            <span>Estimated Monthly Savings</span>
            <strong className="sf-big-currency tabular-nums"><RollingNumber value={result.monthlySavingsInr} prefix="₹"/></strong>
          </div>
          <div>
            <span>Annual Savings Potential</span>
            <strong className="tabular-nums"><RollingNumber value={result.annualSavingsInr} prefix="₹"/></strong>
          </div>
        </div>

        <div className="sf-calc-stat-strip">
          <div>
            <Clock size={16} aria-hidden="true"/>
            <div>
              <strong className="tabular-nums"><RollingNumber value={result.hoursSavedPerWeek}/> hrs / wk</strong>
              <span>Founder &amp; team time freed</span>
            </div>
          </div>
          <div>
            <Package size={16} aria-hidden="true"/>
            <div>
              <strong className="tabular-nums"><RollingNumber value={Math.max(1,Math.ceil(result.cartons/20))}/> rack bays</strong>
              <span>Pay-per-slot footprint</span>
            </div>
          </div>
        </div>

        <dl className="sf-cost-compare tabular-nums">
          <div>
            <dt>Private Godown + Packing Crew + RTO Waste</dt>
            <dd><RollingNumber value={result.selfManagedMonthlyInr} prefix="₹"/> / mo</dd>
          </div>
          <div className="is-zyntek-row">
            <dt><Sparkles size={14} aria-hidden="true"/> Estimated ZYNTEK Total (Slots + Dispatch)</dt>
            <dd><RollingNumber value={result.zyntekMonthlyInr} prefix="₹"/> / mo</dd>
          </div>
        </dl>

        <p className="sf-calc-footnote">
          <IndianRupee size={12} aria-hidden="true"/> Indicative monthly comparison based on regional 3PL benchmarks; exact rates lock transparently at checkout.
        </p>

        <MagneticButton>
          <Link href={quoteHref} className="button">
            Get Custom Quote with These Numbers <ArrowRight size={16}/>
          </Link>
        </MagneticButton>
      </AnimatedCard>
    </AnimatedCardGrid>
  </section></ScrollScaleFrame>;
}
