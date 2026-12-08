'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {usePathname} from 'next/navigation';
import Script from 'next/script';
import {motion,useReducedMotion} from 'framer-motion';
import {
  ArrowLeft,ArrowRight,Boxes,Check,CheckCircle2,ClipboardList,Layers3,Loader2,Mail,
  MessageSquare,PackageCheck,PackageOpen,RotateCcw,ShieldCheck,Store,Truck,Warehouse,X,Zap,
} from 'lucide-react';
import {
  crmServices,isPopupAllowedOnPath,isPopupExcludedPath,popupFieldsSchema,popupFieldLabels,
  popupLanguages,type CrmActivityEvent,type PopupField,type PopupSettings,
} from '@/lib/crm-shared';
import type {EnquiryChallenge} from '@/lib/crm-challenge';

type PublicPopupConfig={
  settings:Pick<PopupSettings,'enabled'|'delaySeconds'|'title'|'description'|'successMessage'|'enabledFields'|'requiredFields'|'displayPages'>;
  submitted:boolean;
  challenge?:EnquiryChallenge;
};

const storageKey='zyntekPopupSubmitted';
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

const contactFields=['name','phone','email','city','state'] as const;
const detailsFields:PopupField[]=[
  'company','whatsapp','address','pincode','gst','productCategory','skuCount',
  'monthlyOrders','warehouseCapacity','warehouseLocation','language','message',
];
const fieldAttributes:Partial<Record<PopupField,{placeholder?:string;autoComplete?:string;type?:string;maxLength?:number}>>={
  name:{placeholder:'Your full name',autoComplete:'name',maxLength:150},
  phone:{placeholder:'+91 98765 43210',autoComplete:'tel',type:'tel',maxLength:40},
  email:{placeholder:'you@company.com',autoComplete:'email',type:'email',maxLength:180},
  city:{placeholder:'e.g. Ranchi',autoComplete:'address-level2',maxLength:120},
  state:{placeholder:'e.g. Jharkhand',autoComplete:'address-level1',maxLength:120},
  company:{placeholder:'Business or brand name',autoComplete:'organization',maxLength:160},
  whatsapp:{placeholder:'+91 98765 43210',type:'tel',maxLength:40},
  address:{placeholder:'Street, area, landmark',autoComplete:'street-address',maxLength:500},
  pincode:{placeholder:'e.g. 834001',autoComplete:'postal-code',maxLength:6},
  gst:{placeholder:'15-digit GSTIN',maxLength:24},
  productCategory:{placeholder:'e.g. Apparel',maxLength:160},
  skuCount:{placeholder:'e.g. 50',type:'number'},
  monthlyOrders:{placeholder:'e.g. 1,200',type:'number'},
  warehouseCapacity:{placeholder:'e.g. 20 pallets or 500 sq ft',maxLength:160},
  warehouseLocation:{placeholder:'e.g. Ranchi or Kolkata',maxLength:160},
};
const serviceOptions=[
  {name:crmServices[0],label:'Warehouse Storage',icon:Warehouse},
  {name:crmServices[1],label:'Inventory Management',icon:Boxes},
  {name:crmServices[2],label:'Pick and Pack',icon:PackageOpen},
  {name:crmServices[3],label:'Order Fulfillment',icon:PackageCheck},
  {name:crmServices[6],label:'Dispatch Management',icon:Truck},
  {name:crmServices[7],label:'Return Management',icon:RotateCcw},
  {name:crmServices[4],label:'Product Listing',icon:ClipboardList},
  {name:crmServices[5],label:'Marketplace Account Management',icon:Store},
  {name:crmServices[8],label:'Other',icon:MessageSquare},
];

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
  const [open,setOpen]=useState(false);
  const [submitted,setSubmitted]=useState(false);
  const [busy,setBusy]=useState(false);
  const [step,setStep]=useState(0);
  const [errors,setErrors]=useState<Record<string,string>>({});
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');
  const [values,setValues]=useState<Record<string,string>>({});
  const [privacyAccepted,setPrivacyAccepted]=useState(false);
  const [marketingConsent,setMarketingConsent]=useState(false);
  const [captchaToken,setCaptchaToken]=useState('');
  const [captchaAnswer,setCaptchaAnswer]=useState('');
  const [challengeAttempt,setChallengeAttempt]=useState(0);

  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const form=useRef<HTMLFormElement>(null);
  const sectionTitle=useRef<HTMLHeadingElement>(null);
  const scrollBody=useRef<HTMLDivElement>(null);
  const previousFocus=useRef<HTMLElement|null>(null);
  const pending=useRef(false);
  const started=useRef(false);
  const trackedPath=useRef('');

  const settings=config?.settings;
  const eligible=!suppressed&&!!settings?.enabled&&isPopupAllowedOnPath(pathname,settings.displayPages);
  const visible=open&&eligible;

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
    if(suppressed||isPopupExcludedPath(pathname)||config)return;
    if(storedSubmission()){setSubmitted(true);return;}
    const controller=new AbortController();
    fetch('/api/crm/popup-config',{signal:controller.signal,cache:'no-store'})
      .then(response=>response.ok?response.json():null)
      .then((data:PublicPopupConfig|null)=>{
        if(!data||controller.signal.aborted)return;
        if(data.submitted){markSubmitted();setSubmitted(true);}
        setConfig(data);
      })
      .catch(()=>{});
    return ()=>controller.abort();
  },[pathname,signedIn,config,suppressed]);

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
    const timer=window.setTimeout(()=>{
      if(openedDuringVisit||storedSubmission())return;
      // Avoid covering an in-progress support chat.
      if(document.querySelector('.assistant-panel'))return;
      openedDuringVisit=true;
      setOpen(true);
      trackCrmActivity('popup_opened',{path:pathname,source:'automatic'});
    },settings.delaySeconds*1000);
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
        ?previousFocus.current:trigger.current??document.querySelector<HTMLElement>('.site-header .brand');
      target?.focus({preventScroll:true});
    };
  },[visible]);

  useEffect(()=>{
    if(!success)return;
    dialog.current?.querySelector<HTMLElement>('#crm-popup-title')?.focus({preventScroll:true});
  },[success]);

  if(!settings||!eligible||(!visible&&submitted))return null;
  const {challenge}=config;
  const required=new Set(settings.requiredFields);
  const enabled=new Set(settings.enabledFields);
  const availableDetails=detailsFields.filter(field=>enabled.has(field));
  const locked=challenge?.mode==='unavailable';

  function setField(field:string,value:string) {
    if(!started.current){started.current=true;trackCrmActivity('form_started',{field});}
    setValues(previous=>({...previous,[field]:value}));
    clearError(field);
  }

  function clearError(field:string) {
    setErrors(previous=>({...previous,[field]:''}));
  }

  function changeStep(next:number) {
    setStep(next);
    setError('');
    requestAnimationFrame(()=>{
      scrollBody.current?.scrollTo({top:0,behavior:'instant'});
      sectionTitle.current?.focus({preventScroll:true});
    });
  }

  function validate(fields:readonly PopupField[]) {
    const issues:Record<string,string>={};
    for(const field of fields) {
      const value=values[field]??'';
      if(!value.trim()) {
        if(required.has(field))issues[field]=field==='service'?'Select a service.':`Enter your ${popupFieldLabels[field].toLowerCase()}.`;
        continue;
      }
      const parsed=popupFieldsSchema.shape[field].safeParse(value);
      if(!parsed.success)issues[field]=parsed.error.issues[0].message;
    }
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
    if(step===0) {
      const issues=validate([...contactFields,'service']);
      if(Object.keys(issues).length)showErrors(issues);
      else changeStep(1);
      return;
    }
    const issues=validate(availableDetails);
    if(!privacyAccepted)issues.privacyAccepted='Accept the privacy policy to continue.';
    if(!marketingConsent)issues.marketingConsent='Confirm that we can contact you about this enquiry.';
    if(challenge?.mode==='local'&&!captchaAnswer.trim())issues.captchaAnswer='Enter the answer to the security check.';
    if(Object.keys(issues).length){showErrors(issues);return;}
    if(challenge?.mode==='turnstile'&&!captchaToken){setError('Complete the security check to continue.');return;}

    pending.current=true;
    setBusy(true);
    try {
      const params=new URLSearchParams(location.search);
      const referrer=document.referrer?new URL(document.referrer):null;
      const trafficSource=params.get('utm_source')||referrer?.hostname||'Direct';
      const payload={
        ...values,
        privacyAccepted,marketingConsent,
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
      if(!response.ok||!data)throw new Error(data?.error??'We could not send your enquiry. Please try again.');
      markSubmitted();
      setSuccess(data.message||settings?.successMessage||'');
      setSubmitted(true);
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

  function fieldInput(field:PopupField) {
    const fullWidth=['address','message'].includes(field);
    const props={
      name:field,
      value:values[field]??'',
      required:required.has(field),
      'aria-invalid':!!errors[field],
      'aria-describedby':errors[field]?'enquiry-error-'+field:undefined,
      onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>setField(field,event.target.value),
    };
    return <label key={field} className={fullWidth?'crm-span-full':undefined}>
      <span>{popupFieldLabels[field]}{props.required&&<span className="crm-required" aria-hidden="true"> *</span>}</span>
      {field==='language'?<select {...props}><option value="">Select a language</option>{popupLanguages.map(language=><option key={language}>{language}</option>)}</select>:
        field==='message'?<textarea {...props} rows={3} maxLength={3000} placeholder="Share timelines, handling needs or other details"/>:
          <input {...fieldAttributes[field]} {...props} inputMode={field==='pincode'?'numeric':undefined} min={fieldAttributes[field]?.type==='number'?0:undefined}/>}
      {fieldError(field)}
    </label>;
  }

  function close() {
    if(!pending.current)setOpen(false);
  }

  return <>
    {!submitted&&<button ref={trigger} className="crm-trigger" type="button" aria-haspopup="dialog" onClick={()=>{
      openedDuringVisit=true;
      setOpen(true);
      trackCrmActivity('popup_opened',{path:pathname,source:'tab'});
    }}><MessageSquare size={16}/><span>Enquire Now</span><ArrowRight size={15}/></button>}
    {visible&&<dialog className="crm-popup-card" ref={dialog} aria-labelledby="crm-popup-title"
      onCancel={event=>{event.preventDefault();close();}} onClick={event=>{if(event.target===event.currentTarget)close();}}>
      <div className="crm-popup-shell">
        <button type="button" className="crm-popup-close" aria-label="Close enquiry popup" onClick={close} disabled={busy}><X size={20}/></button>
        {success?<div className="crm-popup-success">
          <motion.span className="crm-success-icon" initial={reduce?false:{scale:.76,opacity:0}} animate={{scale:1,opacity:1}}><CheckCircle2 size={35}/></motion.span>
          <h2 id="crm-popup-title" tabIndex={-1}>Enquiry received</h2>
          <p>{success}</p>
          <button type="button" className="button" onClick={close}>Continue Browsing <ArrowRight size={16}/></button>
        </div>:<form className="crm-popup-form" ref={form} onSubmit={submit} noValidate>
          <div className="crm-popup-body" ref={scrollBody}>
            <header className="crm-popup-head">
              <div className="crm-popup-brand">
                {logo?<img src={logo} alt="" width={29} height={29}/>:<span><Layers3 size={17}/></span>}
                <strong>{brand}</strong>
              </div>
              <p className="crm-popup-eyebrow">Warehouse &amp; ecommerce support</p>
              <h2 id="crm-popup-title" tabIndex={-1}>{settings.title}</h2>
              <p>{settings.description}</p>
              <ul className="crm-popup-benefits">
                <li><Check size={13}/> No obligation</li><li><Zap size={13}/> Fast response</li><li><ShieldCheck size={13}/> Secure information</li>
              </ul>
            </header>
            <input className="crm-honeypot" type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true"
              value={values.website??''} onChange={event=>setValues(previous=>({...previous,website:event.target.value}))}/>
            <motion.section className="crm-popup-step" key={step} initial={reduce?false:{opacity:.45,y:5}} animate={{opacity:1,y:0}} transition={{duration:reduce?0:.2}}>
              <div className="crm-step-heading">
                <h3 tabIndex={-1} ref={sectionTitle}>{step===0?'Your contact details':'Business and storage details'}</h3>
                <span>Step {step+1} of 2</span>
              </div>
              {step===0?<>
                <div className="crm-popup-grid">{contactFields.map(fieldInput)}</div>
                <fieldset className="crm-service-picker" aria-describedby={errors.service?'enquiry-error-service':undefined}>
                  <legend>Service required <span className="crm-required" aria-hidden="true">*</span></legend>
                  <div className="crm-service-grid">{serviceOptions.map(({name,label,icon:Icon})=><label key={name} className="crm-service-option">
                    <input type="radio" name="service" value={name} checked={values.service===name} onChange={()=>setField('service',name)} required aria-invalid={!!errors.service}/>
                    <span className="crm-service-card"><Icon size={18}/><span>{label}</span><Check size={13} className="crm-service-check"/></span>
                  </label>)}</div>
                  {fieldError('service')}
                </fieldset>
              </>:<>
                <div className="crm-popup-grid">{availableDetails.map(fieldInput)}</div>
                <div className="crm-popup-consents">
                  <label><input name="privacyAccepted" type="checkbox" checked={privacyAccepted} aria-invalid={!!errors.privacyAccepted}
                    aria-describedby={errors.privacyAccepted?'enquiry-error-privacyAccepted':undefined}
                    onChange={event=>{setPrivacyAccepted(event.target.checked);clearError('privacyAccepted');}} required/>
                    <span>I agree to the <a href="/privacy-policy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span>
                  </label>{fieldError('privacyAccepted')}
                  <label><input name="marketingConsent" type="checkbox" checked={marketingConsent} aria-invalid={!!errors.marketingConsent}
                    aria-describedby={errors.marketingConsent?'enquiry-error-marketingConsent':undefined}
                    onChange={event=>{setMarketingConsent(event.target.checked);clearError('marketingConsent');}} required/>
                    <span>ZYNTEK may contact me about this enquiry by email, phone or WhatsApp.</span>
                  </label>{fieldError('marketingConsent')}
                </div>
                {challenge?.mode==='local'&&<label className="crm-security"><span>Security check · {challenge.prompt}</span>
                  <input name="captchaAnswer" inputMode="numeric" autoComplete="off" maxLength={2} value={captchaAnswer}
                    aria-invalid={!!errors.captchaAnswer} aria-describedby={errors.captchaAnswer?'enquiry-error-captchaAnswer':undefined}
                    onChange={event=>{setCaptchaAnswer(event.target.value);clearError('captchaAnswer');}} required/>
                  {fieldError('captchaAnswer')}
                </label>}
                {challenge?.mode==='turnstile'&&<TurnstileCheck key={challengeAttempt} challenge={challenge} onToken={setCaptchaToken}/>}
              </>}
            </motion.section>
          </div>
          <footer className="crm-popup-actions">
            {(locked||error)&&<p className="crm-inline-error" role="alert">{locked?'Online enquiries are temporarily unavailable. Please email the team.':error}</p>}
            <div className="crm-popup-buttons">
              {step===1&&<button type="button" className="button secondary crm-popup-back" aria-label="Back to contact details" onClick={()=>changeStep(0)} disabled={busy}><ArrowLeft size={18}/></button>}
              <button type="submit" className="button crm-popup-submit" disabled={busy||locked}>
                {busy?<><Loader2 size={17} className="spin"/> Sending enquiry…</>:step===0?<>Continue <ArrowRight size={17}/></>:<>Get Free Warehouse Consultation <ArrowRight size={17}/></>}
              </button>
            </div>
            <p><ShieldCheck size={13}/> Your details are kept private.{email&&<a href={'mailto:'+email}><Mail size={13}/> Email us</a>}</p>
          </footer>
        </form>}
      </div>
    </dialog>}
  </>;
}
