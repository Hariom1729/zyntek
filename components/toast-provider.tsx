'use client';
import {createContext,useCallback,useContext,useEffect,useState,type ReactNode} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {useSafeReducedMotion} from './motion-primitives';
import {AlertCircle,CheckCircle2,Info,X} from 'lucide-react';

export type ToastPayload={
  id?:string;
  title:string;
  description?:string;
  tone?:'default'|'success'|'error';
  durationMs?:number;
  action?:{label:string;href:string};
};

type ActiveToast=Required<Pick<ToastPayload,'title'|'tone'|'durationMs'>> & Omit<ToastPayload,'title'|'tone'|'durationMs'> & {
  id:string;
};

type ToastContextValue={
  pushToast:(toast:ToastPayload)=>string;
  dismissToast:(id:string)=>void;
};

const TOAST_EVENT='zyntek-toast-push';
const ToastContext=createContext<ToastContextValue|null>(null);

/** Imperative helper callable from any client component without prop drilling. */
export function pushToast(toast:ToastPayload):string {
  const id=toast.id??`t-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
  if(typeof window!=='undefined'){
    window.dispatchEvent(new CustomEvent<ToastPayload>(TOAST_EVENT,{detail:{...toast,id}}));
  }
  return id;
}

export function useToast() {
  const ctx=useContext(ToastContext);
  return ctx??{pushToast,dismissToast:()=>{}};
}

export function ToastProvider({children}:{children:ReactNode}) {
  const [toasts,setToasts]=useState<ActiveToast[]>([]);
  const reduce=useSafeReducedMotion();

  const dismissToast=useCallback((id:string)=>{
    setToasts(cur=>cur.filter(t=>t.id!==id));
  },[]);

  const addToast=useCallback((payload:ToastPayload)=>{
    const id=payload.id??`t-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
    const next:ActiveToast={
      ...payload,
      id,
      tone:payload.tone??'default',
      durationMs:payload.durationMs??4500,
    };
    setToasts(cur=>[...cur.filter(t=>t.id!==id),next].slice(-4));
    if(next.durationMs>0){
      window.setTimeout(()=>{dismissToast(id);},next.durationMs);
    }
    return id;
  },[dismissToast]);

  useEffect(()=>{
    const handler=(event:Event)=>{
      const detail=(event as CustomEvent<ToastPayload>).detail;
      if(detail?.title)addToast(detail);
    };
    window.addEventListener(TOAST_EVENT,handler);
    return()=>window.removeEventListener(TOAST_EVENT,handler);
  },[addToast]);

  return <ToastContext.Provider value={{pushToast:addToast,dismissToast}}>
    {children}
    <div className="toast-viewport" role="region" aria-label="Notifications" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map(toast=>{
          const Icon=toast.tone==='success'?CheckCircle2:toast.tone==='error'?AlertCircle:Info;
          return <motion.div key={toast.id} layout
            className={'toast-card is-'+toast.tone}
            initial={reduce?false:{opacity:0,y:16,scale:.97}}
            animate={{opacity:1,y:0,scale:1}}
            exit={reduce?{opacity:0}:{opacity:0,y:8,scale:.97}}
            transition={{duration:reduce?.05:.2}}>
            <div className="toast-row">
              <span className="toast-icon" aria-hidden="true"><Icon size={16}/></span>
              <div className="toast-copy">
                <strong>{toast.title}</strong>
                {toast.description&&<p>{toast.description}</p>}
              </div>
              <button type="button" className="icon-btn toast-close" aria-label="Dismiss notification" onClick={()=>dismissToast(toast.id)}>
                <X size={14}/>
              </button>
            </div>
            {toast.action&&<div className="toast-actions">
              <a className="text-link" href={toast.action.href}>{toast.action.label}</a>
            </div>}
            {!reduce&&toast.durationMs>0&&<div className="toast-progress" aria-hidden="true">
              <motion.span initial={{scaleX:1}} animate={{scaleX:0}} transition={{duration:toast.durationMs/1000,ease:'linear'}}/>
            </div>}
          </motion.div>;
        })}
      </AnimatePresence>
    </div>
  </ToastContext.Provider>;
}
