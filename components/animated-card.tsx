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
  type Variants,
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

const storefrontGridVariants:Variants={
  hidden:{},
  visible:{
    transition:{
      staggerChildren:0.085,
      delayChildren:0.04,
    },
  },
};

const portalGridVariants:Variants={
  hidden:{},
  visible:{
    transition:{
      staggerChildren:0.045,
      delayChildren:0.015,
    },
  },
};

const storefrontCardVariants:Variants={
  hidden:{
    opacity:0,
    y:32,
    scale:0.97,
  },
  visible:{
    opacity:1,
    y:0,
    scale:1,
    transition:{
      duration:0.58,
      ease:CARD_EASE,
    },
  },
};

const portalCardVariants:Variants={
  hidden:{
    opacity:0,
    y:12,
    scale:1,
  },
  visible:{
    opacity:1,
    y:0,
    scale:1,
    transition:{
      duration:0.32,
      ease:CARD_EASE,
    },
  },
};

const badgeVariants:Variants={
  hidden:{
    opacity:0,
    scale:0.85,
  },
  visible:{
    opacity:1,
    scale:1,
    transition:{
      duration:0.38,
      delay:0.12,
      ease:CARD_EASE,
    },
  },
};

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
 * Scroll-triggered row/grid stagger container (`staggerChildren: 0.085`, `delayChildren: 0.04`).
 * Enforces `align-items: stretch` so every card in a row has identical top baseline & equal height.
 */
export function AnimatedCardGrid({
  children,
  className='',
  as='div',
  variant='default',
  scrollDepth=true,
  disableParallax=false,
  amount=0.12,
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

  if(reduce) {
    const Tag=as;
    return <AnimatedCardGridContext.Provider value={ctxValue}>
      <Tag className={mergedClass} {...(rest as Record<string,unknown>)}>{children}</Tag>
    </AnimatedCardGridContext.Provider>;
  }

  const MotionTag=as==='ul'?motion.ul:as==='ol'?motion.ol:motion.div;
  return <AnimatedCardGridContext.Provider value={ctxValue}>
    <MotionTag
      className={mergedClass}
      variants={isPortal?portalGridVariants:storefrontGridVariants}
      initial="hidden"
      whileInView="visible"
      viewport={{once:true,amount}}
      {...(rest as Record<string,unknown>)}
    >
      {children}
    </MotionTag>
  </AnimatedCardGridContext.Provider>;
}

/**
 * Universal scroll-in + tactile hover card (`{ opacity: 0, y: 32, scale: 0.97 }` -> `{ opacity: 1, y: 0, scale: 1 }`).
 * Works both inside `<AnimatedCardGrid>` (staggered cascade) and standalone (carousels, rails, single feature cards).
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
  const resolvedVariant=variant??gridCtx.variant;
  const isPortal=resolvedVariant==='portal';
  const resolvedInteractive=interactive??!isPortal;
  const resolvedDisableParallax=disableParallax??(isPortal?true:gridCtx.disableParallax);
  const resolvedScrollDepth=scrollDepth??(isPortal?false:(gridCtx.inGrid?gridCtx.scrollDepth:true));
  const [animating,setAnimating]=useState(false);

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

  const cardVariants=isPortal?portalCardVariants:storefrontCardVariants;
  const standaloneProps=gridCtx.inGrid
    ?{}
    :{
      initial:'hidden' as const,
      whileInView:'visible' as const,
      viewport:{once:true,amount:0.12},
    };

  return <AnimatedCardMediaContext.Provider value={mediaCtx}>
    <MotionTag
      layout={layout||undefined}
      className={classes}
      variants={cardVariants}
      onAnimationStart={()=>setAnimating(true)}
      onAnimationComplete={()=>setAnimating(false)}
      {...standaloneProps}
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
    variants={badgeVariants}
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
