'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {motion,useReducedMotion,AnimatePresence} from 'framer-motion';
import {getImageProps} from 'next/image';
import {Box,ChevronLeft,ChevronRight,Layers3,PackageCheck,ScanLine,Truck,ZoomIn,X} from 'lucide-react';
import type {Visual} from '@/lib/visuals';
import type {HomepageSlide} from '@/lib/hero-media';
import {WarehouseHero} from './warehouse-hero';
import {AnimatedCard,AnimatedCardBadge,AnimatedCardGrid} from './animated-card';
import {ScrollScaleFrame} from './motion-primitives';
const ease=[.22,1,.36,1] as const;
export function ImageFrame({image,priority=false,eager=false,sizes='(max-width: 720px) 100vw, 50vw',className='',contain=false}:{
  image?:Visual;priority?:boolean;eager?:boolean;sizes?:string;className?:string;contain?:boolean;
}) {
  const [failed,setFailed]=useState<string[]>([]);
  const [loaded,setLoaded]=useState('');
  const photo=image&&!failed.includes(image.src)?image
    :image?.fallback&&!failed.includes(image.fallback.src)?image.fallback:undefined;
  if(!photo)return <span className={'image-placeholder '+className} role="img" aria-label="Photo unavailable"><Box size={29}/><span>Photo unavailable</span></span>;
  const local=photo.src.startsWith('/')&&!photo.src.startsWith('//')&&!photo.managed;
  const common={alt:photo.alt,fill:true,sizes};
  const desktop=local?getImageProps({...common,src:photo.src}).props:{src:photo.src,srcSet:undefined,sizes:undefined};
  const mobile=photo.mobile&&local?getImageProps({...common,src:photo.mobile}).props.srcSet:photo.mobile;
  return <>
    {priority&&<>
      {photo.mobile&&<link rel="preload" as="image" media="(max-width: 680px)" href={photo.mobile}
        imageSrcSet={local?mobile:undefined} imageSizes={local?sizes:undefined}/>}
      <link rel="preload" as="image" media={photo.mobile?'(width > 680px)':undefined} href={desktop.src}
        imageSrcSet={desktop.srcSet} imageSizes={desktop.sizes}/>
    </>}
    <picture key={photo.src} className={`image-picture image-frame ${loaded===photo.src?'is-loaded':''} ${contain?'image-contain':''} ${className}`}>
    {mobile&&<source media="(max-width: 680px)" srcSet={mobile} sizes={local?sizes:undefined}/>}
    <img src={desktop.src} srcSet={desktop.srcSet} sizes={desktop.sizes} alt={photo.alt}
      loading={priority||eager?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async"
      ref={element=>{if(element?.complete&&element.naturalWidth)setLoaded(photo.src);}}
      onLoad={()=>setLoaded(photo.src)}
      onError={()=>setFailed(previous=>previous.includes(photo.src)?previous:[...previous,photo.src])}/>
    </picture>
  </>;
}
export function ScrollReveal({children,className='',direction='up',delay=0}:{children:ReactNode;className?:string;direction?:'up'|'left'|'right';delay?:number}) {
  const reduce=useReducedMotion();
  return <motion.div className={className} initial={false} whileInView={reduce?undefined:{x:[direction==='left'?12:direction==='right'?-12:0,0],y:[direction==='up'?12:0,0],opacity:[.86,1]}} viewport={{once:true,amount:.16}} transition={{duration:.4,ease,delay}}>{children}</motion.div>;
}
export function PageTransition({children}:{children:ReactNode}) {
  const reduce=useReducedMotion();
  return <motion.div className="page-transition" initial={false} animate={reduce?undefined:{opacity:[.94,1]}} transition={{duration:.36,ease}}>{children}</motion.div>;
}
export function ImageReveal({image,className='',sizes}:{image:Visual;className?:string;sizes?:string}) {
  const reduce=useReducedMotion();
  return <figure className={'image-reveal '+className}>
    <motion.div className="image-reveal-inner" initial={false} whileInView={reduce?undefined:{opacity:[.94,1],y:[12,0]}}
      viewport={{once:true,amount:.25}} transition={{duration:.42,ease}}><ImageFrame image={image} sizes={sizes}/></motion.div>
    {image.caption&&<figcaption>{image.caption}</figcaption>}
  </figure>;
}
export function AnimatedHero({headline,slides}:{
  headline:string;description?:string;primary?:string;secondary?:string;slides:readonly HomepageSlide[];
}) {
  return <section className="cinematic-hero">
    <h1 className="sr-only">{headline}</h1>
    <ScrollScaleFrame variant="hero" className="hero-scroll-frame">
      <div className="hero-stage layer-stack">
        <WarehouseHero slides={slides}/>
      </div>
    </ScrollScaleFrame>
  </section>;
}
export function AnimatedCounter({value,format=(n:number)=>n.toLocaleString('en-IN')}:{value:number;format?:(value:number)=>string}) {
  const element=useRef<HTMLSpanElement>(null);
  const reduce=useReducedMotion();
  useEffect(()=>{
    const target=element.current;
    if(!target||reduce||value===0)return;
    let frame=0;
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(entry=>entry.isIntersecting))return;
      observer.disconnect();
      const start=performance.now();
      const tick=(now:number)=>{
        const progress=Math.min(1,(now-start)/680);
        target.textContent=format(Math.round(value*(1-(1-progress)**3)));
        if(progress<1)frame=requestAnimationFrame(tick);
      };
      frame=requestAnimationFrame(tick);
    },{threshold:.5});
    observer.observe(target);
    return ()=>{observer.disconnect();cancelAnimationFrame(frame);};
  },[value,format,reduce]);
  return <span ref={element}>{format(value)}</span>;
}
export function Workflow({steps}:{steps:{name:string;detail:string}[]}) {
  const icons=[ScanLine,Box,PackageCheck,Truck];
  return <AnimatedCardGrid as="ol" className="cinematic-workflow" disableParallax>{steps.map((step,index)=>{
    const Icon=icons[index%icons.length];
    return <AnimatedCard as="li" key={step.name} disableParallax><AnimatedCardBadge className="workflow-icon"><Icon size={20}/></AnimatedCardBadge><strong>{step.name}</strong>{step.detail&&<p>{step.detail}</p>}</AnimatedCard>;
  })}</AnimatedCardGrid>;
}
export function ImageGallery({images,product=false}:{images:Visual[];product?:boolean}) {
  const [index,setIndex]=useState(0),[zoom,setZoom]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const touchStartX=useRef<number|null>(null);
  const reduce=useReducedMotion();
  const image=images[index]??images[0];
  const move=(delta:number)=>setIndex(i=>(i+delta+images.length)%images.length);
  useEffect(()=>{
    const box=dialog.current;
    if(zoom&&box&&!box.open)box.showModal();
    if(!zoom&&box?.open)box.close();
  },[zoom]);
  useEffect(()=>{
    if(!zoom||images.length<=1)return;
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='ArrowRight'){e.preventDefault();move(1);}
      else if(e.key==='ArrowLeft'){e.preventDefault();move(-1);}
      else if(e.key==='Escape'){setZoom(false);}
    };
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[zoom,images.length]);
  return <figure
    className="product-gallery select-none"
    tabIndex={0}
    aria-label="Image gallery"
    onKeyDown={event=>{
      if(images.length>1&&['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();move(event.key==='ArrowRight'?1:-1);}
    }}
  >
    <div
      className={'gallery-stage'+(product?' product-gallery-stage':'')}
      onTouchStart={e=>{touchStartX.current=e.touches[0]?.clientX??null;}}
      onTouchEnd={e=>{
        if(touchStartX.current==null||images.length<=1)return;
        const delta=(e.changedTouches[0]?.clientX??touchStartX.current)-touchStartX.current;
        touchStartX.current=null;
        if(Math.abs(delta)>42)move(delta<0?1:-1);
      }}
    >
      <AnimatePresence initial={false} mode="sync">
        <motion.div
          key={image?.src??'photo-unavailable'}
          className="gallery-image"
          initial={reduce?false:{opacity:.15,scale:.99}}
          animate={{opacity:1,scale:1}}
          exit={{opacity:0}}
          transition={{duration:reduce?0:.26,ease:[0.22,1,0.36,1]}}
          onClick={()=>{if(image)setZoom(true);}}
          style={{cursor:image?'zoom-in':'default'}}
        >
          <ImageFrame image={image} sizes="(max-width: 720px) 100vw, 55vw"/>
        </motion.div>
      </AnimatePresence>
      {image?.caption&&<span className="gallery-view-badge">{image.caption}</span>}
      {image&&<button className="icon-btn gallery-zoom" type="button" aria-label="Enlarge image" onClick={()=>setZoom(true)}><ZoomIn size={19}/></button>}
      {images.length>1&&<div className="gallery-navigation">
        <button className="icon-btn" type="button" aria-label="Previous image" onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
        <span aria-live="polite" className="tabular-nums">{index+1} / {images.length}</span>
        <button className="icon-btn" type="button" aria-label="Next image" onClick={()=>move(1)}><ChevronRight size={18}/></button>
      </div>}
    </div>
    {image?.caption&&<figcaption>{image.caption}</figcaption>}
    {images.length>1&&<div className="gallery-thumbs" role="tablist" aria-label="Product photo thumbnails">{images.map((item,i)=><button key={item.src||i} type="button" className={index===i?'is-active':undefined} aria-label={'Show image '+(i+1)+': '+(item.caption||item.alt)} aria-pressed={index===i} onClick={()=>setIndex(i)}><ImageFrame image={item} sizes="84px"/></button>)}</div>}
    <dialog className="image-dialog" aria-label="Enlarged image" ref={dialog} onCancel={()=>setZoom(false)} onClick={e=>{if(e.target===dialog.current)setZoom(false);}}>
      <button autoFocus type="button" className="icon-btn image-dialog-close" onClick={()=>setZoom(false)} aria-label="Close enlarged image"><X size={20}/></button>
      {images.length>1&&<>
        <button type="button" className="icon-btn image-dialog-prev" onClick={()=>move(-1)} aria-label="Previous enlarged image"><ChevronLeft size={22}/></button>
        <button type="button" className="icon-btn image-dialog-next" onClick={()=>move(1)} aria-label="Next enlarged image"><ChevronRight size={22}/></button>
      </>}
      {zoom&&<div className="image-dialog-photo">
        <ImageFrame image={image} sizes="95vw" contain/>
        <div className="image-dialog-caption tabular-nums">
          <span>{image?.caption||image?.alt}</span>
          {images.length>1&&<span>{index+1} / {images.length}</span>}
        </div>
      </div>}
    </dialog>
  </figure>;
}
export function EmptyState({title,description,action,image}:{title:string;description?:string;action?:ReactNode;image?:Visual}) {
  return <AnimatedCard as="div" interactive={false} disableParallax className="premium-empty">{image&&<div className="empty-image"><ImageFrame image={image} sizes="180px"/></div>}<div><h3>{title}</h3>{description&&<p>{description}</p>}{action}</div></AnimatedCard>;
}

export function RelatedRail({children,label='Related products',className}: {children:ReactNode;label?:string;className?:string}) {
  const rail=useRef<HTMLDivElement>(null);
  const [ends,setEnds]=useState({start:true,end:true});
  const reduce=useReducedMotion();
  useEffect(()=>{
    const track=rail.current;
    if(!track)return;
    const update=()=>setEnds({start:track.scrollLeft<3,end:track.scrollLeft+track.clientWidth>=track.scrollWidth-3});
    const observer=new ResizeObserver(update);
    observer.observe(track);
    track.addEventListener('scroll',update,{passive:true});
    update();
    return ()=>{observer.disconnect();track.removeEventListener('scroll',update);};
  },[]);
  const scroll=(delta:number)=>{
    const container=rail.current;
    if(container)container.scrollBy({left:delta*Math.max(190,container.clientWidth/2),behavior:reduce?'instant':'smooth'});
  };
  return <div className={['related-rail',className].filter(Boolean).join(' ')}>{!(ends.start&&ends.end)&&<div className="rail-controls"><button className="icon-btn" type="button" aria-label={'Previous in '+label.toLowerCase()} disabled={ends.start} onClick={()=>scroll(-1)}><ChevronLeft size={18}/></button><button className="icon-btn" type="button" aria-label={'Next in '+label.toLowerCase()} disabled={ends.end} onClick={()=>scroll(1)}><ChevronRight size={18}/></button></div>}<div ref={rail} tabIndex={0} className="rail-track" aria-label={label}>{children}</div></div>;
}
