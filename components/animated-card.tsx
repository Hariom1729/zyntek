'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import {useSafeReducedMotion} from './motion-primitives';
import {
  motion,
  useScroll,
  useTransform,
} from 'framer-motion';

export const CARD_EASE=[0.22,1,0.36,1] as const;

export type AnimatedCardVariant='default'|'portal';

type GridContextValue={
  inGrid:boolean;
  variant:AnimatedCardVariant;
  scrollDepth:boolean;
  disableParallax:boolean;
};

const AnimatedCardGridContext=createContext<GridContextValue>({
  inGrid:false,
  variant:'default',
  scrollDepth:false,
  disableParallax:false,
});

type CardMediaContextValue={
  scrollDepth:boolean;
  disableParallax:boolean;
};

const AnimatedCardMediaContext=createContext<CardMediaContextValue>({
  scrollDepth:true,
  disableParallax:false,
});

function useIsCompactViewport() {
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

/**
 * Scroll-triggered row/grid container providing per-card 60ms mod-4 row stagger context.
 * Enforces `align-items: stretch` so every card in a row has identical top baseline & equal height,
 * while individual cards reveal cleanly on scroll (preventing tall mobile grids from staying hidden).
 */
export function AnimatedCardGrid({
  children,
  className='',
  as='div',
  variant='default',
  scrollDepth=true,
  disableParallax=false,
  amount: _amount=0.08,
  ...rest
}:{
  children:ReactNode;
  className?:string;
  as?:'div'|'ul'|'ol';
  variant?:AnimatedCardVariant;
  scrollDepth?:boolean;
  disableParallax?:boolean;
  amount?:number;
}&HTMLAttributes<HTMLElement>) {
  const reduce=useSafeReducedMotion();
  const isPortal=variant==='portal';
  const ctxValue:GridContextValue={
    inGrid:!reduce,
    variant,
    scrollDepth:isPortal?false:scrollDepth,
    disableParallax:isPortal?true:disableParallax,
  };
  const mergedClass=`animated-card-grid ${className}`.trim();
  const Tag=as;

  return <AnimatedCardGridContext.Provider value={ctxValue}>
    <Tag className={mergedClass} {...(rest as Record<string,unknown>)}>
      {children}
    </Tag>
  </AnimatedCardGridContext.Provider>;
}

/**
 * Universal scroll-in + tactile hover card (`{ opacity: 0, y: 20, scale: 0.985 }` -> `{ opacity: 1, y: 0, scale: 1 }`).
 * Uses per-card `viewport={{ once: true, amount: 0.08 }}` with mod-4 `60ms` row stagger inside `<AnimatedCardGrid>`
 * so tall grids on mobile (`390px`) never stay stuck invisible.
 */
export function AnimatedCard({
  children,
  className='',
  as='article',
  variant,
  scrollDepth,
  disableParallax,
  interactive,
  layout=false,
  ...rest
}:{
  children:ReactNode;
  className?:string;
  as?:'article'|'div'|'li'|'section'|'aside';
  variant?:AnimatedCardVariant;
  scrollDepth?:boolean;
  disableParallax?:boolean;
  interactive?:boolean;
  layout?:boolean;
}&HTMLAttributes<HTMLElement>) {
  const reduce=useSafeReducedMotion();
  const gridCtx=useContext(AnimatedCardGridContext);
  const cardRef=useRef<HTMLElement>(null);
  const resolvedVariant=variant??gridCtx.variant;
  const isPortal=resolvedVariant==='portal';
  const resolvedInteractive=interactive??!isPortal;
  const resolvedDisableParallax=disableParallax??(isPortal?true:gridCtx.disableParallax);
  const resolvedScrollDepth=scrollDepth??(isPortal?false:(gridCtx.inGrid?gridCtx.scrollDepth:true));
  const [animating,setAnimating]=useState(false);
  const [colDelay,setColDelay]=useState(0);

  useEffect(()=>{
    if(!gridCtx.inGrid||reduce)return;
    const el=cardRef.current;
    const parent=el?.parentElement;
    if(!el||!parent)return;
    const idx=Array.prototype.indexOf.call(parent.children,el);
    if(idx>=0)setColDelay((idx%4)*(isPortal?0.04:0.06));
  },[gridCtx.inGrid,isPortal,reduce]);

  const classes=[
    'animated-card',
    isPortal?'animated-card-portal':'',
    resolvedInteractive?'layer-interactive':'',
    animating?'is-animating':'',
    className,
  ].filter(Boolean).join(' ');

  const mediaCtx:CardMediaContextValue={
    scrollDepth:resolvedScrollDepth,
    disableParallax:resolvedDisableParallax,
  };

  if(reduce) {
    const Tag=as;
    return <AnimatedCardMediaContext.Provider value={mediaCtx}>
      <Tag className={classes} {...(rest as Record<string,unknown>)}>{children}</Tag>
    </AnimatedCardMediaContext.Provider>;
  }

  const MotionTag=
    as==='li'?motion.li
    :as==='div'?motion.div
    :as==='section'?motion.section
    :as==='aside'?motion.aside
    :motion.article;

  const hiddenState=isPortal?{opacity:0,y:16,scale:0.99}:{opacity:0,y:20,scale:0.985};
  const visibleState={opacity:1,y:0,scale:1};

  return <AnimatedCardMediaContext.Provider value={mediaCtx}>
    <MotionTag
      ref={cardRef as never}
      layout={layout||undefined}
      className={classes}
      initial={hiddenState}
      whileInView={visibleState}
      viewport={{once:true,amount:0.08}}
      transition={{duration:isPortal?0.36:0.45,delay:colDelay,ease:CARD_EASE}}
      onAnimationStart={()=>setAnimating(true)}
      onAnimationComplete={()=>setAnimating(false)}
      {...(rest as Record<string,unknown>)}
    >
      {children}
    </MotionTag>
  </AnimatedCardMediaContext.Provider>;
}

/**
 * Floating corner icon badge inside `<AnimatedCard>` that softly settles (`scale: 0.85 -> 1`, `120ms` delay)
 * after the card enters view, and lifts (`scale(1.08) translateY(-2px)`) on card hover via CSS.
 */
export function AnimatedCardBadge({
  children,
  className='image-card-icon',
  ...rest
}:{
  children:ReactNode;
  className?:string;
}&HTMLAttributes<HTMLSpanElement>) {
  const reduce=useSafeReducedMotion();
  const merged=`animated-card-badge ${className}`.trim();
  if(reduce) {
    return <span className={merged} {...rest}>{children}</span>;
  }
  return <motion.span
    className={merged}
    initial={{opacity:0,scale:0.88}}
    whileInView={{opacity:1,scale:1}}
    viewport={{once:true,amount:0.08}}
    transition={{duration:0.36,delay:0.1,ease:CARD_EASE}}
    {...(rest as Record<string,unknown>)}
  >
    {children}
  </motion.span>;
}

/**
 * Clipped scroll-linked card media frame (`y: ["-6%", "6%"]` with `scale(1.12)` bleed)
 * composed cleanly with a nested hover-zoom layer (`scale(1.06)`) and natural unfiltered media colors.
 */
export function ParallaxCardImage({
  children,
  overlay,
  className='',
  aspectRatio='16 / 10',
  scrollDepth,
  disableParallax,
  style,
  ...rest
}:{
  children:ReactNode;
  overlay?:ReactNode;
  className?:string;
  aspectRatio?:string;
  scrollDepth?:boolean;
  disableParallax?:boolean;
  style?:CSSProperties;
}&HTMLAttributes<HTMLDivElement>) {
  const frameRef=useRef<HTMLDivElement>(null);
  const reduce=useSafeReducedMotion();
  const isCompact=useIsCompactViewport();
  const cardMediaCtx=useContext(AnimatedCardMediaContext);

  const wantParallax=(scrollDepth??cardMediaCtx.scrollDepth)&&!(disableParallax??cardMediaCtx.disableParallax);
  const activeParallax=wantParallax&&!reduce&&!isCompact;

  const {scrollYProgress}=useScroll({
    target:frameRef,
    offset:['start end','end start'],
  });
  const y=useTransform(scrollYProgress,[0,1],['-6%','6%']);

  return <div
    ref={frameRef}
    className={`parallax-card-media ${className}`.trim()}
    style={{aspectRatio,...style}}
    {...rest}
  >
    <motion.div
      className="parallax-card-track"
      style={activeParallax?{y,scale:1.12}:undefined}
    >
      <div className="parallax-card-zoom">
        {children}
      </div>
    </motion.div>
    {overlay}
  </div>;
}
