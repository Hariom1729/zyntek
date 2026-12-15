'use client';

import {useEffect,useRef,useState} from 'react';
import {usePathname} from 'next/navigation';
import {ArrowUp} from 'lucide-react';
import {isPopupExcludedPath} from '@shared/crm-constants';

export function SiteScroll() {
  const pathname=usePathname()||'/';
  const progress=useRef<HTMLDivElement>(null);
  const [showTop,setShowTop]=useState(false);

  useEffect(()=>{
    let frame=0;
    const update=()=>{
      frame=0;
      const distance=Math.max(1,document.documentElement.scrollHeight-window.innerHeight);
      const fraction=Math.max(0,Math.min(1,window.scrollY/distance));
      if(progress.current)progress.current.style.transform=`scaleX(${fraction})`;
      setShowTop(window.scrollY>Math.max(420,window.innerHeight*.7));
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
    const observer=new ResizeObserver(schedule);
    observer.observe(document.body);
    update();
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule);
    return ()=>{
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll',schedule);
      window.removeEventListener('resize',schedule);
    };
  },[pathname]);

  return <>
    <div aria-hidden="true" className="reading-progress"><div ref={progress}/></div>
    {showTop&&!isPopupExcludedPath(pathname)&&<button type="button" className="site-back-top" aria-label="Back to top" onClick={()=>{
      window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      document.querySelector<HTMLElement>('.site-header .brand')?.focus({preventScroll:true});
    }}><ArrowUp size={19}/></button>}
  </>;
}
