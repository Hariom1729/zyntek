'use client';
import {useEffect,useRef,useState} from 'react';
import {AnimatePresence,motion,useReducedMotion} from 'framer-motion';
import {Box,CheckCircle2,PackageCheck,QrCode,RefreshCw,Truck} from 'lucide-react';
import {WALKTHROUGH_STAGE_MEDIA} from '@/lib/media-manifest';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {CurtainImage,MaskedHeadline,RevealSection,RollingNumber} from './motion-primitives';

type WalkthroughStep={
  id:string;
  num:string;
  title:string;
  headline:string;
  description:string;
  image:string;
  alt:string;
  metrics:Array<{label:string;value:string}>;
  icon:'intake'|'qc'|'bay'|'sync'|'dispatch';
};

export const WALKTHROUGH_STEPS:WalkthroughStep[]=[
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
];

function StepIcon({icon}:{icon:WalkthroughStep['icon']}) {
  if(icon==='intake')return <QrCode size={18}/>;
  if(icon==='qc')return <CheckCircle2 size={18}/>;
  if(icon==='bay')return <Box size={18}/>;
  if(icon==='sync')return <RefreshCw size={18}/>;
  return <Truck size={18}/>;
}

export function FulfillmentWalkthrough({steps}:{steps?:readonly WalkthroughStep[]}={}) {
  const activeSteps=steps&&steps.length?steps:WALKTHROUGH_STEPS;
  const [activeIdx,setActiveIdx]=useState(0);
  const reduce=useReducedMotion();
  const refs=useRef<Array<HTMLButtonElement|null>>([]);

  useEffect(()=>{
    if(reduce||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(entry.isIntersecting){
          const idx=Number((entry.target as HTMLElement).dataset.stepIndex);
          if(Number.isInteger(idx))setActiveIdx(idx);
        }
      }
    },{rootMargin:'-30% 0px -45% 0px',threshold:0.2});
    for(const el of refs.current)if(el)observer.observe(el);
    return()=>observer.disconnect();
  },[reduce]);

  const current=activeSteps[activeIdx]??activeSteps[0];
  const stepTotal=String(activeSteps.length).padStart(2,'0');

  return <section className="shell section walkthrough-band" id="how-it-works" aria-labelledby="walkthrough-title">
    <RevealSection className="section-head">
      <div className="section-head-copy">
        <span className="kicker">How fulfillment works</span>
        <MaskedHeadline as="h2" id="walkthrough-title">From dock intake to same-day dispatch.</MaskedHeadline>
        <p className="section-lead">Follow every carton across ZYNTEK’s verified warehouse pipeline.</p>
      </div>
    </RevealSection>

    <div className="walkthrough-layout">
      <AnimatedCardGrid className="walkthrough-steps" disableParallax role="tablist" aria-label="Fulfillment stages">
        {activeSteps.map((step,idx)=>{
          const active=idx===activeIdx;
          return <AnimatedCard key={step.id} as="div" interactive={false} disableParallax className="walkthrough-step-slot">
            <button ref={el=>{refs.current[idx]=el;}}
              type="button" role="tab" aria-selected={active} data-step-index={idx}
              className={'walkthrough-step-card layer-interactive'+(active?' is-active':'')}
              onClick={()=>setActiveIdx(idx)}>
              <span className="walkthrough-step-num">{step.num}</span>
              <div className="walkthrough-step-copy">
                <div className="walkthrough-step-head">
                  <span className="walkthrough-step-icon" aria-hidden="true"><StepIcon icon={step.icon}/></span>
                  <strong>{step.title}</strong>
                </div>
                <p>{step.description}</p>
              </div>
            </button>
          </AnimatedCard>;
        })}
      </AnimatedCardGrid>

      <div className="walkthrough-stage-sticky">
        <AnimatedCard as="div" interactive={false} scrollDepth className="walkthrough-stage-frame panel">
          <AnimatePresence mode="wait">
            <motion.div key={current.id} className="walkthrough-stage-inner"
              initial={reduce?false:{opacity:0,y:10}}
              animate={{opacity:1,y:0}}
              exit={reduce?{opacity:0}:{opacity:0,y:-8}}
              transition={{duration:reduce?.05:.26}}>
              <CurtainImage
                className="walkthrough-visual-wrap"
                aspectRatio="16 / 10"
                immediate
                overlay={<span className="walkthrough-stage-badge"><PackageCheck size={14} aria-hidden="true"/> Step {current.num} / {stepTotal}</span>}
              >
                <img src={current.image} alt={current.alt}/>
              </CurtainImage>
              <div className="walkthrough-stage-caption">
                <span className="kicker">{current.title}</span>
                <h3>{current.headline}</h3>
                <div className="walkthrough-metrics">
                  {current.metrics.map(m=><div key={m.label}><span>{m.label}</span><strong><RollingNumber value={m.value}/></strong></div>)}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </AnimatedCard>
      </div>
    </div>
  </section>;
}
