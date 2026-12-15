'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {usePathname} from 'next/navigation';
import Script from 'next/script';
import {m,useReducedMotion} from 'framer-motion';
import {ArrowRight,CheckCircle2,Layers3,Loader2,Mail,ShieldCheck,X} from 'lucide-react';
import {crmServices,isPopupAllowedOnPath,isPopupExcludedPath,popupFieldLabels,validatePopupQuickField,type CrmActivityEvent,type PopupField,type PopupSettings} from '@shared/crm-constants';
import type {EnquiryChallenge} from '@shared/contracts';
import {pushToast} from './toast-provider';
import {AUTH_CHANGED_EVENT} from './auth-modal';

type PublicPopupConfig={
  settings:Pick<PopupSettings,'enabled'|'delaySeconds'|'title'|'description'|'successMessage'|'enabledFields'|'requiredFields'|'displayPages'>;
  submitted:boolean;
  challenge?:EnquiryChallenge;
};

const storageKey='zyntekPopupSubmitted';
// Resets automatically on full page refresh, while ensuring it appears only once during a session.
let openedDuringVisit=false;

function getVisitorId() {
  try {
    const existing=localStorage.getItem('zyntekVisitor');
    if(existing)return existing;
    const id=crypto.randomUUID();
    localStorage.setItem('zyntekVisitor',id);
    return id;
  } catch {
    return undefined;
  }
}

export function trackCrmActivity(event:CrmActivityEvent,detail?:Record<string,unknown>) {
  try {
    const visitorId=getVisitorId();
    void fetch('/api/crm/activity',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({event,visitorId,pageUrl:location.pathname+location.search,detail}),
      keepalive:true,
    }).catch(()=>{});
  } catch { /* non-blocking */ }
}

const quickFields=['name','phone','email'] as const;
const fieldAttributes:Partial<Record<PopupField,{placeholder?:string;autoComplete?:string;type?:string;maxLength?:number}>>={
  name:{placeholder:'Your full name',autoComplete:'name',maxLength:150},
  phone:{placeholder:'+91 98765 43210',autoComplete:'tel',type:'tel',maxLength:40},
  email:{placeholder:'you@company.com',autoComplete:'email',type:'email',maxLength:180},
};

type Turnstile={
  render:(node:HTMLElement,options:Record<string,unknown>)=>string;
  remove:(id:string)=>void;
};
type TurnstileChallenge=Extract<EnquiryChallenge,{mode:'turnstile'}>;

function TurnstileCheck({challenge,onToken}:{challenge:TurnstileChallenge;onToken:(value:string)=>void}) {
  const node=useRef<HTMLDivElement>(null);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState(false);
  useEffect(()=>{
    const provider=(window as Window&{turnstile?:Turnstile}).turnstile;
    if(!ready||!node.current||!provider)return;
    const id=provider.render(node.current,{
      sitekey:challenge.siteKey,action:challenge.action,size:'flexible',
      callback:(token:string)=>{setError(false);onToken(token);},
      'expired-callback':()=>onToken(''),
      'error-callback':()=>{onToken('');setError(true);},
    });
    return ()=>{provider.remove(id);onToken('');};
  },[challenge,ready,onToken]);
  return <div className="crm-security">
    <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={()=>setReady(true)} onError={()=>setError(true)}/>
    <div ref={node}/>
    {error&&<p className="crm-inline-error" role="alert">The security check could not load. Refresh the page or use the email link below.</p>}
  </div>;
}

function storedSubmission() {
  try {return localStorage.getItem(storageKey)==='1';} catch {return false;}
}
function markSubmitted() {
  try {localStorage.setItem(storageKey,'1');} catch {}
}

export function CustomerLeadPopup({signedIn,brand,logo,email,suppressed=false}:{
  signedIn:boolean;brand:string;logo?:string;email?:string;suppressed?:boolean;
}) {
  const pathname=usePathname()||'/';
  const reduce=useReducedMotion();
  const [config,setConfig]=useState<PublicPopupConfig|null>(null);
  const [isSignedIn,setIsSignedIn]=useState(signedIn);
  const [open,setOpen]=useState(false);
  const [submitted,setSubmitted]=useState(false);
  const [busy,setBusy]=useState(false);
  const [errors,setErrors]=useState<Record<string,string>>({});
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');
  const [values,setValues]=useState<Record<string,string>>({});
  const [contactConsent,setContactConsent]=useState(false);
  const [captchaToken,setCaptchaToken]=useState('');
  const [captchaAnswer,setCaptchaAnswer]=useState('');
  const [challengeAttempt,setChallengeAttempt]=useState(0);

  const dialog=useRef<HTMLDialogElement>(null);
  const form=useRef<HTMLFormElement>(null);
  const previousFocus=useRef<HTMLElement|null>(null);
  const pending=useRef(false);
  const started=useRef(false);
  const trackedPath=useRef('');

  const settings=config?.settings;
  const eligible=!isSignedIn&&!suppressed&&!!settings?.enabled&&isPopupAllowedOnPath(pathname,settings.displayPages);
  const visible=open&&eligible;

  useEffect(()=>{
    setIsSignedIn(signedIn);
    if(signedIn)setOpen(false);
  },[signedIn]);

  useEffect(()=>{
    const syncAuth=()=>{
      fetch('/api/auth/me',{cache:'no-store'})
        .then(r=>r.ok?r.json():null)
        .then((d:{authenticated?:boolean}|null)=>{
          if(d?.authenticated){
            setIsSignedIn(true);
            setOpen(false);
          }
        })
        .catch(()=>{});
    };
    window.addEventListener(AUTH_CHANGED_EVENT,syncAuth);
    return ()=>window.removeEventListener(AUTH_CHANGED_EVENT,syncAuth);
  },[]);

  useEffect(()=>{
    if(trackedPath.current===pathname)return;
    trackedPath.current=pathname;
    if(pathname.startsWith('/services/'))trackCrmActivity('service_viewed',{slug:pathname.slice('/services/'.length)});
    else if(pathname.startsWith('/products/'))trackCrmActivity('product_viewed',{slug:pathname.slice('/products/'.length)});
    else if(/^\/warehouse-booking\/[^/]+\/map$/.test(pathname))trackCrmActivity('warehouse_map_opened',{path:pathname});
  },[pathname]);

  useEffect(()=>{
    const onClick=(event:MouseEvent)=>{
      const link=(event.target as HTMLElement|null)?.closest('a[href*="wa.me"]');
      if(link)trackCrmActivity('whatsapp_clicked');
    };
    document.addEventListener('click',onClick);
    return ()=>document.removeEventListener('click',onClick);
  },[]);

  useEffect(()=>{
    if(isSignedIn||suppressed||isPopupExcludedPath(pathname)||config)return;
    if(storedSubmission()){setSubmitted(true);return;}
    const controller=new AbortController();
    let idleId=0;
    let timerId=0;
    const loadPopup=()=>{
      fetch('/api/crm/popup-config',{signal:controller.signal,cache:'no-store'})
        .then(response=>response.ok?response.json():null)
        .then((data:PublicPopupConfig|null)=>{
          if(!data||controller.signal.aborted)return;
          if(data.submitted){markSubmitted();setSubmitted(true);}
          setConfig(data);
        })
        .catch(()=>{});
    };
    if(typeof window.requestIdleCallback==='function') {
      idleId=window.requestIdleCallback(loadPopup,{timeout:1200});
    } else {
      timerId=window.setTimeout(loadPopup,450);
    }
    return ()=>{
      controller.abort();
      if(idleId&&typeof window.cancelIdleCallback==='function')window.cancelIdleCallback(idleId);
      if(timerId)window.clearTimeout(timerId);
    };
  },[pathname,isSignedIn,config,suppressed]);

  useEffect(()=>{
    const onStorage=(event:StorageEvent)=>{
      if(event.key===storageKey&&event.newValue==='1'){
        setSubmitted(true);
        setOpen(false);
      }
    };
    window.addEventListener('storage',onStorage);
    return ()=>window.removeEventListener('storage',onStorage);
  },[]);

  useEffect(()=>{
    if(!eligible||submitted||openedDuringVisit||!settings)return;
    const delayMs=Math.min(3500,Math.max(1500,(settings.delaySeconds||3)*1000));
    const timer=window.setTimeout(()=>{
      if(openedDuringVisit||storedSubmission())return;
      if(document.querySelector('.assistant-panel')||document.documentElement.dataset.authModalOpen==='1'||document.querySelector('[role="dialog"]'))return;
      openedDuringVisit=true;
      setOpen(true);
      trackCrmActivity('popup_opened',{path:pathname,source:'automatic'});
    },delayMs);
    return ()=>window.clearTimeout(timer);
  },[eligible,settings,submitted,pathname]);

  useEffect(()=>{
    const node=dialog.current;
    if(!visible||!node)return;
    previousFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    node.showModal();
    document.documentElement.classList.add('crm-dialog-open');
    const heading=node.querySelector<HTMLElement>('#crm-popup-title');
    heading?.focus({preventScroll:true});
    return ()=>{
      if(node.open)node.close();
      document.documentElement.classList.remove('crm-dialog-open');
      const target=previousFocus.current?.isConnected&&previousFocus.current!==document.body
        ?previousFocus.current:document.querySelector<HTMLElement>('.site-header .brand');
      target?.focus({preventScroll:true});
    };
  },[visible]);

  useEffect(()=>{
    if(!success)return;
    dialog.current?.querySelector<HTMLElement>('#crm-popup-title')?.focus({preventScroll:true});
  },[success]);

  if(!settings||!eligible||!visible)return null;
  const {challenge}=config;
  const locked=challenge?.mode==='unavailable';

  function setField(field:string,value:string) {
    if(!started.current){started.current=true;trackCrmActivity('form_started',{field});}
    setValues(previous=>({...previous,[field]:value}));
    clearError(field);
  }

  function clearError(field:string) {
    setErrors(previous=>({...previous,[field]:''}));
  }

  function validateQuick() {
    const issues:Record<string,string>={};
    for(const field of quickFields) {
      const value=values[field]??'';
      if(!value.trim()) {
        issues[field]=`Enter your ${popupFieldLabels[field].toLowerCase()}.`;
        continue;
      }
      const msg=validatePopupQuickField(field,value);
      if(msg)issues[field]=msg;
    }
    if(!contactConsent)issues.contactConsent='Confirm that ZYNTEK may contact you about your enquiry.';
    if(challenge?.mode==='local'&&!captchaAnswer.trim())issues.captchaAnswer='Enter the answer to the security check.';
    return issues;
  }

  function showErrors(issues:Record<string,string>) {
    setErrors(issues);
    const first=Object.keys(issues)[0];
    if(first)requestAnimationFrame(()=>form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus());
  }

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(pending.current||locked)return;
    setError('');
    const issues=validateQuick();
    if(Object.keys(issues).length){showErrors(issues);return;}
    if(challenge?.mode==='turnstile'&&!captchaToken){setError('Complete the security check to continue.');return;}

    pending.current=true;
    setBusy(true);
    try {
      const params=new URLSearchParams(location.search);
      const referrer=document.referrer?new URL(document.referrer):null;
      const trafficSource=params.get('utm_source')||referrer?.hostname||'Direct';
      const payload={
        name:values.name?.trim()??'',
        phone:values.phone?.trim()??'',
        email:values.email?.trim()??'',
        message:values.message?.trim()??'',
        city:'India',
        state:'India',
        service:crmServices[0],
        privacyAccepted:true,
        marketingConsent:true,
        captchaToken:challenge?.mode==='local'?challenge.token:captchaToken,
        captchaAnswer,
        visitorId:getVisitorId(),
        pageUrl:(location.origin+location.pathname+location.search).slice(0,500),
        trafficSource:trafficSource.slice(0,180),
        utmSource:params.get('utm_source')?.slice(0,120),
        utmMedium:params.get('utm_medium')?.slice(0,120),
        utmCampaign:params.get('utm_campaign')?.slice(0,120),
        utmTerm:params.get('utm_term')?.slice(0,120),
        utmContent:params.get('utm_content')?.slice(0,120),
      };
      const response=await fetch('/api/crm/popup-submit',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),
      });
      const data=await response.json().catch(()=>null);
      if(!response.ok||!data)throw new Error(data?.error??'We could not send your details. Please try again.');
      markSubmitted();
      const okMsg=data.message||settings?.successMessage||'Thank you. Our team will contact you shortly.';
      setSuccess(okMsg);
      setSubmitted(true);
      pushToast({title:'Details received',description:okMsg,tone:'success',durationMs:5500});
    } catch(err) {
      setError((err as Error).message);
      if(challenge?.mode==='turnstile')setChallengeAttempt(previous=>previous+1);
      if(challenge?.mode==='local'){
        const refreshed=await fetch('/api/crm/popup-config',{cache:'no-store'})
          .then(res=>res.ok?res.json():null).catch(()=>null);
        if(refreshed?.challenge){setConfig(refreshed);setCaptchaAnswer('');}
      }
    } finally {
      pending.current=false;
      setBusy(false);
    }
  }

  function fieldError(field:string) {
    return errors[field]?<small className="crm-inline-error" id={'enquiry-error-'+field} role="alert">{errors[field]}</small>:null;
  }

  function close() {
    if(!pending.current)setOpen(false);
  }

  return <dialog className="crm-popup-card" ref={dialog} aria-labelledby="crm-popup-title"
    onCancel={event=>{event.preventDefault();close();}} onClick={event=>{if(event.target===event.currentTarget)close();}}>
    <div className="crm-popup-shell">
      <button type="button" className="crm-popup-close" aria-label="Close enquiry popup" onClick={close} disabled={busy}><X size={20}/></button>
      {success?<div className="crm-popup-success">
        <m.span className="crm-success-icon" initial={reduce?false:{scale:.76,opacity:0}} animate={{scale:1,opacity:1}}><CheckCircle2 size={35}/></m.span>
        <h2 id="crm-popup-title" tabIndex={-1}>Thank you</h2>
        <p>{success}</p>
        <button type="button" className="button" onClick={close}>Continue Browsing <ArrowRight size={16}/></button>
      </div>:<form className="crm-popup-form" ref={form} onSubmit={submit} noValidate>
        <div className="crm-popup-body">
          <header className="crm-popup-head">
            <div className="crm-popup-brand">
              {logo?<img src={logo} alt="" width={29} height={29}/>:<span><Layers3 size={17}/></span>}
              <strong>{brand}</strong>
            </div>
            <h2 id="crm-popup-title" tabIndex={-1}>Connect with {brand}</h2>
            <p>Share your name, phone number, and email so our team can reach out with tailored warehousing and fulfillment support.</p>
          </header>
          <input className="crm-honeypot" type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true"
            value={values.website??''} onChange={event=>setValues(previous=>({...previous,website:event.target.value}))}/>
          <section className="crm-popup-step">
            <div className="crm-popup-grid">
              {quickFields.map(field=><label key={field} className={field==='email'?'crm-span-full':undefined}>
                <span>{popupFieldLabels[field]}<span className="crm-required" aria-hidden="true"> *</span></span>
                <input {...fieldAttributes[field]} name={field} value={values[field]??''} required
                  aria-invalid={!!errors[field]} aria-describedby={errors[field]?'enquiry-error-'+field:undefined}
                  onChange={event=>setField(field,event.target.value)}/>
                {fieldError(field)}
              </label>)}
              <label className="crm-span-full">
                <span>Requirement note (optional)</span>
                <textarea name="message" rows={2} maxLength={3000} value={values.message??''}
                  placeholder="Share warehouse city, pallet needs, or preferred callback time"
                  onChange={event=>setField('message',event.target.value)}/>
              </label>
            </div>
            <div className="crm-popup-consents">
              <label><input name="contactConsent" type="checkbox" checked={contactConsent} aria-invalid={!!errors.contactConsent}
                aria-describedby={errors.contactConsent?'enquiry-error-contactConsent':undefined}
                onChange={event=>{setContactConsent(event.target.checked);clearError('contactConsent');}} required/>
                <span>I agree to the <a href="/privacy-policy" target="_blank" rel="noreferrer">Privacy Policy</a> and allow {brand} to contact me via phone or email.</span>
              </label>{fieldError('contactConsent')}
            </div>
            {challenge?.mode==='local'&&<label className="crm-security"><span>Security check · {challenge.prompt}</span>
              <input name="captchaAnswer" inputMode="numeric" autoComplete="off" maxLength={2} value={captchaAnswer}
                aria-invalid={!!errors.captchaAnswer} aria-describedby={errors.captchaAnswer?'enquiry-error-captchaAnswer':undefined}
                onChange={event=>{setCaptchaAnswer(event.target.value);clearError('captchaAnswer');}} required/>
              {fieldError('captchaAnswer')}
            </label>}
            {challenge?.mode==='turnstile'&&<TurnstileCheck key={challengeAttempt} challenge={challenge} onToken={setCaptchaToken}/>}
          </section>
        </div>
        <footer className="crm-popup-actions">
          {(locked||error)&&<p className="crm-inline-error" role="alert">{locked?'Online enquiries are temporarily unavailable. Please email the team.':error}</p>}
          <div className="crm-popup-buttons">
            <button type="submit" className="button crm-popup-submit" disabled={busy||locked}>
              {busy?<><Loader2 size={17} className="spin"/> Sending details…</>:<>Request Callback <ArrowRight size={17}/></>}
            </button>
          </div>
          <p><ShieldCheck size={13}/> Only visible to the {brand} admin team.{email&&<a href={'mailto:'+email}><Mail size={13}/> Email us</a>}</p>
        </footer>
      </form>}
    </div>
  </dialog>;
}
