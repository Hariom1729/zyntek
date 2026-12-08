'use client';

import dynamic from 'next/dynamic';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Box,ImageIcon,Warehouse} from 'lucide-react';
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
  const [paused,setPaused]=useState(false);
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
        memory:hints.deviceMemory,cores:navigator.hardwareConcurrency,
      });
      if(!allowed){setEnabled(false);setSceneReady(false);return;}
      if(!visible||document.hidden||document.readyState!=='complete')return;
      if(supported===undefined){
        supported=canInitializeWarehouseWebGL(document.createElement('canvas'));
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
  const showScene=supported&&!paused;
  return <div className="hero-visual" ref={host}>
    <HomepageSlideshow slides={slides} variant="hero" active={!showScene} covered={showScene&&sceneReady}>
      {showScene&&<div className="warehouse-hero-layer">
        <WarehouseScene onUnavailable={markUnavailable} onReady={markReady}/>
        {!sceneReady&&<span className="warehouse-hero-loading" role="status">Preparing 3D warehouse preview…</span>}
        {sceneReady&&<div className="photo-slide-caption warehouse-scene-caption">
          <span className="stage-icon"><Warehouse size={21} aria-hidden="true"/></span>
          <div className="photo-slide-copy"><span className="photo-slide-eyebrow">Warehouse &amp; fulfillment</span>
            <strong className="photo-slide-title">From inbound to dispatch.</strong></div>
        </div>}
      </div>}
      {supported&&<div className="warehouse-hero-toggle" role="group" aria-label="Warehouse showcase view">
        <button type="button" aria-label="Show warehouse photo" aria-pressed={!showScene} onClick={()=>setPaused(true)}>
          <ImageIcon size={15} aria-hidden="true"/> Photo
        </button>
        <button type="button" aria-label="Show 3D view" aria-pressed={showScene} onClick={()=>{
          if(paused){setSceneReady(false);setPaused(false);}
        }}>
          <Box size={15} aria-hidden="true"/> 3D view
        </button>
      </div>}
    </HomepageSlideshow>
  </div>;
}
