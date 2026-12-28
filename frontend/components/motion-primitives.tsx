'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import {
  m,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type Variants,
} from 'framer-motion';
import {PlatformBrandIcon} from './platform-logos';

export const ZYNTEK_EASE=[0.22,1,0.36,1] as const;

/**
 * Hydration-safe wrapper around Framer Motion's `useReducedMotion`.
 * Returns `false` on SSR and initial hydration pass so DOM structure and text nodes
 * never diverge (`React #418`), then reflects the user's `prefers-reduced-motion` setting.
 */
export function useSafeReducedMotion():boolean {
  const reduced=useReducedMotion();
  const [mounted,setMounted]=useState(false);
  useEffect(()=>{setMounted(true);},[]);
  return mounted&&Boolean(reduced);
}

function useDesktopFinePointer() {
  const [fine,setFine]=useState(false);
  useEffect(()=>{
    if(typeof window==='undefined')return;
    const mq=window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync=()=>setFine(mq.matches);
    sync();
    mq.addEventListener('change',sync);
    return()=>mq.removeEventListener('change',sync);
  },[]);
  return fine;
}

function useCompactViewport() {
  const [compact,setCompact]=useState(false);
  useEffect(()=>{
    if(typeof window==='undefined')return;
    const mq=window.matchMedia('(max-width: 767px)');
    const sync=()=>setCompact(mq.matches);
    sync();
    mq.addEventListener('change',sync);
    return()=>mq.removeEventListener('change',sync);
  },[]);
  return compact;
}

function useRevealInView<T extends Element>(
  ref:{current:T|null},
  options?:{immediate?:boolean;dep?:unknown;rootMargin?:string},
) {
  const immediate=Boolean(options?.immediate);
  const dep=options?.dep;
  const rootMargin=options?.rootMargin??'48px 0px 48px 0px';
  const [revealed,setRevealed]=useState(immediate);

  useEffect(()=>{
    if(immediate) {
      setRevealed(true);
      return;
    }
    if(revealed||typeof window==='undefined')return;

    const check=()=>{
      const node=ref.current;
      if(!node)return false;
      const rect=node.getBoundingClientRect();
      if((rect.width>0||rect.height>0)&&rect.top<window.innerHeight+80) {
        setRevealed(true);
        return true;
      }
      return false;
    };

    if(check())return;

    const el=ref.current;
    if(!el)return;

    let raf=0;
    const onScroll=()=>{
      if(raf)return;
      raf=window.requestAnimationFrame(()=>{
        raf=0;
        check();
      });
    };

    let observer:IntersectionObserver|null=null;
    if(typeof IntersectionObserver!=='undefined') {
      observer=new IntersectionObserver(entries=>{
        for(const entry of entries) {
          if(
            entry.isIntersecting||
            ((entry.boundingClientRect.width>0||entry.boundingClientRect.height>0)&&
              entry.boundingClientRect.top<window.innerHeight+80)
          ) {
            setRevealed(true);
            observer?.disconnect();
            break;
          }
        }
      },{threshold:0,rootMargin});
      observer.observe(el);
    }

    window.addEventListener('scroll',onScroll,{passive:true});
    window.addEventListener('resize',onScroll,{passive:true});

    return()=>{
      if(raf)window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll',onScroll);
      window.removeEventListener('resize',onScroll);
      observer?.disconnect();
    };
  },[immediate,ref,dep,revealed,rootMargin]);

  return revealed;
}

/* ============================================================================
   Existing Preserved Helpers
   ============================================================================ */

const gridVariants:Variants={
  hidden:{},
  visible:{
    transition:{
      staggerChildren:0.06,
      delayChildren:0.03,
    },
  },
};

const itemVariants:Variants={
  hidden:{opacity:0,y:16},
  visible:{
    opacity:1,
    y:0,
    transition:{duration:0.46,ease:ZYNTEK_EASE},
  },
};

export function RevealSection({
  children,
  className='',
  delay=0,
}:{
  children:ReactNode;
  className?:string;
  delay?:number;
}) {
  const ref=useRef<HTMLDivElement>(null);
  const reduce=useSafeReducedMotion();
  const revealed=useRevealInView(ref);
  if(reduce)return <div className={className}>{children}</div>;
  return <m.div
    ref={ref}
    className={className}
    initial={{opacity:0,y:18}}
    animate={revealed?{opacity:1,y:0}:{opacity:0,y:18}}
    transition={{duration:0.5,ease:ZYNTEK_EASE,delay}}
  >
    {children}
  </m.div>;
}

export function StaggerGrid({
  children,
  className='',
  ...rest
}:{
  children:ReactNode;
  className?:string;
}&HTMLAttributes<HTMLDivElement>) {
  const ref=useRef<HTMLDivElement>(null);
  const reduce=useSafeReducedMotion();
  const revealed=useRevealInView(ref);
  if(reduce)return <div className={className} {...rest}>{children}</div>;
  return <m.div
    ref={ref}
    className={className}
    variants={gridVariants}
    initial="hidden"
    animate={revealed?'visible':'hidden'}
    {...(rest as Record<string,unknown>)}
  >
    {children}
  </m.div>;
}

export function StaggerItem({
  children,
  className='',
}:{
  children:ReactNode;
  className?:string;
}) {
  const reduce=useSafeReducedMotion();
  if(reduce)return <div className={className}>{children}</div>;
  return <m.div className={className} variants={itemVariants}>
    {children}
  </m.div>;
}

export function InteractiveSheenController() {
  const reduce=useSafeReducedMotion();
  const fine=useDesktopFinePointer();

  useEffect(()=>{
    if(reduce||!fine||typeof window==='undefined')return;

    let frame=0;
    let pendingCard:HTMLElement|null=null;
    let clientX=0;
    let clientY=0;

    const flush=()=>{
      frame=0;
      if(!pendingCard)return;
      const rect=pendingCard.getBoundingClientRect();
      const x=`${Math.round(clientX-rect.left)}px`;
      const y=`${Math.round(clientY-rect.top)}px`;
      pendingCard.style.setProperty('--sheen-x',x);
      pendingCard.style.setProperty('--sheen-y',y);
      if(!pendingCard.closest('[data-spotlight-group="true"]')) {
        pendingCard.style.setProperty('--spot-x',x);
        pendingCard.style.setProperty('--spot-y',y);
      }
    };

    const onMove=(event:PointerEvent)=>{
      if(event.pointerType==='touch')return;
      const target=event.target instanceof Element?event.target.closest<HTMLElement>('.layer-interactive, [data-spotlight-card="true"]'):null;
      if(!target)return;
      pendingCard=target;
      clientX=event.clientX;
      clientY=event.clientY;
      if(!frame)frame=window.requestAnimationFrame(flush);
    };

    window.addEventListener('pointermove',onMove,{passive:true});
    return()=>{
      window.removeEventListener('pointermove',onMove);
      if(frame)window.cancelAnimationFrame(frame);
    };
  },[reduce,fine]);

  return null;
}

export function AnimatedStatValue({value,className=''}:{value:string;className?:string}) {
  return <RollingNumber value={value} className={className}/>;
}

/* ============================================================================
   1. <CurtainImage /> — Masked Curtain Image Reveals
   ============================================================================ */

export function CurtainImage({
  children,
  overlay,
  className='',
  aspectRatio='16 / 10',
  immediate=false,
  style,
  ...rest
}:{
  children:ReactNode;
  overlay?:ReactNode;
  className?:string;
  aspectRatio?:string;
  immediate?:boolean;
  style?:CSSProperties;
}&HTMLAttributes<HTMLDivElement>) {
  const frameRef=useRef<HTMLDivElement>(null);
  const reduce=useSafeReducedMotion();
  const revealed=useRevealInView(frameRef,{immediate});

  if(reduce) {
    return <div
      ref={frameRef}
      className={`curtain-media-frame ${className}`.trim()}
      style={{aspectRatio,...style}}
      {...rest}
    >
      <div className="curtain-media-mask">
        <div className="curtain-media-scale">
          <div className="curtain-media-zoom">{children}</div>
        </div>
      </div>
      {overlay}
    </div>;
  }

  return <div
    ref={frameRef}
    className={`curtain-media-frame ${className}`.trim()}
    style={{aspectRatio,...style}}
    {...rest}
  >
    <m.div
      className="curtain-media-mask"
      initial={{clipPath:'inset(0% 0% 100% 0%)'}}
      animate={revealed?{clipPath:'inset(0% 0% 0% 0%)'}:{clipPath:'inset(0% 0% 100% 0%)'}}
      transition={{duration:0.72,ease:ZYNTEK_EASE}}
    >
      <m.div
        className="curtain-media-scale"
        initial={{scale:1.12}}
        animate={revealed?{scale:1}:{scale:1.12}}
        transition={{duration:0.72,ease:ZYNTEK_EASE}}
      >
        <div className="curtain-media-zoom">{children}</div>
      </m.div>
    </m.div>
    {overlay}
  </div>;
}

/* ============================================================================
   2. <SpotlightCardGroup /> & <SpotlightCard /> — Hairline Spotlight + Spring Tilt
   ============================================================================ */

const SpotlightGroupContext=createContext<{inGroup:boolean;stagger:boolean}>({
  inGroup:false,
  stagger:true,
});

export function SpotlightCardGroup({
  children,
  className='',
  as='div',
  stagger=true,
  amount: _amount=0.12,
  ...rest
}:{
  children:ReactNode;
  className?:string;
  as?:'div'|'ul'|'ol';
  stagger?:boolean;
  amount?:number;
}&HTMLAttributes<HTMLElement>) {
  const groupRef=useRef<HTMLElement>(null);
  const frameRef=useRef(0);
  const pointerRef=useRef({x:0,y:0});
  const reduce=useSafeReducedMotion();
  const fine=useDesktopFinePointer();

  const flushSpotlight=useCallback(()=>{
    frameRef.current=0;
    const root=groupRef.current;
    if(!root)return;
    const {x,y}=pointerRef.current;
    const cards=root.querySelectorAll<HTMLElement>('[data-spotlight-card="true"]');
    for(const card of cards) {
      const rect=card.getBoundingClientRect();
      card.style.setProperty('--spot-x',`${Math.round(x-rect.left)}px`);
      card.style.setProperty('--spot-y',`${Math.round(y-rect.top)}px`);
      card.dataset.spotActive='true';
    }
  },[]);

  const onPointerMove=useCallback((event:React.PointerEvent<HTMLElement>)=>{
    if(reduce||!fine||event.pointerType==='touch')return;
    pointerRef.current={x:event.clientX,y:event.clientY};
    if(!frameRef.current)frameRef.current=window.requestAnimationFrame(flushSpotlight);
  },[reduce,fine,flushSpotlight]);

  const onPointerLeave=useCallback(()=>{
    if(frameRef.current) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current=0;
    }
    const root=groupRef.current;
    if(!root)return;
    const cards=root.querySelectorAll<HTMLElement>('[data-spotlight-card="true"]');
    for(const card of cards) {
      delete card.dataset.spotActive;
    }
  },[]);

  useEffect(()=>()=>{
    if(frameRef.current)window.cancelAnimationFrame(frameRef.current);
  },[]);

  const mergedClass=`spotlight-card-grid animated-card-grid ${className}`.trim();
  const Tag=as;

  return <SpotlightGroupContext.Provider value={{inGroup:true,stagger}}>
    <Tag
      ref={groupRef as never}
      data-spotlight-group="true"
      className={mergedClass}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      {...(rest as Record<string,unknown>)}
    >
      {children}
    </Tag>
  </SpotlightGroupContext.Provider>;
}

export function SpotlightCard({
  children,
  className='',
  as='article',
  tilt=true,
  interactive=true,
  layout=false,
  ...rest
}:{
  children:ReactNode;
  className?:string;
  as?:'article'|'div'|'li'|'section'|'aside';
  tilt?:boolean;
  interactive?:boolean;
  layout?:boolean;
}&HTMLAttributes<HTMLElement>) {
  const reduce=useSafeReducedMotion();
  const fine=useDesktopFinePointer();
  const groupCtx=useContext(SpotlightGroupContext);
  const cardRef=useRef<HTMLElement>(null);
  const [animating,setAnimating]=useState(false);
  const [colDelay,setColDelay]=useState(0);
  const immediateReveal=groupCtx.inGroup&&!groupCtx.stagger;
  const revealed=useRevealInView(cardRef,{immediate:immediateReveal});

  useEffect(()=>{
    if(!groupCtx.inGroup||!groupCtx.stagger)return;
    const el=cardRef.current;
    const parent=el?.parentElement;
    if(!el||!parent)return;
    const idx=Array.prototype.indexOf.call(parent.children,el);
    if(idx>=0)setColDelay((idx%4)*0.06);
  },[groupCtx.inGroup,groupCtx.stagger]);

  const rx=useMotionValue(0);
  const ry=useMotionValue(0);
  const springRx=useSpring(rx,{stiffness:260,damping:24});
  const springRy=useSpring(ry,{stiffness:260,damping:24});

  const canTilt=tilt&&interactive&&fine&&!reduce;

  const handlePointerMove=(event:React.PointerEvent<HTMLElement>)=>{
    if(!interactive||!fine||reduce||event.pointerType==='touch')return;
    const el=cardRef.current;
    if(!el)return;
    const rect=el.getBoundingClientRect();
    const px=event.clientX-rect.left;
    const py=event.clientY-rect.top;

    if(!groupCtx.inGroup) {
      el.style.setProperty('--spot-x',`${Math.round(px)}px`);
      el.style.setProperty('--spot-y',`${Math.round(py)}px`);
      el.dataset.spotActive='true';
    }
    if(canTilt&&rect.width>0&&rect.height>0) {
      const nx=(px/rect.width-0.5)*2;
      const ny=(py/rect.height-0.5)*2;
      ry.set(Number((nx*1.5).toFixed(2)));
      rx.set(Number((-ny*1.5).toFixed(2)));
    }
  };

  const handlePointerLeave=()=>{
    const el=cardRef.current;
    if(el&&!groupCtx.inGroup)delete el.dataset.spotActive;
    rx.set(0);
    ry.set(0);
  };

  const classes=[
    'spotlight-card',
    'animated-card',
    interactive?'layer-interactive':'',
    animating?'is-animating':'',
    className,
  ].filter(Boolean).join(' ');

  if(reduce) {
    const Tag=as;
    return <Tag
      data-spotlight-card="true"
      className={classes}
      {...(rest as Record<string,unknown>)}
    >
      {children}
    </Tag>;
  }

  const MotionTag=
    as==='li'?m.li
    :as==='div'?m.div
    :as==='section'?m.section
    :as==='aside'?m.aside
    :m.article;

  return <MotionTag
    ref={cardRef as never}
    layout={layout||undefined}
    data-spotlight-card="true"
    className={classes}
    initial={immediateReveal?false:{opacity:0,y:20,scale:0.985}}
    animate={revealed?{opacity:1,y:0,scale:1}:{opacity:0,y:20,scale:0.985}}
    transition={{duration:0.45,delay:colDelay,ease:ZYNTEK_EASE}}
    style={canTilt?{transformPerspective:1000,rotateX:springRx,rotateY:springRy}:undefined}
    onPointerMove={handlePointerMove}
    onPointerLeave={handlePointerLeave}
    onAnimationStart={()=>setAnimating(true)}
    onAnimationComplete={()=>setAnimating(false)}
    {...(rest as Record<string,unknown>)}
  >
    {children}
  </MotionTag>;
}

/* ============================================================================
   3. <ScrollScaleFrame /> — Scroll-Scrubbed Scale & Depth
   ============================================================================ */

export function ScrollScaleFrame({
  children,
  className='',
  variant='section',
}:{
  children:ReactNode;
  className?:string;
  variant?:'section'|'hero';
}) {
  const ref=useRef<HTMLDivElement>(null);
  const reduce=useSafeReducedMotion();
  const compact=useCompactViewport();

  const {scrollYProgress}=useScroll({
    target:ref,
    offset:variant==='hero'?['start start','end start']:['start end','center 65%'],
  });
  const smoothProgress=useSpring(scrollYProgress,{stiffness:150,damping:26,mass:0.25});

  const sectionScale=useTransform(smoothProgress,[0,1],[0.95,1]);
  const sectionY=useTransform(smoothProgress,[0,1],[28,0]);
  const sectionOpacity=useTransform(smoothProgress,[0,1],[0.85,1]);

  const heroScale=useTransform(smoothProgress,[0,1],[1,0.965]);
  const heroY=useTransform(smoothProgress,[0,1],[0,18]);
  const heroOpacity=useTransform(smoothProgress,[0,1],[1,0.92]);

  if(reduce||compact) {
    return <div ref={ref} className={`scroll-scale-frame ${className}`.trim()}>{children}</div>;
  }

  return <div ref={ref} className={`scroll-scale-frame ${className}`.trim()}>
    <m.div
      className="scroll-scale-inner"
      style={variant==='hero'
        ?{scale:heroScale,y:heroY,opacity:heroOpacity}
        :{scale:sectionScale,y:sectionY,opacity:sectionOpacity}}
    >
      {children}
    </m.div>
  </div>;
}

/* ============================================================================
   4. <MaskedHeadline /> & <RollingNumber />
   ============================================================================ */

export function MaskedHeadline({
  children,
  lines,
  as='h2',
  id,
  className='',
  immediate=false,
}:{
  children?:ReactNode;
  lines?:readonly string[];
  as?:'h1'|'h2'|'h3'|'p'|'div';
  id?:string;
  className?:string;
  immediate?:boolean;
}) {
  const headlineRef=useRef<HTMLElement>(null);
  const reduce=useSafeReducedMotion();
  const revealed=useRevealInView(headlineRef,{immediate});
  const Tag=as;

  if(reduce) {
    return <Tag id={id} className={`masked-headline ${className}`.trim()}>
      {lines?lines.map((line,i)=><span key={i} className="masked-headline-line">{line}</span>):children}
    </Tag>;
  }

  const segmentList:ReactNode[]=lines
    ?[...lines]
    :[children];

  return <Tag ref={headlineRef as never} id={id} className={`masked-headline ${className}`.trim()}>
    {segmentList.map((segment,idx)=><span key={idx} className="masked-headline-line">
      <m.span
        className="masked-headline-inner"
        initial={{y:'105%',opacity:0}}
        animate={revealed?{y:'0%',opacity:1}:{y:'105%',opacity:0}}
        transition={{duration:0.62,delay:idx*0.06,ease:ZYNTEK_EASE}}
      >
        {segment}
      </m.span>
    </span>)}
  </Tag>;
}

const DIGITS=['0','1','2','3','4','5','6','7','8','9'] as const;

function RollingDigit({digit,active}:{digit:number;active:boolean}) {
  const target=active?digit:0;
  return <span className="rolling-digit-slot" aria-hidden="true">
    <m.span
      className="rolling-digit-column"
      initial={false}
      animate={{y:`-${target*10}%`}}
      transition={{type:'spring',stiffness:140,damping:20}}
    >
      {DIGITS.map(d=><span key={d} className="rolling-digit-cell">{d}</span>)}
    </m.span>
  </span>;
}

export function RollingNumber({
  value,
  prefix='',
  suffix='',
  decimals=0,
  locale='en-IN',
  className='',
}:{
  value:number|string;
  prefix?:string;
  suffix?:string;
  decimals?:number;
  locale?:string;
  className?:string;
}) {
  const ref=useRef<HTMLSpanElement>(null);
  const reduce=useSafeReducedMotion();
  const [mounted,setMounted]=useState(false);
  useEffect(()=>{setMounted(true);},[]);

  const formatted=useMemo(()=>{
    if(typeof value==='number'&&Number.isFinite(value)) {
      const body=new Intl.NumberFormat(locale,{
        minimumFractionDigits:decimals,
        maximumFractionDigits:decimals,
      }).format(value);
      return `${prefix}${body}${suffix}`;
    }
    return `${prefix}${String(value)}${suffix}`;
  },[value,prefix,suffix,decimals,locale]);

  const revealed=useRevealInView(ref,{dep:formatted});
  const active=mounted&&revealed;

  const chars=useMemo(()=>{
    const arr=Array.from(formatted);
    let digitCounter=0;
    const totalDigits=arr.filter(ch=>ch>='0'&&ch<='9').length;
    return arr.map((ch,idx)=>{
      const isDigit=ch>='0'&&ch<='9';
      const rightIndex=isDigit?totalDigits-1-digitCounter++:-1;
      return {ch,isDigit,key:isDigit?`d-${rightIndex}`:`s-${idx}-${ch}`};
    });
  },[formatted]);

  if(reduce) {
    return <span className={`rolling-number tabular-nums ${className}`.trim()}>{formatted}</span>;
  }

  return <span ref={ref} className={`rolling-number tabular-nums ${className}`.trim()}>
    <span className="sr-only">{formatted}</span>
    <span className="rolling-number-visual" aria-hidden="true">
      {chars.map(token=>token.isDigit
        ?<RollingDigit key={token.key} digit={Number(token.ch)} active={active}/>
        :<span key={token.key} className="rolling-static-char">{token.ch}</span>)}
    </span>
  </span>;
}

/* ============================================================================
   5. <MagneticButton /> — Desktop Fine-Pointer Magnetic Pull
   ============================================================================ */

export function MagneticButton({
  children,
  className='',
  strength=4,
  disabled=false,
}:{
  children:ReactNode;
  className?:string;
  strength?:number;
  disabled?:boolean;
}) {
  const ref=useRef<HTMLSpanElement>(null);
  const reduce=useSafeReducedMotion();
  const fine=useDesktopFinePointer();

  const x=useMotionValue(0);
  const y=useMotionValue(0);
  const springX=useSpring(x,{stiffness:300,damping:20});
  const springY=useSpring(y,{stiffness:300,damping:20});

  const active=!reduce&&fine&&!disabled;

  const onPointerMove=(event:React.PointerEvent<HTMLSpanElement>)=>{
    if(!active||event.pointerType==='touch')return;
    const el=ref.current;
    if(!el)return;
    const rect=el.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const dx=((event.clientX-(rect.left+rect.width/2))/(rect.width/2))*strength;
    const dy=((event.clientY-(rect.top+rect.height/2))/(rect.height/2))*strength;
    x.set(Math.max(-strength,Math.min(strength,dx)));
    y.set(Math.max(-strength,Math.min(strength,dy)));
  };

  const onPointerLeave=()=>{
    x.set(0);
    y.set(0);
  };

  if(!active) {
    return <span className={`magnetic-button-wrap ${className}`.trim()}>{children}</span>;
  }

  return <m.span
    ref={ref}
    className={`magnetic-button-wrap ${className}`.trim()}
    style={{x:springX,y:springY}}
    onPointerMove={onPointerMove}
    onPointerLeave={onPointerLeave}
  >
    {children}
  </m.span>;
}

/* ============================================================================
   6. <PlatformMarquee /> — Infinite Monochrome Marketplace Strip
   ============================================================================ */

export function PlatformMarquee({
  platforms,
  label='Marketplace platforms',
  className='',
}:{
  platforms:readonly string[];
  label?:string;
  className?:string;
}) {
  const reduce=useSafeReducedMotion();
  const list=platforms.length?platforms:['Amazon','Flipkart','Meesho','Myntra','JioMart','All Online Platforms'];

  const renderTrack=(duplicate:boolean)=><ul
    className="platform-marquee-track"
    aria-hidden={duplicate||undefined}
  >
    {list.map((name,i)=><li
      key={`${duplicate?'dup':'main'}-${name}-${i}`}
      className="platform-marquee-item"
      tabIndex={duplicate?-1:0}
      aria-label={duplicate?undefined:name}
    >
      <PlatformBrandIcon name={name}/>
      <span>{name}</span>
    </li>)}
  </ul>;

  return <section className={`platform-band ${className}`.trim()} aria-label="Supported ecommerce marketplaces">
    <div className="shell platform-marquee-shell">
      <span className="platform-marquee-label">{label}</span>
      <div className="platform-marquee-viewport">
        {reduce
          ?renderTrack(false)
          :<div className="platform-marquee-ribbon">
            {renderTrack(false)}
            {renderTrack(true)}
          </div>}
      </div>
    </div>
  </section>;
}
