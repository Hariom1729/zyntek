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
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type Variants,
} from 'framer-motion';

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
  return <motion.div
    ref={ref}
    className={className}
    initial={{opacity:0,y:18}}
    animate={revealed?{opacity:1,y:0}:{opacity:0,y:18}}
    transition={{duration:0.5,ease:ZYNTEK_EASE,delay}}
  >
    {children}
  </motion.div>;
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
  return <motion.div
    ref={ref}
    className={className}
    variants={gridVariants}
    initial="hidden"
    animate={revealed?'visible':'hidden'}
    {...(rest as Record<string,unknown>)}
  >
    {children}
  </motion.div>;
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
  return <motion.div className={className} variants={itemVariants}>
    {children}
  </motion.div>;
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
    <motion.div
      className="curtain-media-mask"
      initial={{clipPath:'inset(0% 0% 100% 0%)'}}
      animate={revealed?{clipPath:'inset(0% 0% 0% 0%)'}:{clipPath:'inset(0% 0% 100% 0%)'}}
      transition={{duration:0.72,ease:ZYNTEK_EASE}}
    >
      <motion.div
        className="curtain-media-scale"
        initial={{scale:1.12}}
        animate={revealed?{scale:1}:{scale:1.12}}
        transition={{duration:0.72,ease:ZYNTEK_EASE}}
      >
        <div className="curtain-media-zoom">{children}</div>
      </motion.div>
    </motion.div>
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
    if(idx>=0)setColDelay((idx%3)*0.075);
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
    as==='li'?motion.li
    :as==='div'?motion.div
    :as==='section'?motion.section
    :as==='aside'?motion.aside
    :motion.article;

  return <MotionTag
    ref={cardRef as never}
    layout={layout||undefined}
    data-spotlight-card="true"
    className={classes}
    initial={immediateReveal?false:{opacity:0,y:26,scale:0.975}}
    animate={revealed?{opacity:1,y:0,scale:1}:{opacity:0,y:26,scale:0.975}}
    transition={{duration:0.56,delay:colDelay,ease:ZYNTEK_EASE}}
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
    <motion.div
      className="scroll-scale-inner"
      style={variant==='hero'
        ?{scale:heroScale,y:heroY,opacity:heroOpacity}
        :{scale:sectionScale,y:sectionY,opacity:sectionOpacity}}
    >
      {children}
    </motion.div>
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
      <motion.span
        className="masked-headline-inner"
        initial={{y:'105%',opacity:0}}
        animate={revealed?{y:'0%',opacity:1}:{y:'105%',opacity:0}}
        transition={{duration:0.62,delay:idx*0.06,ease:ZYNTEK_EASE}}
      >
        {segment}
      </motion.span>
    </span>)}
  </Tag>;
}

const DIGITS=['0','1','2','3','4','5','6','7','8','9'] as const;

function RollingDigit({digit,active}:{digit:number;active:boolean}) {
  const target=active?digit:0;
  return <span className="rolling-digit-slot" aria-hidden="true">
    <motion.span
      className="rolling-digit-column"
      initial={false}
      animate={{y:`-${target*10}%`}}
      transition={{type:'spring',stiffness:140,damping:20}}
    >
      {DIGITS.map(d=><span key={d} className="rolling-digit-cell">{d}</span>)}
    </motion.span>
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

  return <motion.span
    ref={ref}
    className={`magnetic-button-wrap ${className}`.trim()}
    style={{x:springX,y:springY}}
    onPointerMove={onPointerMove}
    onPointerLeave={onPointerLeave}
  >
    {children}
  </motion.span>;
}

/* ============================================================================
   6. <PlatformMarquee /> — Infinite Monochrome Marketplace Strip
   ============================================================================ */

function PlatformBrandIcon({name}:{name:string}) {
  const key=name.toLowerCase();
  if(key.includes('amazon')) return <svg viewBox="0 0 28 28" width="48" height="48" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#232F3E"/>
    <path d="M17.2 14.9c0 .9.1 1.7.5 2.3.1.2 0 .4-.2.5l-1.3.8c-.2.1-.4.1-.5-.1-.4-.5-.6-.9-.8-1.4-.9.9-1.9 1.4-3.3 1.4-1.7 0-3-1-3-2.9 0-1.9 1.4-3.1 4-3.3.6 0 1.4-.1 2.2-.1v-.4c0-1-.1-1.9-1.3-1.9-.9 0-1.5.4-1.7 1.1-.1.2-.2.3-.4.3l-1.7-.2c-.2-.1-.3-.2-.3-.4C9.1 8.4 10.9 7.6 13 7.6c2.7 0 4.2 1.2 4.2 4v3.3zm-2.3-1.1c-.9 0-1.9.1-2.5.4-.7.3-1 .8-1 1.4 0 .7.5 1.1 1.3 1.1 1.1 0 2.2-.7 2.2-2.2v-.7z" fill="#FFFFFF"/>
    <path d="M7.2 20.1c2.9 1.8 6.9 2.3 10.6 1.2 1.1-.3 2.1-.9 2.9-1.4.2-.1.4.1.2.3-.9 1.1-2.2 2-3.7 2.5-3.4 1.1-7.4.5-10.3-1.9-.3-.2 0-.9.3-.7z" fill="#FF9900"/>
    <path d="M19.8 18.9c.7-.1 2-.2 2.2.2.2.4-.5 1.7-1.1 2.4-.1.2-.3.1-.3-.1.3-.7.7-1.7.5-1.9-.2-.2-1.1-.1-1.6 0-.2 0-.2-.4.3-.6z" fill="#FF9900"/>
  </svg>;
  if(key.includes('flipkart')) return <svg viewBox="0 0 28 28" width="48" height="48" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#2874F0"/>
    <path d="M9.5 8.5h9l1 12.2a1.4 1.4 0 0 1-1.4 1.5H9.9a1.4 1.4 0 0 1-1.4-1.5L9.5 8.5z" fill="#FFE500"/>
    <path d="M11.6 8.5a2.4 2.4 0 0 1 4.8 0" stroke="#FFFFFF" strokeWidth="1.7" fill="none" strokeLinecap="round"/>
    <path d="M15.4 12.2h-1.3c-.6 0-.8.3-.9.9l-.1.6h2l-.3 1.8h-1.9l-.8 4.4h-2l.8-4.4h-1l.3-1.8h1l.1-.8c.2-1.4 1.1-2.4 2.7-2.4h1.6l-.2 1.7z" fill="#2874F0"/>
  </svg>;
  if(key.includes('meesho')) return <svg viewBox="0 0 28 28" width="48" height="48" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#570A46"/>
    <path d="M6.8 18.6v-6c0-1.9 1.4-3.3 3.2-3.3 1.4 0 2.5.8 3 1.9.5-1.1 1.6-1.9 3-1.9 1.8 0 3.2 1.4 3.2 3.3v6h-2.5v-5.7c0-.9-.6-1.5-1.4-1.5s-1.4.6-1.4 1.5v5.7h-2.4v-5.7c0-.9-.6-1.5-1.4-1.5s-1.4.6-1.4 1.5v5.7H6.8z" fill="#F43397"/>
    <path d="M14 10.6c.7-.9 1.8-1.4 2.9-1.4 1.9 0 3.4 1.4 3.4 3.4v6" stroke="#FF87C7" strokeWidth="1.6" fill="none" strokeLinecap="round"/>
  </svg>;
  if(key.includes('myntra')) return <svg viewBox="0 0 28 28" width="48" height="48" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#FFFFFF" stroke="#E5E7EB"/>
    <path d="M6.5 19.2c1.2-4.6 3.1-8.5 5-9.8.9-.6 2.1-.1 2.2 1.1.1 1.4-.8 4.2-1.6 7" stroke="#FF3F6C" strokeWidth="2.8" fill="none" strokeLinecap="round"/>
    <path d="M12.1 17.5c1.1-4.3 2.5-7.4 4.1-8.4.8-.5 1.8 0 1.9 1.1.1 1.6-.9 4.7-1.6 7.4" stroke="#E72744" strokeWidth="2.6" fill="none" strokeLinecap="round"/>
    <path d="M16.5 17.6c1-3.5 2.2-6.1 3.6-7 .8-.5 1.7 0 1.8 1.2.1 1.7-.7 4.7-1.4 7.4" stroke="#FF905A" strokeWidth="2.6" fill="none" strokeLinecap="round"/>
  </svg>;
  if(key.includes('jiomart')||key.includes('jio')) return <svg viewBox="0 0 28 28" width="48" height="48" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#E31E24"/>
    <path d="M7.5 10.2h2.2l1.6 6.8h7.2l1.4-4.8H10.5" stroke="#FFFFFF" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="12.1" cy="20.1" r="1.4" fill="#FFFFFF"/>
    <circle cx="17.8" cy="20.1" r="1.4" fill="#FFFFFF"/>
  </svg>;
  return <svg viewBox="0 0 28 28" width="48" height="48" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#4F46E5"/>
    <path d="M14 7.5L21 11.2L14 14.9L7 11.2L14 7.5Z" fill="#FFFFFF"/>
    <path d="M7.5 14.8L14 18.4L20.5 14.8" stroke="#C7D2FE" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M7.5 18.4L14 22L20.5 18.4" stroke="#A5B4FC" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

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
      <span className="kicker platform-marquee-label">{label}</span>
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
