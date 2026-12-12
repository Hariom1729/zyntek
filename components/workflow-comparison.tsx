'use client';

import {useId,useState} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {AlertCircle,Building2,CheckCircle2,ShieldCheck,TrendingUp} from 'lucide-react';
import {WORKFLOW_COMPARISON_ROWS,type WorkflowComparisonRow} from '@/lib/storefront-tools';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {MaskedHeadline,useSafeReducedMotion} from './motion-primitives';

type WorkflowMode='zyntek'|'self';

export function WorkflowComparison({rows}:{rows?:readonly WorkflowComparisonRow[]}={}) {
  const activeRows=rows&&rows.length?rows:WORKFLOW_COMPARISON_ROWS;
  const [mode,setMode]=useState<WorkflowMode>('zyntek');
  const reduce=useSafeReducedMotion();
  const headingId=useId();

  return <section className="sf-workflow-compare" aria-labelledby={headingId}>
    <div className="sf-wc-head">
      <div>
        <span className="kicker">Operating Model Comparison</span>
        <MaskedHeadline as="h2" id={headingId}>Managing stock yourself vs. running on ZYNTEK</MaskedHeadline>
        <p className="sf-lead">Compare fixed lease overhead and ad-hoc packing against bay-level fulfillment across five operational dimensions.</p>
      </div>

      <div className="sf-wc-toggle" role="tablist" aria-label="Operating mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode==='self'}
          className={'sf-wc-tab'+(mode==='self'?' is-active':'')}
          onClick={()=>setMode('self')}
        >
          {mode==='self'&&!reduce&&(
            <motion.span layoutId="workflow-mode-pill" className="sf-wc-pill" transition={{type:'spring',stiffness:420,damping:32}}/>
          )}
          <span className="sf-wc-tab-label"><Building2 size={14} aria-hidden="true"/> Managing Stock Yourself</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode==='zyntek'}
          className={'sf-wc-tab'+(mode==='zyntek'?' is-active':'')}
          onClick={()=>setMode('zyntek')}
        >
          {mode==='zyntek'&&!reduce&&(
            <motion.span layoutId="workflow-mode-pill" className="sf-wc-pill" transition={{type:'spring',stiffness:420,damping:32}}/>
          )}
          <span className="sf-wc-tab-label"><ShieldCheck size={14} aria-hidden="true"/> Running on ZYNTEK</span>
        </button>
      </div>
    </div>

    <AnimatedCardGrid className="sf-wc-grid" disableParallax>
      {activeRows.map(row=>{
        const isZyntek=mode==='zyntek';
        return <AnimatedCard key={row.dimension} disableParallax className={'sf-wc-card'+(isZyntek?' is-zyntek':' is-self')}>
          <div className="sf-wc-card-top">
            <span className="kicker">{row.dimension}</span>
            <span className={'sf-wc-metric tabular-nums'+(isZyntek?' is-positive':'')}>
              {isZyntek?<CheckCircle2 size={13} aria-hidden="true"/>:<AlertCircle size={13} aria-hidden="true"/>}
              {isZyntek?row.zyntekMetric:row.selfMetric}
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={mode+':'+row.dimension}
              initial={reduce?false:{opacity:0,y:4}}
              animate={{opacity:1,y:0}}
              exit={reduce?undefined:{opacity:0,y:-3}}
              transition={{duration:0.16}}
              className="sf-wc-card-body"
            >
              <h3>{isZyntek?row.zyntekLabel:row.selfLabel}</h3>
              <p>{isZyntek?row.zyntekDetail:row.selfDetail}</p>
            </motion.div>
          </AnimatePresence>

          <div className="sf-wc-contrast-note">
            <TrendingUp size={13} aria-hidden="true"/>
            <span>
              {isZyntek
                ?<>vs. Self-managed: <strong className="tabular-nums">{row.selfMetric}</strong></>
                :<>With ZYNTEK: <strong className="tabular-nums">{row.zyntekMetric}</strong></>}
            </span>
          </div>
        </AnimatedCard>;
      })}
    </AnimatedCardGrid>
  </section>;
}
