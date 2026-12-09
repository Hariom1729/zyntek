'use client';
import {Suspense,useEffect,useRef,useState} from 'react';
import {usePathname,useSearchParams} from 'next/navigation';
import {useReducedMotion} from 'framer-motion';

function RouteProgressInner() {
  const pathname=usePathname();
  const searchParams=useSearchParams();
  const reduce=useReducedMotion();
  const [visible,setVisible]=useState(false);
  const [progress,setProgress]=useState(0);
  const timer=useRef<number|null>(null);
  const doneTimer=useRef<number|null>(null);

  const clearTimers=()=>{
    if(timer.current!==null){window.clearInterval(timer.current);timer.current=null;}
    if(doneTimer.current!==null){window.clearTimeout(doneTimer.current);doneTimer.current=null;}
  };

  useEffect(()=>{
    clearTimers();
    setProgress(100);
    doneTimer.current=window.setTimeout(()=>{
      setVisible(false);
      setProgress(0);
    },reduce?60:220);
    return clearTimers;
  },[pathname,searchParams,reduce]);

  useEffect(()=>{
    function onClick(event:MouseEvent) {
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const anchor=(event.target as HTMLElement|null)?.closest('a');
      if(!anchor)return;
      const href=anchor.getAttribute('href');
      if(!href||!href.startsWith('/')||href.startsWith('//')||anchor.target==='_blank'||anchor.hasAttribute('download'))return;
      if(href.startsWith('/api/'))return;
      const targetUrl=new URL(href,window.location.origin);
      if(targetUrl.pathname===window.location.pathname&&targetUrl.search===window.location.search)return;

      clearTimers();
      setVisible(true);
      setProgress(reduce?70:18);
      if(!reduce){
        timer.current=window.setInterval(()=>{
          setProgress(cur=>cur>=88?cur:Math.min(88,cur+(88-cur)*0.22));
        },140);
      }
    }
    document.addEventListener('click',onClick,true);
    return()=>{document.removeEventListener('click',onClick,true);clearTimers();};
  },[reduce]);

  if(!visible&&progress===0)return null;
  return <div className="route-progress-track" aria-hidden="true">
    <div className="route-progress-bar" style={{width:progress+'%',opacity:visible?1:0}}/>
  </div>;
}

export function RouteProgress() {
  return <Suspense fallback={null}><RouteProgressInner/></Suspense>;
}
