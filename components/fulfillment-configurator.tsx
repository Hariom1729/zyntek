'use client';

import {useId,useMemo,useState} from 'react';
import {motion,useReducedMotion} from 'framer-motion';
import Link from 'next/link';
import {
  ArrowRight,
  Barcode,
  Box,
  Check,
  PackageCheck,
  RotateCcw,
  Shield,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  calculateFulfillmentBundle,
  FULFILLMENT_MODULES,
  type FulfillmentBundleOverrides,
  type FulfillmentModuleId,
} from '@/lib/storefront-tools';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {MagneticButton,MaskedHeadline,RollingNumber} from './motion-primitives';

const MODULE_ICONS:Record<FulfillmentModuleId,typeof Box>={
  'inbound-qc':PackageCheck,
  'barcode-fnsku':Barcode,
  'marketplace-prep':Tag,
  'branded-packaging':Box,
  'fragile-protection':Shield,
  'returns-qc':RotateCcw,
};

function inr(value:number) {
  return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(value);
}

export function FulfillmentConfigurator({config}:{config?:FulfillmentBundleOverrides}) {
  const modulesList=config?.modules?.length?config.modules:FULFILLMENT_MODULES;
  const [selected,setSelected]=useState<FulfillmentModuleId[]>(
    modulesList.filter(m=>m.defaultSelected).map(m=>m.id)
  );
  const [monthlyOrders,setMonthlyOrders]=useState(1200);
  const reduce=useReducedMotion();
  const headingId=useId();
  const volumeId=useId();

  const estimate=useMemo(
    ()=>calculateFulfillmentBundle(selected,monthlyOrders,config),
    [selected,monthlyOrders,config]
  );

  function toggleModule(id:FulfillmentModuleId) {
    setSelected(cur=>cur.includes(id)?cur.filter(x=>x!==id):[...cur,id]);
  }

  return <section className="sf-config-section" aria-labelledby={headingId}>
    <div className="sf-section-head">
      <div>
        <span className="kicker">Visual Fulfillment Bundle Builder</span>
        <MaskedHeadline as="h2" id={headingId}>Configure your warehouse &amp; dispatch workflow</MaskedHeadline>
        <p className="sf-lead">Select the exact inbound, marketplace prep, custom packaging, and returns modules your products require.</p>
      </div>
    </div>

    <div className="sf-config-layout">
      <AnimatedCardGrid className="sf-module-grid" disableParallax role="group" aria-label="Fulfillment service modules">
        {modulesList.map(mod=>{
          const isSelected=selected.includes(mod.id);
          const Icon=MODULE_ICONS[mod.id]??Box;
          return <AnimatedCard key={mod.id} as="div" disableParallax className="sf-module-card-slot" interactive={false}>
            <motion.button
              type="button"
              aria-pressed={isSelected}
              whileTap={reduce?undefined:{scale:0.99}}
              className={'sf-module-card layer-interactive'+(isSelected?' is-selected':'')}
              onClick={()=>toggleModule(mod.id)}
            >
              <div className="sf-module-top">
                <span className="sf-module-icon" aria-hidden="true"><Icon size={19}/></span>
                <span className="sf-module-rate tabular-nums">₹{mod.ratePerUnitInr} <small>{mod.unitLabel}</small></span>
                <span className={'sf-module-check'+(isSelected?' is-selected':'')} aria-hidden="true">
                  {isSelected&&<Check size={13} strokeWidth={3}/>}
                </span>
              </div>
              <h3>{mod.title}</h3>
              <p>{mod.description}</p>
            </motion.button>
          </AnimatedCard>;
        })}
      </AnimatedCardGrid>

      <AnimatedCard as="aside" interactive={false} disableParallax className="panel sf-bundle-summary layer-stack" aria-live="polite">
        <div className="sf-bundle-head">
          <span className="kicker"><Sparkles size={13} aria-hidden="true"/> Live Bundle Estimate</span>
          <strong>{estimate.selectedModules.length} of {modulesList.length} modules selected</strong>
        </div>

        <label htmlFor={volumeId} className="sf-bundle-vol">
          <span>Monthly order volume: <strong className="tabular-nums">{monthlyOrders.toLocaleString('en-IN')} orders</strong></span>
          <input
            id={volumeId}
            type="range"
            min={100}
            max={15000}
            step={100}
            value={monthlyOrders}
            onChange={e=>setMonthlyOrders(Number(e.target.value))}
          />
        </label>

        {estimate.selectedModules.length>0?(
          <ul className="sf-bundle-list">
            {estimate.selectedModules.map(m=>(
              <li key={m.id}>
                <span>{m.title}</span>
                <strong className="tabular-nums">₹{m.ratePerUnitInr}</strong>
              </li>
            ))}
          </ul>
        ):(
          <p className="muted" style={{fontSize:'.85rem'}}>Select one or more modules on the left to build your fulfillment bundle.</p>
        )}

        <dl className="sf-bundle-totals tabular-nums">
          <div>
            <dt>Per-order handling estimate</dt>
            <dd><RollingNumber value={Math.round(estimate.perOrderHandlingInr)} prefix="₹"/> / order</dd>
          </div>
          <div>
            <dt>Recommended storage tier</dt>
            <dd>{estimate.recommendedStorageTier}</dd>
          </div>
          <div>
            <dt>Estimated monthly fee</dt>
            <dd><RollingNumber value={estimate.estimatedMonthlyFeeInr} prefix="₹"/></dd>
          </div>
          <div>
            <dt>GST ({estimate.gstRatePct}%)</dt>
            <dd><RollingNumber value={estimate.gstAmountInr} prefix="₹"/></dd>
          </div>
          <div className="sf-bundle-grand">
            <dt>Total incl. GST</dt>
            <dd><RollingNumber value={estimate.totalWithGstInr} prefix="₹"/></dd>
          </div>
        </dl>

        <div className="sf-bundle-actions">
          <MagneticButton>
            <Link href={estimate.bookHref} className="button">
              Book Storage Slot <ArrowRight size={15}/>
            </Link>
          </MagneticButton>
          <Link href={estimate.lockBundleHref} className="button secondary">
            Lock This Bundle
          </Link>
        </div>
      </AnimatedCard>
    </div>
  </section>;
}
