'use client';

import {useId,useMemo,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {motion,useReducedMotion} from 'framer-motion';
import {ArrowRight,ArrowUpRight,Award,CheckCircle2,Loader2,Send,SlidersHorizontal} from 'lucide-react';
import {
  buildGraderContactHref,
  evaluateMarketplaceReadiness,
  GRADER_MARKETPLACES,
  GRADER_PILLAR_META,
  type GraderCustomConfig,
  type GraderMarketplace,
  type GraderPillarId,
} from '@/lib/readiness-grader';
import {AnimatedCard} from './animated-card';
import {RollingNumber} from './motion-primitives';
import {pushToast} from './toast-provider';

const LEVEL_LABELS:Record<1|2|3|4|5,string>={
  1:'Ad-hoc',
  2:'Basic',
  3:'Standard',
  4:'Structured',
  5:'Best-in-class',
};

export function MarketplaceGrader({title,config}:{title?:string;config?:GraderCustomConfig}) {
  const availableMarketplaces=config?.marketplaces?.length?config.marketplaces:GRADER_MARKETPLACES;
  const [marketplaces,setMarketplaces]=useState<GraderMarketplace[]>(()=>availableMarketplaces.slice(0,2));
  const [scores,setScores]=useState<Record<GraderPillarId,1|2|3|4|5>>({
    listingQuality:3,
    dispatchSla:3,
    rtoControl:2,
    adsRoas:3,
    warehouseSplit:2,
  });

  // Optional inline consented specialist handoff
  const [showRequestForm,setShowRequestForm]=useState(false);
  const [name,setName]=useState('');
  const [email,setEmail]=useState('');
  const [phone,setPhone]=useState('');
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [submittedRef,setSubmittedRef]=useState('');
  const [formError,setFormError]=useState('');

  const reduce=useReducedMotion();
  const headingId=useId();

  const result=useMemo(()=>evaluateMarketplaceReadiness({marketplaces,scores},config),[marketplaces,scores,config]);
  const contactHref=useMemo(()=>buildGraderContactHref(result,marketplaces),[result,marketplaces]);
  const levelLabelFor=(lvl:1|2|3|4|5)=>config?.levelLabels?.[lvl-1]??LEVEL_LABELS[lvl];
  const displayPillars=config?.pillars?.length===5?config.pillars:GRADER_PILLAR_META;

  function toggleMarketplace(mp:GraderMarketplace) {
    setMarketplaces(prev=>prev.includes(mp)?(prev.length>1?prev.filter(item=>item!==mp):prev):[...prev,mp]);
  }

  async function submitSpecialistRequest(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const res=await fetch('/api/public/grader-lead',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          name,
          email,
          phone,
          auditScore:result.totalScore,
          tier:result.tier,
          marketplaces,
          topFixes:result.topFixes.map(f=>f.actionTitle),
          consent,
          pageUrl:typeof window!=='undefined'?window.location.pathname:'/marketplace-management',
        }),
      });
      const data=await res.json().catch(()=>null);
      if(!res.ok||!data)throw new Error(data?.error??'Could not submit score review.');
      setSubmittedRef(data.reference);
      pushToast({title:'Score review submitted',description:`Reference ${data.reference} queued for marketplace specialist review.`});
    } catch(err) {
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // SVG radial gauge geometry (radius = 62 -> circumference ~= 389.56)
  const radius=62;
  const circumference=2*Math.PI*radius;
  const dashOffset=circumference-(result.totalScore/100)*circumference;

  return <section className="sf-grader-section" aria-labelledby={headingId}>
    <div className="sf-section-head">
      <div>
        <span className="kicker"><SlidersHorizontal size={13} aria-hidden="true"/> Marketplace Account Health Grader</span>
        <h2 id={headingId}>{title||'Benchmark your marketplace readiness & top 3 fixes'}</h2>
        <p className="sf-lead">Rate your current catalogue, dispatch SLA, return QC, ads, and warehouse placement to score operational readiness out of 100.</p>
      </div>
    </div>

    <div className="sf-grader-grid">
      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-grader-inputs">
        <div className="sf-grader-mp-row">
          <span>Active Sales Channels</span>
          <div className="sf-grader-mp-pills">
            {availableMarketplaces.map(mp=>{
              const active=marketplaces.includes(mp);
              return <button
                key={mp}
                type="button"
                aria-pressed={active}
                className={'sf-grader-mp-btn'+(active?' is-active':'')}
                onClick={()=>toggleMarketplace(mp)}
              >
                {mp}
              </button>;
            })}
          </div>
        </div>

        <div className="sf-grader-pillars">
          {displayPillars.map(pillar=>{
            const level=scores[pillar.id];
            const evaluated=result.pillars.find(p=>p.id===pillar.id);
            const scoreVal=evaluated?.score??level*4;
            const maxVal=evaluated?.maxScore??20;
            return <div key={pillar.id} className="sf-grader-pillar-item">
              <div className="sf-grader-pillar-head">
                <strong>{pillar.label}</strong>
                <span className="sf-grader-level-tag tabular-nums">{levelLabelFor(level)} ({scoreVal}/{maxVal})</span>
              </div>
              <p className="muted">{pillar.question}</p>
              <div className="sf-grader-slider-row">
                <small>{pillar.lowHint}</small>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  aria-label={pillar.label}
                  value={level}
                  onChange={e=>setScores(prev=>({...prev,[pillar.id]:Number(e.target.value) as 1|2|3|4|5}))}
                />
                <small>{pillar.highHint}</small>
              </div>
            </div>;
          })}
        </div>
      </AnimatedCard>

      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-grader-summary">
        <div className="sf-grader-gauge-wrap">
          <svg viewBox="0 0 160 160" width="160" height="160" className="sf-grader-gauge" role="img" aria-label={`Readiness score ${result.totalScore} out of 100`}>
            <circle cx="80" cy="80" r={radius} className="sf-grader-gauge-track"/>
            <motion.circle
              cx="80"
              cy="80"
              r={radius}
              className="sf-grader-gauge-arc"
              strokeDasharray={circumference}
              initial={false}
              animate={{strokeDashoffset:dashOffset}}
              transition={reduce?{duration:0}:{type:'spring',stiffness:120,damping:20}}
            />
          </svg>
          <div className="sf-grader-gauge-center tabular-nums">
            <strong><RollingNumber value={result.totalScore}/></strong>
            <span>/ 100</span>
          </div>
        </div>

        <div className="sf-grader-tier-box">
          <span className="sf-grader-tier-pill">
            <Award size={14} aria-hidden="true"/> {result.tier}
          </span>
          <p>{result.tierSummary}</p>
        </div>

        <div className="sf-grader-fixes">
          <h3>Top 3 Prioritized Action Fixes</h3>
          {result.topFixes.map((fix,index)=>(
            <div key={fix.id} className="sf-grader-fix-card">
              <div className="sf-grader-fix-top">
                <span className="sf-grader-fix-rank tabular-nums">#{index+1}</span>
                <strong>{fix.actionTitle}</strong>
                <small className="tabular-nums">{fix.score}/20</small>
              </div>
              <p>{fix.actionDetail}</p>
              <Link href={fix.serviceHref} className="text-link">
                Explore solution <ArrowUpRight size={14}/>
              </Link>
            </div>
          ))}
        </div>

        <div className="sf-grader-cta-row">
          <Link href={contactHref} className="button">
            Review My Score with a Specialist <ArrowRight size={16}/>
          </Link>
          <button
            type="button"
            className="button secondary small"
            onClick={()=>setShowRequestForm(prev=>!prev)}
          >
            {showRequestForm?'Hide Quick Form':'Save & Request Callback'}
          </button>
        </div>

        {showRequestForm&&(
          submittedRef?(
            <p className="form-success" role="status" style={{marginTop:12}}>
              <CheckCircle2 size={16}/>
              <span>Audit report queued under reference <strong>{submittedRef}</strong>. Our specialist team will reach out.</span>
            </p>
          ):(
            <form className="sf-grader-inline-form" onSubmit={submitSpecialistRequest}>
              <label>Name<input required minLength={2} value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></label>
              <label>Email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@brand.in"/></label>
              <label>Phone<input required minLength={7} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="10-digit mobile"/></label>
              <label className="sf-inline-consent">
                <input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/>
                <span>I consent to ZYNTEK contacting me regarding this {result.totalScore}/100 marketplace readiness report.</span>
              </label>
              {formError&&<p className="form-error" role="alert">{formError}</p>}
              <button type="submit" className="button small" disabled={busy}>
                {busy?<><Loader2 size={14} className="spin"/> Sending…</>:<><Send size={14}/> Send Score Report</>}
              </button>
            </form>
          )
        )}
      </AnimatedCard>
    </div>
  </section>;
}
