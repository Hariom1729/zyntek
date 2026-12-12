'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {ArrowRight,Check,CheckCircle2,Clock3,Globe,Loader2,ShieldCheck,Smartphone} from 'lucide-react';
import {
  AUDIT_DELIVERABLES,
  AUDIT_LANGUAGES,
  AUDIT_MARKETPLACES,
  AUDIT_TYPES,
  type AuditLanguage,
  type AuditMarketplace,
  type AuditType,
} from '@/lib/free-audit-shared';
import {pushToast} from './toast-provider';

export interface FreeAuditFormProps {
  initialMarketplaces?:AuditMarketplace[];
  initialAuditType?:AuditType;
  sourcePage?:string;
  compact?:boolean;
  onSubmitted?:(result:{reference:string;language:string})=>void;
}

export function FreeAuditForm({
  initialMarketplaces,
  initialAuditType='Full Seller Account Audit',
  sourcePage,
  compact=false,
  onSubmitted,
}:FreeAuditFormProps) {
  const [selectedMarketplaces,setSelectedMarketplaces]=useState<AuditMarketplace[]>(
    initialMarketplaces&&initialMarketplaces.length>0?initialMarketplaces:['Amazon'],
  );
  const [language,setLanguage]=useState<AuditLanguage>('English');
  const [auditType,setAuditType]=useState<AuditType>(initialAuditType);
  const [name,setName]=useState('');
  const [phone,setPhone]=useState('');
  const [email,setEmail]=useState('');
  const [notes,setNotes]=useState('');
  const [websiteUrl,setWebsiteUrl]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [submittedRef,setSubmittedRef]=useState<string|null>(null);

  useEffect(()=>{
    if(initialMarketplaces&&initialMarketplaces.length>0) {
      setSelectedMarketplaces(initialMarketplaces);
    }
  },[initialMarketplaces]);

  useEffect(()=>{
    if(initialAuditType)setAuditType(initialAuditType);
  },[initialAuditType]);

  const toggleMarketplace=(mkt:AuditMarketplace)=>{
    setSelectedMarketplaces(prev=>{
      if(prev.includes(mkt)) {
        return prev.length>1?prev.filter(item=>item!==mkt):prev;
      }
      return [...prev,mkt];
    });
  };

  const handleSubmit=async(event:FormEvent)=>{
    event.preventDefault();
    setError('');
    if(selectedMarketplaces.length===0) {
      setError('Select at least one marketplace to audit.');
      return;
    }
    const cleanPhone=phone.replace(/\D/g,'').slice(-10);
    if(!/^[6-9]\d{9}$/.test(cleanPhone)) {
      const msg='Enter a valid 10-digit Indian mobile number starting with 6–9.';
      setError(msg);
      pushToast({title:'Check phone number',description:msg,tone:'error'});
      return;
    }

    setBusy(true);
    try {
      const res=await fetch('/api/public/free-audit',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          name:name.trim(),
          phone:`+91${cleanPhone}`,
          email:email.trim(),
          marketplaces:selectedMarketplaces,
          language,
          auditType,
          notes:notes.trim(),
          pageUrl:sourcePage||(typeof window!=='undefined'?window.location.pathname:'/'),
          website_url:websiteUrl,
        }),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok) {
        const msg=data.error||'Could not submit your audit request. Please try again.';
        setError(msg);
        pushToast({title:'Audit request failed',description:msg,tone:'error'});
        return;
      }

      const refCode=String(data.reference||'ZAU-CONFIRMED');
      setSubmittedRef(refCode);
      setName('');
      setPhone('');
      setEmail('');
      setNotes('');
      setWebsiteUrl('');
      pushToast({
        title:'48-Hour Free Audit Booked',
        description:`Ref ${refCode} · Our specialist will contact you in ${language} within 48 hours.`,
        tone:'success',
        durationMs:6500,
      });
      onSubmitted?.({reference:refCode,language});
    } catch {
      const msg='Network error submitting your audit request. Please try again.';
      setError(msg);
      pushToast({title:'Network error',description:msg,tone:'error'});
    } finally {
      setBusy(false);
    }
  };

  return <form className={'audit-form'+(compact?' is-compact':'')} onSubmit={handleSubmit} noValidate>
    {/* Anti-spam honeypot field — visually hidden and unfocusable */}
    <div className="audit-honeypot" aria-hidden="true">
      <label>
        Website URL
        <input
          type="text"
          name="website_url"
          tabIndex={-1}
          autoComplete="off"
          value={websiteUrl}
          onChange={e=>setWebsiteUrl(e.target.value)}
        />
      </label>
    </div>

    {/* Visual Marketplace Selector */}
    <div className="audit-field-group">
      <span className="audit-label">1. Select Your Marketplaces <small className="muted">({selectedMarketplaces.length} selected)</small></span>
      <div className="audit-mkt-grid" role="group" aria-label="Select marketplaces to audit">
        {AUDIT_MARKETPLACES.map(mkt=>{
          const active=selectedMarketplaces.includes(mkt);
          return <button
            key={mkt}
            type="button"
            aria-pressed={active}
            className={'audit-mkt-pill'+(active?' is-active':'')}
            onClick={()=>toggleMarketplace(mkt)}
          >
            {active&&<Check size={13} aria-hidden="true"/>}
            <span>{mkt}</span>
          </button>;
        })}
      </div>
    </div>

    {/* Multi-Language Consultation Selector */}
    <div className="audit-field-group">
      <span className="audit-label"><Globe size={14} aria-hidden="true"/> 2. Preferred Consultation Language</span>
      <div className="audit-lang-row" role="radiogroup" aria-label="Preferred consultation language">
        {AUDIT_LANGUAGES.map(lang=>{
          const active=language===lang.code;
          return <button
            key={lang.code}
            type="button"
            role="radio"
            aria-checked={active}
            className={'audit-lang-pill'+(active?' is-active':'')}
            onClick={()=>setLanguage(lang.code)}
          >
            {lang.label}
          </button>;
        })}
      </div>
    </div>

    {/* Audit Type + Contact Fields */}
    <div className="audit-two-col">
      <label className="audit-input-label">
        <span>Full Name *</span>
        <input
          type="text"
          name="name"
          required
          minLength={2}
          maxLength={150}
          autoComplete="name"
          placeholder="e.g. Priya Nair"
          value={name}
          onChange={e=>setName(e.target.value)}
        />
      </label>

      <label className="audit-input-label">
        <span>Mobile Number (+91) *</span>
        <div className="auth-phone-input-wrap">
          <span className="auth-country-prefix tabular-nums" aria-hidden="true"><Smartphone size={13}/> +91</span>
          <input
            type="tel"
            name="phone"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={10}
            required
            placeholder="98765 43210"
            value={phone}
            onChange={e=>setPhone(e.target.value.replace(/\D/g,'').slice(0,10))}
          />
        </div>
      </label>
    </div>

    <div className="audit-two-col">
      <label className="audit-input-label">
        <span>Work Email <small className="muted">(optional)</small></span>
        <input
          type="email"
          name="email"
          autoComplete="email"
          placeholder="founder@brand.in"
          value={email}
          onChange={e=>setEmail(e.target.value)}
        />
      </label>

      <label className="audit-input-label">
        <span>Audit Focus</span>
        <select name="auditType" value={auditType} onChange={e=>setAuditType(e.target.value as AuditType)}>
          {AUDIT_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
        </select>
      </label>
    </div>

    {error&&<p className="status error" role="alert" style={{margin:0}}>{error}</p>}

    {submittedRef&&<div className="audit-success-card" role="status">
      <CheckCircle2 size={17} aria-hidden="true"/>
      <div>
        <strong>Audit Request Confirmed ({submittedRef})</strong>
        <p className="muted">Our operations specialist will deliver your report in {language} within 48 hours.</p>
      </div>
    </div>}

    <button type="submit" className="button audit-submit-btn" disabled={busy}>
      {busy
        ?<><Loader2 size={16} className="spin"/> Submitting Audit Request…</>
        :<>Get My Free 48-Hour Seller Audit <ArrowRight size={16}/></>}
    </button>

    <p className="audit-privacy-note">
      <ShieldCheck size={13} aria-hidden="true"/> Zero obligation · Confidential account review · Multi-language specialist call
    </p>
  </form>;
}

export function FreeAuditSection({id='free-audit'}:{id?:string}) {
  return <section className="shell section" id={id} aria-labelledby="free-audit-heading">
    <div className="panel audit-section-grid">
      <div className="audit-left-col">
        <span className="kicker"><Clock3 size={13} aria-hidden="true"/> 48-Hour Turnaround · Free Review</span>
        <h2 id="free-audit-heading">Get a 48-Hour Free Seller Account Audit</h2>
        <p className="muted">Share your active marketplaces and preferred language. Our operations team audits your listings, fee leakage, account health, and fulfillment footprint—delivering a clear action plan in 48 hours.</p>

        <ol className="audit-deliverables-list">
          {AUDIT_DELIVERABLES.map(item=><li key={item.code} className="audit-deliverable-item">
            <span className="calc-formula-step tabular-nums">{item.code}</span>
            <div>
              <strong>{item.title}</strong>
              <p className="muted">{item.detail}</p>
            </div>
          </li>)}
        </ol>
      </div>

      <div className="audit-right-col">
        <FreeAuditForm/>
      </div>
    </div>
  </section>;
}
