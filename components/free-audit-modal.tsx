'use client';
import {useCallback,useEffect,useState,type ReactNode} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {Clock3,X} from 'lucide-react';
import type {AuditMarketplace,AuditType} from '@/lib/free-audit-shared';
import {useSafeReducedMotion} from './motion-primitives';
import {FreeAuditForm} from './free-audit-widget';

export interface FreeAuditModalOptions {
  marketplaces?:AuditMarketplace[];
  auditType?:AuditType;
  heading?:string;
  subtitle?:string;
  sourcePage?:string;
}

const OPEN_FREE_AUDIT_EVENT='zyntek:open-free-audit';

/** Opens the 48-Hour Free Seller Audit modal ONLY on explicit user CTA click (never on page load). */
export function openFreeAuditModal(options:FreeAuditModalOptions={}) {
  if(typeof window==='undefined')return;
  window.dispatchEvent(new CustomEvent<FreeAuditModalOptions>(OPEN_FREE_AUDIT_EVENT,{detail:options}));
}

export function FreeAuditTriggerButton({
  options={},
  className='button secondary small',
  children,
}:{
  options?:FreeAuditModalOptions;
  className?:string;
  children:ReactNode;
}) {
  return <button type="button" className={className} onClick={()=>openFreeAuditModal(options)}>
    {children}
  </button>;
}

export function FreeAuditModalHost() {
  const [open,setOpen]=useState(false);
  const [options,setOptions]=useState<FreeAuditModalOptions>({});
  const reduce=useSafeReducedMotion();

  const close=useCallback(()=>setOpen(false),[]);

  useEffect(()=>{
    const handler=(event:Event)=>{
      const detail=(event as CustomEvent<FreeAuditModalOptions>).detail??{};
      setOptions(detail);
      setOpen(true);
    };
    window.addEventListener(OPEN_FREE_AUDIT_EVENT,handler);
    return ()=>window.removeEventListener(OPEN_FREE_AUDIT_EVENT,handler);
  },[]);

  useEffect(()=>{
    if(!open)return;
    const prevOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape')close();
    };
    window.addEventListener('keydown',onKey);
    return ()=>{
      document.body.style.overflow=prevOverflow;
      window.removeEventListener('keydown',onKey);
    };
  },[open,close]);

  return <AnimatePresence>
    {open&&<motion.div
      className="auth-modal-backdrop audit-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zyntek-free-audit-modal-title"
      initial={reduce?false:{opacity:0}}
      animate={{opacity:1}}
      exit={{opacity:0}}
      transition={{duration:reduce?0.05:0.18}}
      onClick={e=>{if(e.target===e.currentTarget)close();}}
    >
      <motion.div
        className="auth-modal-card audit-modal-card"
        initial={reduce?false:{opacity:0,y:16,scale:0.97}}
        animate={{opacity:1,y:0,scale:1}}
        exit={reduce?{opacity:0}:{opacity:0,y:10,scale:0.98}}
        transition={{duration:reduce?0.05:0.2}}
      >
        <div className="auth-modal-head">
          <div>
            <span className="kicker"><Clock3 size={12} aria-hidden="true"/> 48-Hour Seller Account Audit</span>
            <h2 id="zyntek-free-audit-modal-title">{options.heading||'Request Your Free 48-Hour Audit'}</h2>
            <p className="muted">{options.subtitle||'Pick your marketplaces and consultation language—our team returns a full fee, health, and growth action plan in 48 hours.'}</p>
          </div>
          <button type="button" className="icon-btn auth-modal-close" aria-label="Close audit modal" onClick={close}>
            <X size={18}/>
          </button>
        </div>

        <FreeAuditForm
          compact
          initialMarketplaces={options.marketplaces}
          initialAuditType={options.auditType}
          sourcePage={options.sourcePage}
          onSubmitted={()=>{
            window.setTimeout(()=>close(),900);
          }}
        />
      </motion.div>
    </motion.div>}
  </AnimatePresence>;
}
