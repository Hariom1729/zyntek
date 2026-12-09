'use client';

import dynamic from 'next/dynamic';
import {useCallback,useEffect,useRef,useState} from 'react';
import {motion} from 'framer-motion';
import {Box,ImageIcon} from 'lucide-react';
import {canInitializeWarehouseWebGL,canLoadWarehouseScene} from '@/lib/warehouse-hero-policy';
import type {HomepageSlide} from '@/lib/hero-media';
import {HomepageSlideshow} from './homepage-slideshow';

function UnavailableScene({onUnavailable}:{onUnavailable:(value:boolean)=>void}) {
  useEffect(()=>{onUnavailable(true);},[onUnavailable]);
  return null;
}
const WarehouseScene=dynamic(()=>import('./warehouse-scene').catch(()=>({default:UnavailableScene})),{ssr:false});

type PerformanceHints=Navigator&{
  deviceMemory?:number;
  connection?:EventTarget&{saveData?:boolean;effectiveType?:string};
};

export function WarehouseHero({slides}:{slides:readonly HomepageSlide[]}) {
  const host=useRef<HTMLDivElement>(null);
  const [enabled,setEnabled]=useState(false);
  const [failed,setFailed]=useState(false);
  const [sceneRequested,setSceneRequested]=useState(false);
  const [sceneReady,setSceneReady]=useState(false);
  const markUnavailable=useCallback((value:boolean)=>setFailed(value),[]);
  const markReady=useCallback(()=>setSceneReady(true),[]);
  useEffect(()=>{
    const reduce=matchMedia('(prefers-reduced-motion: reduce)');
    const hints=navigator as PerformanceHints;
    const connection=hints.connection;
    let idle=0;
    let visible=false;
    let supported:boolean|undefined;
    const update=()=>{
      const allowed=canLoadWarehouseScene({
        reducedMotion:reduce.matches,saveData:connection?.saveData,connection:connection?.effectiveType,
        memory:Math.max(8,hints.deviceMemory??8),cores:Math.max(8,navigator.hardwareConcurrency||8),
      });
      if(!allowed){setEnabled(false);setSceneRequested(false);setSceneReady(false);return;}
      if(!visible||document.hidden||document.readyState!=='complete')return;
      if(supported===undefined){
        supported=canInitializeWarehouseWebGL(document.createElement('canvas'));
        if(!supported){
          for(const kind of ['webgl2','webgl'] as const){
            try{
              const ctx=document.createElement('canvas').getContext(kind) as WebGLRenderingContext|null;
              if(ctx){ctx.getExtension('WEBGL_lose_context')?.loseContext();supported=true;break;}
            }catch{}
          }
        }
      }
      if(supported)setEnabled(true);
    };
    const cancel=()=>typeof window.cancelIdleCallback==='function'?window.cancelIdleCallback(idle):window.clearTimeout(idle);
    const schedule=()=>{
      cancel();
      idle=typeof window.requestIdleCallback==='function'?window.requestIdleCallback(update,{timeout:1400}):window.setTimeout(update,240);
    };
    const observer=typeof IntersectionObserver==='undefined'?undefined:new IntersectionObserver(entries=>{
      visible=entries.some(entry=>entry.isIntersecting);
      if(visible)schedule();
    },{threshold:.1});
    if(host.current&&observer)observer.observe(host.current);else visible=true;
    if(document.readyState==='complete')schedule();
    window.addEventListener('load',schedule);
    document.addEventListener('visibilitychange',schedule);
    reduce.addEventListener('change',schedule);
    connection?.addEventListener('change',schedule);
    return ()=>{
      observer?.disconnect();
      cancel();
      window.removeEventListener('load',schedule);
      document.removeEventListener('visibilitychange',schedule);
      reduce.removeEventListener('change',schedule);
      connection?.removeEventListener('change',schedule);
    };
  },[]);
  const supported=enabled&&!failed;
  const showScene=supported&&sceneRequested;
  return <div className="hero-visual" ref={host}>
    <HomepageSlideshow slides={slides} variant="hero" active={!showScene} covered={showScene&&sceneReady}>
      {showScene&&<div className="warehouse-hero-layer">
        <WarehouseScene onUnavailable={markUnavailable} onReady={markReady}/>
        {!sceneReady&&<span className="warehouse-hero-loading" role="status">Preparing 3D warehouse preview…</span>}
      </div>}
      {supported&&<div className="warehouse-hero-toggle" role="group" aria-label="Warehouse showcase view">
        <button type="button" aria-label="Show warehouse photo" aria-pressed={!showScene} onClick={()=>setSceneRequested(false)}>
          {!showScene&&<motion.span layoutId="hero-view-pill" className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
          <span className="glide-label"><ImageIcon size={15} aria-hidden="true"/> Photo</span>
        </button>
        <button type="button" aria-label="Show 3D view" aria-pressed={showScene} onClick={()=>{
          if(!showScene){setSceneReady(false);setSceneRequested(true);}
        }}>
          {showScene&&<motion.span layoutId="hero-view-pill" className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
          <span className="glide-label"><Box size={15} aria-hidden="true"/> 3D view</span>
        </button>
      </div>}
    </HomepageSlideshow>
  </div>;
}
