'use client';

import {useEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {AnimatePresence,motion,useIsPresent} from 'framer-motion';
import {ArrowUpRight,ChevronLeft,ChevronRight,Layers3,PackageCheck,Pause,Play,ScanLine,Store,Truck,Warehouse} from 'lucide-react';
import {canAutoAdvance,SLIDE_INTERVAL_MS,wrapSlide} from '@/lib/slideshow-policy';
import type {HomepageSlide} from '@/lib/hero-media';

const icons={warehouse:Warehouse,inbound:ScanLine,packing:PackageCheck,marketplace:Store,storage:Layers3,dispatch:Truck};
const position=(index:number)=>String(index+1).padStart(2,'0');

function Slide({slide,index,count,hero,reducedMotion,priority,covered,onError}:{
  slide:HomepageSlide;index:number;count:number;hero:boolean;reducedMotion:boolean;priority:boolean;covered:boolean;
  onError:()=>void;
}) {
  const present=useIsPresent();
  const Icon=icons[slide.icon];
  const [useFallback,setUseFallback]=useState(false);
  const image=useFallback&&slide.fallback?slide.fallback:slide;
  return <motion.div className="photo-slide" role="group" aria-roledescription="slide"
    aria-label={(index+1)+' of '+count+': '+slide.title} aria-hidden={!present||covered||undefined}
    initial={reducedMotion?false:{opacity:0}} animate={{opacity:1,zIndex:1}}
    exit={reducedMotion?{zIndex:0}:{opacity:0,zIndex:0}} transition={{duration:reducedMotion?0:.32,ease:'easeOut'}}>
    <motion.div className="photo-slide-image"
      initial={reducedMotion?false:{scale:1.02}} animate={{scale:1}}
      transition={{duration:reducedMotion?0:.62,ease:'easeOut'}}>
      <picture>
        {!useFallback&&slide.mobileSrc&&<source media="(max-width: 680px)" srcSet={slide.mobileSrc}/>}
        <img src={image.src} alt={image.alt} loading={priority||index>0?'eager':'lazy'} fetchPriority={priority?'high':'auto'}
          width={1920} height={1080} decoding="async" draggable={false} onError={()=>{
            if(!useFallback&&slide.fallback)setUseFallback(true);else onError();
          }} style={{objectPosition:slide.objectPosition}}/>
      </picture>
    </motion.div>
    <div className="photo-slide-shade" aria-hidden="true"/>
    <div className="photo-slide-caption">
      {hero&&<span className="stage-icon"><Icon size={21} aria-hidden="true"/></span>}
      <div className="photo-slide-copy">
        <span className="photo-slide-eyebrow">{slide.eyebrow}</span>
        {hero?<strong className="photo-slide-title">{slide.title}</strong>:<h3 className="photo-slide-title">{slide.title}</h3>}
        <p>{slide.subtitle}</p>
        {slide.metricBadge&&<span className="photo-slide-metric">{slide.metricBadge}</span>}
        {!hero&&slide.cta&&<Link className="button small photo-slide-cta" href={slide.cta.href} tabIndex={present?undefined:-1}>
          {slide.cta.label} <ArrowUpRight size={15} aria-hidden="true"/>
        </Link>}
      </div>
    </div>
  </motion.div>;
}

export function HomepageSlideshow({slides,variant='gallery',active=true,covered=false,children}:{
  slides:readonly HomepageSlide[];variant?:'hero'|'gallery';active?:boolean;covered?:boolean;children?:ReactNode;
}) {
  const hero=variant==='hero';
  const root=useRef<HTMLDivElement>(null),thumbs=useRef<HTMLDivElement>(null);
  const touch=useRef<{x:number;y:number}|null>(null);
  const cache=useRef(new Map<string,Promise<boolean>>());
  const [selection,setSelection]=useState({index:0,manual:false,revision:0});
  const [current,setCurrent]=useState(0);
  const [playing,setPlaying]=useState(true);
  const [hovered,setHovered]=useState(false),[focused,setFocused]=useState(false);
  const [motionReduced,setMotionReduced]=useState(false);
  const [inView,setInView]=useState(false),[tabVisible,setTabVisible]=useState(false);
  const [announcement,setAnnouncement]=useState('');
  const [photoFailed,setPhotoFailed]=useState(false);
  const count=slides.length,slide=slides[current];

  useEffect(()=>{
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion=()=>setMotionReduced(media.matches);
    const updateVisibility=()=>setTabVisible(document.visibilityState==='visible');
    updateMotion();updateVisibility();
    media.addEventListener('change',updateMotion);
    document.addEventListener('visibilitychange',updateVisibility);
    const target=root.current;
    const observer=typeof IntersectionObserver==='undefined'?undefined:new IntersectionObserver(([entry])=>setInView(entry.isIntersecting),{threshold:.15});
    if(target&&observer)observer.observe(target);else setInView(true);
    return ()=>{
      observer?.disconnect();
      media.removeEventListener('change',updateMotion);
      document.removeEventListener('visibilitychange',updateVisibility);
    };
  },[]);

  function prepare(src:string) {
    const stored=cache.current.get(src);
    if(stored)return stored;
    const request=new Promise<boolean>(resolve=>{
      const img=new window.Image();
      img.onload=()=>{
        if(typeof img.decode==='function')void img.decode().catch(()=>{}).then(()=>resolve(true));
        else resolve(true);
      };
      img.onerror=()=>resolve(false);
      img.src=src;
    });
    cache.current.set(src,request);
    void request.then(loaded=>{if(!loaded)cache.current.delete(src);});
    return request;
  }

  useEffect(()=>{
    const requested=slides[selection.index];
    if(!requested||selection.index===current)return;
    let canceled=false;
    const source=requested.mobileSrc&&window.matchMedia('(max-width: 680px)').matches?requested.mobileSrc:requested.src;
    void prepare(source).then(loaded=>loaded||!!requested.fallback&&prepare(requested.fallback.src)).then(loaded=>{
      if(canceled)return;
      if(!loaded){
        setPlaying(false);
        setSelection(previous=>({index:current,manual:false,revision:previous.revision+1}));
        setAnnouncement('This image could not load. Select another slide.');
        return;
      }
      setPhotoFailed(false);setCurrent(selection.index);
      if(selection.manual)setAnnouncement('Slide '+(selection.index+1)+' of '+count+': '+requested.title);
    });
    return ()=>{canceled=true;};
  },[selection,slides,current,count]);

  useEffect(()=>{
    if(!active||!inView||!tabVisible||count<2)return;
    void prepare(slides[wrapSlide(current+1,count)].src);
  },[active,inView,tabVisible,slides,count,current]);

  const running=canAutoAdvance({
    playing,active,visible:inView&&tabVisible,reducedMotion:motionReduced,hovered,focused,
    loading:selection.index!==current||photoFailed,count,
  });
  useEffect(()=>{
    if(!running)return;
    const timer=window.setTimeout(()=>setSelection(previous=>({
      index:wrapSlide(previous.index+1,count),revision:previous.revision+1,manual:false,
    })),SLIDE_INTERVAL_MS);
    return ()=>window.clearTimeout(timer);
  },[running,selection.revision,count]);

  useEffect(()=>{
    const row=thumbs.current;
    const button=row?.children.item(current);
    if(!row||!button)return;
    const container=row.getBoundingClientRect(),item=button.getBoundingClientRect();
    const adjustment=item.left<container.left?item.left-container.left:item.right>container.right?item.right-container.right:0;
    if(adjustment)row.scrollTo({left:row.scrollLeft+adjustment,behavior:motionReduced?'instant':'smooth'});
  },[current,motionReduced]);

  if(!slide)return null;
  function select(index:number) {
    setSelection(previous=>({index:wrapSlide(index,count),revision:previous.revision+1,manual:true}));
    setAnnouncement('');
  }
  function move(step:number) {
    setSelection(previous=>({index:wrapSlide(previous.index+step,count),revision:previous.revision+1,manual:true}));
    setAnnouncement('');
  }
  const controls=active&&count>1&&<div className="photo-slideshow-controls" role="group" aria-label="Slideshow controls">
    <span className="photo-slide-counter" aria-hidden="true">{position(current)} <span>/</span> {position(count-1)}</span>
    {!motionReduced&&<button className="photo-control" type="button" aria-label={playing?'Pause slideshow':'Play slideshow'}
      title={playing?'Pause slideshow':'Play slideshow'} onClick={()=>setPlaying(value=>!value)}>
      {playing?<Pause size={17} aria-hidden="true"/>:<Play size={17} aria-hidden="true"/>}
    </button>}
    <button className="photo-control" type="button" aria-label="Previous slide" title="Previous slide" onClick={()=>move(-1)}>
      <ChevronLeft size={20} aria-hidden="true"/>
    </button>
    <button className="photo-control" type="button" aria-label="Next slide" title="Next slide" onClick={()=>move(1)}>
      <ChevronRight size={20} aria-hidden="true"/>
    </button>
  </div>;

  return <div ref={root} className={'homepage-slideshow '+(hero?'homepage-slideshow-hero':'homepage-slideshow-gallery')}
    role="region" aria-roledescription={active?'carousel':undefined} aria-label={hero?'Warehouse photo showcase':'Inside ZYNTEK slideshow'}
    tabIndex={active?0:undefined}
    onPointerEnter={event=>{if(event.pointerType!=='touch')setHovered(true);}}
    onPointerLeave={()=>setHovered(false)}
    onFocus={()=>setFocused(true)}
    onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setFocused(false);}}
    onKeyDown={event=>{
      if(!active||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
        event.preventDefault();move(event.key==='ArrowRight'?1:-1);
      }
    }}>
    <div className="photo-slideshow-stage"
      onTouchStart={event=>{
        if(!active||event.touches.length!==1){touch.current=null;return;}
        const point=event.touches[0];touch.current={x:point.clientX,y:point.clientY};
      }}
      onTouchCancel={()=>{touch.current=null;}}
      onTouchEnd={event=>{
        const start=touch.current;touch.current=null;
        if(!active||!start||event.touches.length||!event.changedTouches.length)return;
        const point=event.changedTouches[0];
        const dx=point.clientX-start.x,dy=point.clientY-start.y;
        if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3)move(dx<0?1:-1);
      }}>
      <div className="photo-slide-stack" data-covered={covered}>
        <AnimatePresence initial={false}>
          <Slide key={slide.id} slide={slide} index={current} count={count} hero={hero} reducedMotion={motionReduced}
            priority={hero&&current===0} covered={covered} onError={()=>setPhotoFailed(true)}/>
        </AnimatePresence>
      </div>
      {children}
      {hero&&controls}
      {hero&&active&&count>1&&<div className="photo-slide-indicators" role="group" aria-label="Choose a warehouse photo"
        style={{'--photo-cycle':SLIDE_INTERVAL_MS+'ms'} as CSSProperties}>
        {slides.map((item,index)=><button type="button" key={item.id} aria-label={'Show photo '+(index+1)+': '+item.title}
          aria-current={current===index?'true':undefined} onClick={()=>select(index)}>
          <span aria-hidden="true" className="photo-slide-indicator">
            {current===index&&running&&<span className="photo-slide-progress" key={selection.revision}/>}
          </span>
        </button>)}
      </div>}
    </div>
    {!hero&&<div className="photo-gallery-footer">
      <div className="photo-thumbnails" ref={thumbs} role="group" aria-label="Choose an operations photo">
        {slides.map((item,index)=><button type="button" key={item.id} aria-label={'Show photo '+(index+1)+': '+item.title}
          aria-current={current===index?'true':undefined} onClick={()=>select(index)}
          onPointerEnter={event=>{if(event.pointerType==='mouse'&&current!==index)void prepare(item.src);}}>
          <Image src={item.src} alt="" width={160} height={90} sizes="(max-width: 760px) 112px, 132px" draggable={false}
            style={{objectPosition:item.objectPosition}}/>
        </button>)}
      </div>
      <div className="photo-gallery-actions"><small>Illustrative photography</small>{controls}</div>
    </div>}
    <span className="sr-only" role="status">{photoFailed?'This image could not load. Select another slide.':announcement}</span>
  </div>;
}
