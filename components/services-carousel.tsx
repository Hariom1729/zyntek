'use client';
import {useCallback,useEffect,useRef,useState,type KeyboardEvent,type ReactNode} from 'react';
import {motion} from 'framer-motion';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {useSafeReducedMotion} from './motion-primitives';

const ease=[.22,1,.36,1] as const;

export function ServicesCarousel({
  children,
  count,
  title='Explore specialized services',
  description='Slide through individual marketplace operations, growth, and fulfillment capabilities.',
  label='Specialized services carousel',
}:{
  children:ReactNode;
  count:number;
  title?:string;
  description?:string;
  label?:string;
}) {
  const trackRef=useRef<HTMLDivElement>(null);
  const reduce=useSafeReducedMotion();
  const [state,setState]=useState({perView:4,page:0,totalPages:Math.max(1,Math.ceil(count/4)),canPrev:false,canNext:count>4});

  const measure=useCallback(()=>{
    const track=trackRef.current;
    if(!track)return;
    const first=track.firstElementChild as HTMLElement|null;
    const width=track.clientWidth;
    const cardW=first?.getBoundingClientRect().width||width;
    const perView=width>0&&cardW>0?Math.max(1,Math.min(4,Math.round(width/cardW))):1;
    const totalPages=Math.max(1,Math.ceil(count/perView));
    const maxScroll=Math.max(0,track.scrollWidth-width);
    const left=track.scrollLeft;
    const page=maxScroll<=4?0:Math.min(totalPages-1,Math.round((left/maxScroll)*(totalPages-1)));
    setState({
      perView,
      page,
      totalPages,
      canPrev:left>4,
      canNext:left<maxScroll-4,
    });
  },[count]);

  useEffect(()=>{
    const track=trackRef.current;
    if(!track)return;
    const ro=new ResizeObserver(measure);
    ro.observe(track);
    track.addEventListener('scroll',measure,{passive:true});
    measure();
    return ()=>{ro.disconnect();track.removeEventListener('scroll',measure);};
  },[measure]);

  const goToPage=(targetPage:number)=>{
    const track=trackRef.current;
    if(!track)return;
    const maxScroll=Math.max(0,track.scrollWidth-track.clientWidth);
    const clamped=Math.max(0,Math.min(state.totalPages-1,targetPage));
    const first=track.firstElementChild as HTMLElement|null;
    const styles=getComputedStyle(track);
    const gap=parseFloat(styles.columnGap||styles.gap||'20')||20;
    const step=((first?.getBoundingClientRect().width||track.clientWidth)+gap)*state.perView;
    const left=clamped>=state.totalPages-1?maxScroll:Math.min(maxScroll,clamped*step);
    track.scrollTo({left,behavior:reduce?'instant':'smooth'});
  };

  const onKeyDown=(event:KeyboardEvent<HTMLDivElement>)=>{
    if(event.key==='ArrowRight'){event.preventDefault();goToPage(state.page+1);}
    else if(event.key==='ArrowLeft'){event.preventDefault();goToPage(state.page-1);}
    else if(event.key==='Home'){event.preventDefault();goToPage(0);}
    else if(event.key==='End'){event.preventDefault();goToPage(state.totalPages-1);}
  };

  if(count<=0)return null;

  return <motion.div
    className="services-carousel"
    role="region"
    aria-roledescription="carousel"
    aria-label={label}
    initial={reduce?false:{opacity:0,y:24}}
    whileInView={reduce?undefined:{opacity:1,y:0}}
    viewport={{once:true,amount:.12}}
    transition={{duration:.52,ease}}
  >
    <div className="services-carousel-bar">
      <div className="services-carousel-copy">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      <div className="services-carousel-nav">
        <span className="carousel-counter" aria-live="polite">
          {state.page+1} / {state.totalPages}
        </span>
        <div className="carousel-buttons">
          <button
            type="button"
            className="icon-btn carousel-btn"
            aria-label="Previous services"
            disabled={!state.canPrev}
            onClick={()=>goToPage(state.page-1)}
          >
            <ChevronLeft size={19}/>
          </button>
          <button
            type="button"
            className="icon-btn carousel-btn"
            aria-label="Next services"
            disabled={!state.canNext}
            onClick={()=>goToPage(state.page+1)}
          >
            <ChevronRight size={19}/>
          </button>
        </div>
      </div>
    </div>

    <div
      ref={trackRef}
      tabIndex={0}
      className="services-carousel-track"
      aria-label={label+' cards'}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>

    {state.totalPages>1&&<div className="services-carousel-dots" role="tablist" aria-label="Service carousel pages">
      {Array.from({length:state.totalPages},(_,index)=><button
        key={index}
        type="button"
        role="tab"
        aria-selected={state.page===index}
        aria-label={`Show services page ${index+1} of ${state.totalPages}`}
        className={'carousel-dot'+(state.page===index?' is-active':'')}
        onClick={()=>goToPage(index)}
      />)}
    </div>}
  </motion.div>;
}
