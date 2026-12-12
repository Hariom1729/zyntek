'use client';
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {useSafeReducedMotion} from './motion-primitives';
import {AlertCircle,CheckCircle2,Info,X} from 'lucide-react';

export type ToastPayload={
  id?:string;
  title:string;
  description?:string;
  message?:string;
  tone?:'default'|'success'|'error';
  type?:'info'|'success'|'error'|'warning';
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
const TOAST_ALIAS_EVENT='zyntek:toast';
const ToastContext=createContext<ToastContextValue|null>(null);

function resolveTone(payload:ToastPayload):'default'|'success'|'error' {
  if(payload.tone)return payload.tone;
  if(payload.type==='success')return 'success';
  if(payload.type==='error')return 'error';
  return 'default';
}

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
  const timersRef=useRef<Map<string,number>>(new Map());
  const reduce=useSafeReducedMotion();

  const dismissToast=useCallback((id:string)=>{
    const timer=timersRef.current.get(id);
    if(timer!==undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts(cur=>cur.filter(t=>t.id!==id));
  },[]);

  const addToast=useCallback((payload:ToastPayload)=>{
    const id=payload.id??`t-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
    const next:ActiveToast={
      ...payload,
      id,
      description:payload.description??payload.message,
      tone:resolveTone(payload),
      durationMs:payload.durationMs??4800,
    };
    const existingTimer=timersRef.current.get(id);
    if(existingTimer!==undefined) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts(cur=>[...cur.filter(t=>t.id!==id),next].slice(-4));
    if(next.durationMs>0){
      const timer=window.setTimeout(()=>{
        timersRef.current.delete(id);
        setToasts(cur=>cur.filter(t=>t.id!==id));
      },next.durationMs);
      timersRef.current.set(id,timer);
    }
    return id;
  },[]);

  useEffect(()=>{
    const handler=(event:Event)=>{
      const detail=(event as CustomEvent<ToastPayload>).detail;
      if(detail?.title)addToast(detail);
    };
    window.addEventListener(TOAST_EVENT,handler);
    window.addEventListener(TOAST_ALIAS_EVENT,handler);
    return()=>{
      window.removeEventListener(TOAST_EVENT,handler);
      window.removeEventListener(TOAST_ALIAS_EVENT,handler);
      for(const timer of timersRef.current.values())window.clearTimeout(timer);
      timersRef.current.clear();
    };
  },[addToast]);

  // Pick up one-time auth redirect feedback (?auth=welcome or ?error=google_*) cleanly
  useEffect(()=>{
    if(typeof window==='undefined')return;
    const url=new URL(window.location.href);
    const authFlag=url.searchParams.get('auth');
    const errorFlag=url.searchParams.get('error');
    let handled=false;

    if(authFlag==='welcome') {
      handled=true;
      addToast({
        title:'Welcome to ZYNTEK',
        description:'Your account is verified and ready to explore.',
        tone:'success',
      });
      url.searchParams.delete('auth');
    } else if(errorFlag==='google_not_configured') {
      handled=true;
      addToast({
        title:'Google Sign-In not configured yet',
        description:'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env, or sign in instantly with Phone OTP.',
        tone:'default',
        durationMs:6000,
      });
      url.searchParams.delete('error');
    } else if(errorFlag==='google_cancelled') {
      handled=true;
      addToast({
        title:'Google Sign-In cancelled',
        description:'You can try again or verify quickly with your mobile number.',
        tone:'default',
      });
      url.searchParams.delete('error');
    } else if(errorFlag&&errorFlag.startsWith('google_')) {
      handled=true;
      addToast({
        title:'Google Sign-In could not be completed',
        description:'Please try again or continue with Phone OTP.',
        tone:'error',
      });
      url.searchParams.delete('error');
    }

    if(handled) {
      const cleanPath=url.pathname+(url.searchParams.toString()?`?${url.searchParams.toString()}`:'')+url.hash;
      window.history.replaceState({},'',cleanPath);
    }
  },[addToast]);

  return <ToastContext.Provider value={{pushToast:addToast,dismissToast}}>
    {children}
    <div className="toast-viewport" role="region" aria-label="Notifications" aria-live="polite" data-toast-viewport="true">
      <AnimatePresence initial={false}>
        {toasts.map(toast=>{
          const Icon=toast.tone==='success'?CheckCircle2:toast.tone==='error'?AlertCircle:Info;
          return <motion.div key={toast.id} layout
            className={'toast-card is-'+toast.tone}
            data-toast-tone={toast.tone}
            initial={reduce?false:{opacity:0,y:-12,scale:.97}}
            animate={{opacity:1,y:0,scale:1}}
            exit={reduce?{opacity:0}:{opacity:0,y:-8,scale:.97}}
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
