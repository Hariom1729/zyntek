'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {createPortal} from 'react-dom';
import {BookOpen,ChevronUp,Eye,EyeOff,HelpCircle,Lightbulb} from 'lucide-react';
import {
  getFieldHint,
  getInfoTip,
  getSectionGuide,
} from '@/lib/dashboard-help';

const GLOBAL_HELP_KEY='zyntekDashboardGuides';
const SECTION_HIDDEN_PREFIX='zyntekGuideHidden:';
const HELP_EVENT='zyntek-dashboard-help-sync';

function readGlobalGuidesEnabled():boolean {
  if(typeof window==='undefined')return false;
  try{
    return window.localStorage.getItem(GLOBAL_HELP_KEY)==='on';
  }catch{
    return false;
  }
}

function readSectionOpen(guideId:string):boolean {
  if(typeof window==='undefined'||!guideId)return false;
  try{
    return window.localStorage.getItem(SECTION_HIDDEN_PREFIX+guideId)==='open';
  }catch{
    return false;
  }
}

function broadcastHelpSync(detail?:{guideId?:string;forceOpen?:boolean}) {
  if(typeof window==='undefined')return;
  window.dispatchEvent(new CustomEvent(HELP_EVENT,{detail}));
}

export function useDashboardHelpMode(guideId?:string) {
  const [globalOn,setGlobalOn]=useState(false);
  const [sectionOpen,setSectionOpen]=useState(false);

  useEffect(()=>{
    setGlobalOn(readGlobalGuidesEnabled());
    if(guideId)setSectionOpen(readSectionOpen(guideId));

    const onSync=(ev:Event)=>{
      const custom=ev as CustomEvent<{guideId?:string;forceOpen?:boolean}|undefined>;
      setGlobalOn(readGlobalGuidesEnabled());
      if(guideId){
        if(custom.detail?.guideId===guideId&&typeof custom.detail.forceOpen==='boolean'){
          setSectionOpen(custom.detail.forceOpen);
        }else{
          setSectionOpen(readSectionOpen(guideId));
        }
      }
    };
    window.addEventListener(HELP_EVENT,onSync);
    window.addEventListener('storage',onSync);
    return()=>{
      window.removeEventListener(HELP_EVENT,onSync);
      window.removeEventListener('storage',onSync);
    };
  },[guideId]);

  const toggleGlobal=useCallback(()=>{
    const next=!readGlobalGuidesEnabled();
    try{
      window.localStorage.setItem(GLOBAL_HELP_KEY,next?'on':'off');
    }catch{
      // ignore storage restrictions
    }
    setGlobalOn(next);
    broadcastHelpSync();
  },[]);

  const setGuideOpen=useCallback((open:boolean)=>{
    if(!guideId)return;
    try{
      if(open){
        window.localStorage.setItem(SECTION_HIDDEN_PREFIX+guideId,'open');
      }else{
        window.localStorage.removeItem(SECTION_HIDDEN_PREFIX+guideId);
        if(readGlobalGuidesEnabled()){
          window.localStorage.setItem(GLOBAL_HELP_KEY,'off');
        }
      }
    }catch{
      // ignore storage restrictions
    }
    setSectionOpen(open);
    broadcastHelpSync({guideId,forceOpen:open});
  },[guideId]);

  const isGuideVisible=globalOn||sectionOpen;

  return {
    globalOn,
    isGuideVisible,
    toggleGlobal,
    toggleSection:()=>setGuideOpen(!isGuideVisible),
    hideSection:()=>setGuideOpen(false),
    showSection:()=>setGuideOpen(true),
  };
}

/**
 * Global Topbar "Guides: On / Off" pill toggle
 */
export function HelpModeToggle({className=''}:{className?:string}) {
  const {globalOn,toggleGlobal}=useDashboardHelpMode();
  return (
    <button
      type="button"
      className={'clarity-mode-toggle'+(globalOn?' is-on':'')+(className?' '+className:'')}
      aria-pressed={globalOn}
      onClick={toggleGlobal}
      title={globalOn?'Hide 3-step quick guides across pages':'Show 3-step quick guides on every page'}
    >
      <BookOpen size={14} aria-hidden="true"/>
      <span>{globalOn?'Hide Guides':'Quick Guides'}</span>
    </button>
  );
}

/**
 * 1. <InfoTip /> — Inline `?` Hover/Click Popover (WCAG 1.4.13 accessible toggletip)
 */
export function InfoTip({
  tipKey,
  label,
  what,
  why,
  className='',
}:{
  tipKey?:string;
  label?:string;
  what?:string;
  why?:string;
  className?:string;
}) {
  const entry=tipKey?getInfoTip(tipKey):undefined;
  const resolvedLabel=label??entry?.label??'this item';
  const resolvedWhat=what??entry?.what??'';
  const resolvedWhy=why??entry?.why??'';

  const id=useId();
  const triggerRef=useRef<HTMLButtonElement>(null);
  const cardRef=useRef<HTMLDivElement>(null);
  const closeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);

  const [open,setOpen]=useState(false);
  const [pinned,setPinned]=useState(false);
  const [mounted,setMounted]=useState(false);
  const [coords,setCoords]=useState<CSSProperties>({position:'fixed',top:-9999,left:-9999});

  useEffect(()=>{setMounted(true);},[]);

  const clearTimer=()=>{
    if(closeTimer.current){
      clearTimeout(closeTimer.current);
      closeTimer.current=null;
    }
  };

  const updatePosition=useCallback(()=>{
    const btn=triggerRef.current;
    if(!btn||typeof window==='undefined')return;
    const rect=btn.getBoundingClientRect();
    const maxWidth=Math.min(312,window.innerWidth-24);
    const estHeight=cardRef.current?.offsetHeight||132;
    const margin=12;

    let left=rect.left+rect.width/2-maxWidth/2;
    if(left<margin)left=margin;
    if(left+maxWidth>window.innerWidth-margin)left=window.innerWidth-margin-maxWidth;

    const spaceBelow=window.innerHeight-rect.bottom;
    const placeAbove=spaceBelow<estHeight+18&&rect.top>estHeight+18;
    const top=placeAbove?Math.max(margin,rect.top-estHeight-8):Math.min(window.innerHeight-estHeight-margin,rect.bottom+8);

    setCoords({
      position:'fixed',
      top:`${Math.round(top)}px`,
      left:`${Math.round(left)}px`,
      width:`${Math.round(maxWidth)}px`,
    });
  },[]);

  useEffect(()=>{
    if(!open)return;
    updatePosition();
    const raf=requestAnimationFrame(updatePosition);
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){
        setOpen(false);
        setPinned(false);
        triggerRef.current?.focus();
      }
    };
    const onPointerDown=(e:MouseEvent|TouchEvent)=>{
      const t=e.target as Node|null;
      if(!t)return;
      if(triggerRef.current?.contains(t)||cardRef.current?.contains(t))return;
      setOpen(false);
      setPinned(false);
    };
    window.addEventListener('keydown',onKey);
    window.addEventListener('mousedown',onPointerDown);
    window.addEventListener('touchstart',onPointerDown,{passive:true});
    window.addEventListener('scroll',updatePosition,true);
    window.addEventListener('resize',updatePosition);
    return()=>{
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown',onKey);
      window.removeEventListener('mousedown',onPointerDown);
      window.removeEventListener('touchstart',onPointerDown);
      window.removeEventListener('scroll',updatePosition,true);
      window.removeEventListener('resize',updatePosition);
    };
  },[open,updatePosition]);

  useEffect(()=>()=>clearTimer(),[]);

  if(!resolvedWhat&&!resolvedWhy)return null;

  const scheduleClose=()=>{
    if(pinned)return;
    clearTimer();
    closeTimer.current=setTimeout(()=>setOpen(false),160);
  };

  return (
    <span className={'clarity-tip-wrap'+(className?' '+className:'')}>
      <button
        ref={triggerRef}
        type="button"
        className={'clarity-tip-btn'+(open?' is-open':'')}
        aria-label={`What is ${resolvedLabel} and why is it used?`}
        aria-expanded={open}
        aria-controls={open?id:undefined}
        onClick={e=>{
          e.stopPropagation();
          clearTimer();
          if(open&&pinned){
            setOpen(false);
            setPinned(false);
          }else{
            setOpen(true);
            setPinned(true);
          }
        }}
        onMouseEnter={()=>{
          clearTimer();
          setOpen(true);
        }}
        onMouseLeave={scheduleClose}
        onFocus={()=>{
          clearTimer();
          setOpen(true);
        }}
        onBlur={scheduleClose}
      >
        <HelpCircle size={13.5} aria-hidden="true"/>
      </button>

      {mounted&&open&&createPortal(
        <div
          ref={cardRef}
          id={id}
          role="tooltip"
          className="clarity-tip-popover"
          style={coords}
          onMouseEnter={clearTimer}
          onMouseLeave={scheduleClose}
        >
          <strong className="clarity-tip-title">{resolvedLabel}</strong>
          {resolvedWhat&&(
            <p className="clarity-tip-row">
              <span className="clarity-tip-tag">What it is:</span> {resolvedWhat}
            </p>
          )}
          {resolvedWhy&&(
            <p className="clarity-tip-row">
              <span className="clarity-tip-tag">Why it&apos;s used:</span> {resolvedWhy}
            </p>
          )}
        </div>,
        document.body,
      )}
    </span>
  );
}

/**
 * 2. <SectionHeader /> — Always-Visible Plain-English Context
 */
export function SectionHeader({
  guideId,
  kicker,
  title,
  officialTerm,
  subtitle,
  tipKey,
  actions,
  as='h1',
  compact=false,
}:{
  guideId?:string;
  kicker?:string;
  title?:string;
  officialTerm?:string;
  subtitle?:string;
  tipKey?:string;
  actions?:ReactNode;
  as?:'h1'|'h2'|'h3';
  compact?:boolean;
}) {
  const guide=guideId?getSectionGuide(guideId):undefined;
  const {isGuideVisible,toggleSection}=useDashboardHelpMode(guideId);

  const resolvedTitle=title??guide?.title??'Dashboard';
  const resolvedTerm=officialTerm??guide?.officialTerm;
  const resolvedSubtitle=subtitle??guide?.subtitle;
  const Heading=as;

  return (
    <div className={'clarity-section-header'+(compact?' is-compact':'')}>
      <div className="clarity-section-copy">
        {kicker&&<span className="kicker">{kicker}</span>}
        <div className="clarity-heading-row">
          <Heading className="clarity-heading">
            {resolvedTitle}
            {resolvedTerm&&<span className="clarity-official-term"> ({resolvedTerm})</span>}
          </Heading>
          {tipKey&&<InfoTip tipKey={tipKey}/>}
        </div>
        {resolvedSubtitle&&<p className="clarity-subtitle">{resolvedSubtitle}</p>}
      </div>

      <div className="clarity-section-actions">
        {guideId&&guide&&(
          <button
            type="button"
            className={'clarity-how-btn'+(isGuideVisible?' is-active':'')}
            aria-expanded={isGuideVisible}
            onClick={toggleSection}
          >
            {isGuideVisible?<ChevronUp size={14} aria-hidden="true"/>:<Lightbulb size={14} aria-hidden="true"/>}
            <span>{isGuideVisible?'Hide guide':'How this works'}</span>
          </button>
        )}
        {actions}
      </div>
    </div>
  );
}

/**
 * 3. <PageGuideCard /> — Collapsible 3-Step Quick Guide
 */
export function PageGuideCard({
  guideId,
  steps,
  whyUse,
  showCollapsedPill=false,
}:{
  guideId:string;
  steps?:[string,string,string];
  whyUse?:string;
  showCollapsedPill?:boolean;
}) {
  const guide=getSectionGuide(guideId);
  const {globalOn,isGuideVisible,hideSection,showSection}=useDashboardHelpMode(guideId);

  const resolvedSteps=steps??guide?.steps;
  const resolvedWhy=whyUse??guide?.whyUse;
  if(!resolvedSteps)return null;

  if(!isGuideVisible){
    if(!showCollapsedPill||!globalOn)return null;
    return (
      <div className="clarity-guide-collapsed">
        <button type="button" className="clarity-how-btn" onClick={showSection}>
          <Eye size={13.5} aria-hidden="true"/>
          <span>Show quick guide: {guide?.title??'How this works'}</span>
        </button>
      </div>
    );
  }

  const stepHeadings=['1. What you do here','2. What happens next','3. Where you see the result'] as const;

  return (
    <aside className="clarity-guide-card" aria-label={`Quick guide for ${guide?.title??guideId}`}>
      <div className="clarity-guide-top">
        <span className="clarity-guide-badge">
          <Lightbulb size={13.5} aria-hidden="true"/> Quick Guide · How this screen works
        </span>
        <button type="button" className="clarity-guide-dismiss" onClick={hideSection}>
          <EyeOff size={13} aria-hidden="true"/> Hide guide
        </button>
      </div>

      <ol className="clarity-guide-steps">
        {resolvedSteps.map((stepText,idx)=>(
          <li key={idx} className="clarity-guide-step">
            <span className="clarity-step-kicker">{stepHeadings[idx]}</span>
            <p>{stepText}</p>
          </li>
        ))}
      </ol>

      {resolvedWhy&&(
        <p className="clarity-guide-why">
          <strong>Why use this?</strong> {resolvedWhy}
        </p>
      )}
    </aside>
  );
}

/**
 * 4. <FieldHint /> — Self-Explanatory Form Input Helper
 */
export function FieldHint({
  hintKey,
  what,
  why,
  example,
  id,
}:{
  hintKey?:string;
  what?:string;
  why?:string;
  example?:string;
  id?:string;
}) {
  const entry=hintKey?getFieldHint(hintKey):undefined;
  const resolvedWhat=what??entry?.what;
  const resolvedWhy=why??entry?.why;
  const resolvedExample=example??entry?.example;

  if(!resolvedWhat&&!resolvedWhy&&!resolvedExample)return null;

  // Keep forms clean and scannable: show concise 1-line cue + example inline
  return (
    <span id={id} className="clarity-field-hint">
      {resolvedWhat}
      {!resolvedWhat&&resolvedWhy?resolvedWhy:''}
      {resolvedExample?` Example: ${resolvedExample}`:''}
    </span>
  );
}
