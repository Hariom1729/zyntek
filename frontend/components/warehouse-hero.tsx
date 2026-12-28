'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import {useCallback,useEffect,useRef,useState,type CSSProperties} from 'react';
import {m} from 'framer-motion';
import {ArrowUpRight,Box,CheckCircle2,ImageIcon,Layers3,ShieldCheck,Truck} from 'lucide-react';
import {canInitializeWarehouseWebGL,canLoadWarehouseScene} from '@frontend/lib/warehouse-hero-policy';
import type {HomepageSlide} from '@shared/hero-media';
import {HomepageSlideshow} from './homepage-slideshow';
import {useSafeReducedMotion} from './motion-primitives';
import {HeroPlatformsStrip} from './platform-logos';

const PILLAR_ICONS=[ShieldCheck,Layers3,Truck] as const;
const TEXT_EASE=[0.22,1,0.36,1] as const;

function UnavailableScene({onUnavailable}:{onUnavailable:(value:boolean)=>void}) {
  useEffect(()=>{onUnavailable(true);},[onUnavailable]);
  return null;
}
const WarehouseScene=dynamic(()=>import('./warehouse-scene').catch(()=>({default:UnavailableScene})),{ssr:false});

type PerformanceHints=Navigator&{
  deviceMemory?:number;
  connection?:EventTarget&{saveData?:boolean;effectiveType?:string};
};

function renderHeadlineWithAccent(title:string,accent?:string) {
  const cleanAccent=accent?.trim();
  if(!cleanAccent)return title;
  const idx=title.lastIndexOf(cleanAccent);
  if(idx<=0)return title;
  const before=title.slice(0,idx);
  const matched=title.slice(idx);
  return <>{before}<span className="hero-split-title-accent">{matched}</span></>;
}

export function WarehouseHero({slides}:{slides:readonly HomepageSlide[]}) {
  const host=useRef<HTMLDivElement>(null);
  const reduceMotion=useSafeReducedMotion();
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
    <HomepageSlideshow
      slides={slides}
      variant="hero"
      active={!showScene}
      covered={showScene&&sceneReady}
      renderHeroOverlay={({slide,index,count,playing,running,cycleMs,select})=>(
        <div className="hero-overlay-layer">
          <div className="hero-overlay-scrim" aria-hidden="true"/>
          <div className="hero-overlay-shell">
            <div className="hero-overlay-main">
              <div key={slide.id} className="hero-overlay-copy">
                {slide.eyebrow&&<m.p
                  className="hero-overlay-eyebrow"
                  initial={reduceMotion?false:{opacity:0,x:-24}}
                  animate={{opacity:1,x:0}}
                  transition={reduceMotion?{duration:0}:{duration:.36,ease:TEXT_EASE}}
                >
                  {slide.eyebrow}
                </m.p>}
                <m.h1
                  className="hero-overlay-title"
                  initial={reduceMotion?false:{opacity:0,y:24,clipPath:'inset(0% 0% 100% 0%)'}}
                  animate={{opacity:1,y:0,clipPath:'inset(0% 0% 0% 0%)'}}
                  transition={reduceMotion?{duration:0}:{duration:.44,delay:.03,ease:TEXT_EASE}}
                >
                  {renderHeadlineWithAccent(slide.title,slide.titleAccent)}
                </m.h1>
                {slide.subtitle&&<m.p
                  className="hero-overlay-subtitle"
                  initial={reduceMotion?false:{opacity:0,y:16}}
                  animate={{opacity:1,y:0}}
                  transition={reduceMotion?{duration:0}:{duration:.38,delay:.08,ease:TEXT_EASE}}
                >
                  {slide.subtitle}
                </m.p>}
                <m.div
                  className="hero-overlay-actions"
                  initial={reduceMotion?false:{opacity:0,y:12}}
                  animate={{opacity:1,y:0}}
                  transition={reduceMotion?{duration:0}:{duration:.34,delay:.13,ease:TEXT_EASE}}
                >
                  <Link className="button" href={slide.cta?.href??'/marketplace-management'}>
                    {slide.cta?.label??'Explore Marketplace Ops'} <ArrowUpRight size={16} aria-hidden="true"/>
                  </Link>
                  <Link className="button secondary hero-overlay-secondary" href={slide.secondaryCta?.href??'/contact'}>
                    {slide.secondaryCta?.label??'Talk to an Expert'}
                  </Link>
                </m.div>
              </div>

              {!!slide.highlights?.length&&(
                <aside key={`${slide.id}-pillars`} className="hero-overlay-pillars" aria-label="Slide capability highlights">
                  <m.div
                    className="hero-overlay-pillars-head"
                    initial={reduceMotion?false:{opacity:0,x:24}}
                    animate={{opacity:1,x:0}}
                    transition={reduceMotion?{duration:0}:{duration:.36,delay:.05,ease:TEXT_EASE}}
                  >
                    <span>{slide.eyebrow||'Active Workflow'}</span>
                  </m.div>
                  <ul className="hero-overlay-pillar-list">
                    {slide.highlights.slice(0,3).map((point,pointIdx)=>{
                      const PillarIcon=PILLAR_ICONS[pointIdx%PILLAR_ICONS.length]??CheckCircle2;
                      return (
                        <m.li
                          key={point}
                          className="hero-overlay-pillar-card"
                          initial={reduceMotion?false:{opacity:0,x:28}}
                          animate={{opacity:1,x:0}}
                          transition={reduceMotion?{duration:0}:{duration:.38,delay:.09+pointIdx*0.06,ease:TEXT_EASE}}
                        >
                          <span className="hero-overlay-pillar-icon" aria-hidden="true">
                            <PillarIcon size={16}/>
                          </span>
                          <span className="hero-overlay-pillar-text">{point}</span>
                        </m.li>
                      );
                    })}
                  </ul>
                </aside>
              )}
            </div>

            <div className="hero-overlay-foot">
              <HeroPlatformsStrip slideId={slide.id} slideIndex={index} reduceMotion={reduceMotion}/>
              {count>1&&(
                <div className="hero-overlay-controls">
                  <div className="hero-overlay-dots" role="group" aria-label="Choose slide">
                    {slides.map((item,idx)=>{
                      const activeDot=idx===index;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-current={activeDot?'true':undefined}
                          aria-label={`Slide ${item.title}`}
                          onClick={()=>select(idx)}
                        >
                          <span className="hero-overlay-dot-track">
                            {activeDot&&running&&!reduceMotion&&(
                              <span
                                key={`${index}-${playing}`}
                                className="hero-overlay-dot-fill"
                                style={{'--hero-cycle':`${cycleMs}ms`} as CSSProperties}
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    >
      {showScene&&<div className="warehouse-hero-layer">
        <WarehouseScene onUnavailable={markUnavailable} onReady={markReady}/>
        {!sceneReady&&<span className="warehouse-hero-loading" role="status">Preparing 3D warehouse preview…</span>}
      </div>}
      {supported&&<div className="warehouse-hero-toggle" role="group" aria-label="Warehouse showcase view">
        <button type="button" aria-label="Show warehouse photo" aria-pressed={!showScene} onClick={()=>setSceneRequested(false)}>
          {!showScene&&<m.span layoutId="hero-view-pill" className="glide-pill" transition={{type:'spring',stiffness:400,damping:32}}/>}
          <span className="glide-label"><ImageIcon size={15} aria-hidden="true"/> Photo</span>
        </button>
        <button type="button" aria-label="Show 3D view" aria-pressed={showScene} onClick={()=>{
          if(!showScene){setSceneReady(false);setSceneRequested(true);}
        }}>
          {showScene&&<m.span layoutId="hero-view-pill" className="glide-pill" transition={{type:'spring',stiffness:400,damping:32}}/>}
          <span className="glide-label"><Box size={15} aria-hidden="true"/> 3D view</span>
        </button>
      </div>}
    </HomepageSlideshow>
  </div>;
}
