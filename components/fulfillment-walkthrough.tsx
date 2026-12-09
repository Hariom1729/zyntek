'use client';
import {useEffect,useRef,useState} from 'react';
import {AnimatePresence,motion,useReducedMotion} from 'framer-motion';
import {Box,CheckCircle2,PackageCheck,QrCode,RefreshCw,Truck} from 'lucide-react';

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

const WALKTHROUGH_STEPS:WalkthroughStep[]=[
  {
    id:'intake',
    num:'01',
    title:'Inbound & Intake',
    headline:'Verified loading dock check-in.',
    description:'Every inbound ASN arrives at its scheduled Dock 1–4 window with a signed QR gate pass for rapid gate authorization and carton count verification.',
    image:'/photography/home-showcase/inbound-scan.webp',
    alt:'Warehouse specialist scanning incoming inventory cartons with a handheld barcode terminal',
    metrics:[{label:'Dock turnaround',value:'< 18 min'},{label:'ASN verify',value:'100% QR'}],
    icon:'intake',
  },
  {
    id:'qc',
    num:'02',
    title:'Quality Check & Barcoding',
    headline:'Batch, expiry & SKU-level grading.',
    description:'Items are unboxed, inspected for transit damage, assigned batch codes and expiry tags, and labeled with GST-ready warehouse barcodes.',
    image:'/photography/hero-3d/packing-station-3d.webp',
    alt:'Dedicated steel inspection and barcode labeling workstation',
    metrics:[{label:'Scan accuracy',value:'99.94%'},{label:'Grading SLA',value:'< 4 hrs'}],
    icon:'qc',
  },
  {
    id:'bay',
    num:'03',
    title:'Smart Bay Storage',
    headline:'Exact Zone, Aisle, Rack & Bay putaway.',
    description:'Stock is slotted into your reserved 3D-mapped bays and atomically added to live bay inventory with automated low-stock and capacity monitoring.',
    image:'/photography/hero-3d/warehouse-aisle-3d.webp',
    alt:'High-bay pallet racking aisle organized by Zone, Rack, and Bay coordinates',
    metrics:[{label:'Bay telemetry',value:'Real-time'},{label:'Hold lock',value:'10:00 min'}],
    icon:'bay',
  },
  {
    id:'sync',
    num:'04',
    title:'Pick, Pack & Marketplace Sync',
    headline:'Synced across Amazon, Flipkart & D2C.',
    description:'As marketplace orders clear via webhook or CSV sync, stock deducts automatically from your bay pool and moves straight to FBA/FBF/B2C pack stations.',
    image:'/photography/home-showcase/order-packing.webp',
    alt:'Order packer sealing e-commerce parcels at a fulfillment desk',
    metrics:[{label:'Channels',value:'5+ live'},{label:'Inventory lag',value:'< 2 sec'}],
    icon:'sync',
  },
  {
    id:'dispatch',
    num:'05',
    title:'Same-Day Dispatch',
    headline:'Manifested carrier handoff & e-invoices.',
    description:'Sealed parcels route to outbound loading bays with automated courier manifests, SAC 996729 GST tax invoices, and full chain-of-custody logs.',
    image:'/photography/hero-3d/loading-dock-3d.webp',
    alt:'Line-haul box trucks staged at modern warehouse loading dock bays',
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

export function FulfillmentWalkthrough() {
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

  const current=WALKTHROUGH_STEPS[activeIdx]??WALKTHROUGH_STEPS[0];

  return <section className="shell section walkthrough-band" id="how-it-works" aria-labelledby="walkthrough-title">
    <div className="section-head">
      <div className="section-head-copy">
        <span className="kicker">How fulfillment works</span>
        <h2 id="walkthrough-title">From dock intake to same-day dispatch.</h2>
        <p className="section-lead">Follow every carton across ZYNTEK’s verified warehouse pipeline.</p>
      </div>
    </div>

    <div className="walkthrough-layout">
      <div className="walkthrough-steps" role="tablist" aria-label="Fulfillment stages">
        {WALKTHROUGH_STEPS.map((step,idx)=>{
          const active=idx===activeIdx;
          return <button key={step.id} ref={el=>{refs.current[idx]=el;}}
            type="button" role="tab" aria-selected={active} data-step-index={idx}
            className={'walkthrough-step-card'+(active?' is-active':'')}
            onClick={()=>setActiveIdx(idx)}>
            <span className="walkthrough-step-num">{step.num}</span>
            <div className="walkthrough-step-copy">
              <div className="walkthrough-step-head">
                <span className="walkthrough-step-icon" aria-hidden="true"><StepIcon icon={step.icon}/></span>
                <strong>{step.title}</strong>
              </div>
              <p>{step.description}</p>
            </div>
          </button>;
        })}
      </div>

      <div className="walkthrough-stage-sticky">
        <div className="walkthrough-stage-frame panel">
          <AnimatePresence mode="wait">
            <motion.div key={current.id} className="walkthrough-stage-inner"
              initial={reduce?false:{opacity:0,y:10}}
              animate={{opacity:1,y:0}}
              exit={reduce?{opacity:0}:{opacity:0,y:-8}}
              transition={{duration:reduce?.05:.26}}>
              <div className="walkthrough-visual-wrap">
                <img src={current.image} alt={current.alt}/>
                <span className="walkthrough-stage-badge"><PackageCheck size={14} aria-hidden="true"/> Step {current.num} / 05</span>
              </div>
              <div className="walkthrough-stage-caption">
                <span className="kicker">{current.title}</span>
                <h3>{current.headline}</h3>
                <div className="walkthrough-metrics">
                  {current.metrics.map(m=><div key={m.label}><span>{m.label}</span><strong>{m.value}</strong></div>)}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  </section>;
}
