'use client';
import {Button} from './ui/button';
import {useEffect,useId,useState,useRef,type FormEvent,type ReactNode} from 'react';
import {AnimatePresence,m,useReducedMotion} from 'framer-motion';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {AlertCircle,ArrowLeft,ArrowRight,ArrowUpRight,Building2,CalendarDays,Check,ChevronDown,ChevronRight,Loader2,MapPin,Menu,ShoppingBag,UserRound,Warehouse,X} from 'lucide-react';
import {homePathForRole,isPathAllowedForRole} from '@shared/portal-shared';
import {PDF_TOOLS_MEGA_MENU} from '@shared/pdf-tools-catalog';
import {trackCrmActivity} from './crm-popup';
import {pushToast} from './toast-provider';
import {DynamicAuthMethods,notifyAuthChanged} from './auth-modal';
import {MobileLoginTrigger} from './header-auth';
import {LiveCapacityBar} from './live-capacity-bar';
import {ThemeToggle} from './theme-toggle';
import {LocaleToggle} from './locale-context';
import {AnimatedCard,AnimatedCardBadge,AnimatedCardGrid,CARD_EASE} from './animated-card';
import {MagneticButton,RollingNumber} from './motion-primitives';
type Data=Record<string,any>;
export async function post(path:string,data:unknown) {
  const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result) throw Error(result?.error??'The server did not complete the request. Please try again.');
  return result;
}
export const money=(paise:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format((paise??0)/100);
export function useJob() {
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  async function run(fn:()=>Promise<string|void>) {
    setBusy(true);setFailed(false);setMessage('');
    try {setMessage(await fn()??'');} catch(error) {setMessage((error as Error).message);setFailed(true);} finally {setBusy(false);}
  }
  return {message,busy,failed,run};
}
export function Status({job}:{job:ReturnType<typeof useJob>}) {
  return job.message?<p className={job.failed?'form-error':'form-success'} role={job.failed?'alert':'status'}>{job.failed&&<AlertCircle size={16} aria-hidden="true"/>}<span>{job.message}</span></p>:null;
}
export function BrandLink({label,children}:{label:string;children:ReactNode}) {
  const path=usePathname();
  return <Link className="brand" href="/" aria-label={label} onClick={event=>{
    if(path==='/') {
      event.preventDefault();
      window.scrollTo({top:0,behavior:'smooth'});
    }
  }}>{children}</Link>;
}
export function NavLink({href,children,className}:{href:string;children:ReactNode;className?:string}) {
  const path=usePathname();
  const active=href==='/'?path==='/':path===href||path.startsWith(href+'/');
  return <Link href={href} className={(className?className+' ':'')+'nav-pill-link'} aria-current={active?'page':undefined}>
    {active&&<m.span layoutId="header-nav-pill" className="glide-pill" transition={{type:'spring',stiffness:400,damping:32}}/>}
    <span className="glide-label">{children}</span>
  </Link>;
}
const formData=(event:FormEvent<HTMLFormElement>)=>Object.fromEntries(new FormData(event.currentTarget));
export function StickyHeader({children}:{children:ReactNode}) {
  const [scrolled,setScrolled]=useState(false);
  useEffect(()=>{
    const onScroll=()=>setScrolled(window.scrollY>10);
    onScroll();
    window.addEventListener('scroll',onScroll,{passive:true});
    return ()=>window.removeEventListener('scroll',onScroll);
  },[]);
  return <header className={'site-header'+(scrolled?' scrolled':'')}>{children}</header>;
}
export function ToolsMegaMenu({label='Tools'}:{label?:string}) {
  const [open,setOpen]=useState(false);
  const rootRef=useRef<HTMLDivElement>(null);
  const panelId=useId();

  useEffect(()=>{
    if(!open)return;
    const onDocClick=(event:MouseEvent)=>{
      if(rootRef.current&&!rootRef.current.contains(event.target as Node))setOpen(false);
    };
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){
        setOpen(false);
        const activeEl=document.activeElement as HTMLElement|null;
        if(activeEl&&rootRef.current?.contains(activeEl))activeEl.blur();
      }
    };
    document.addEventListener('mousedown',onDocClick);
    document.addEventListener('keydown',onKey);
    return()=>{
      document.removeEventListener('mousedown',onDocClick);
      document.removeEventListener('keydown',onKey);
    };
  },[open]);

  return <div
    ref={rootRef}
    className={'tools-menu'+(open?' is-open':'')}
    onMouseEnter={()=>setOpen(true)}
    onMouseLeave={()=>setOpen(false)}
    onBlur={e=>{
      if(!e.currentTarget.contains(e.relatedTarget as Node|null))setOpen(false);
    }}
  >
    <NavLink href="/tools" className="tools-menu-trigger">
      {label} <ChevronDown size={13} aria-hidden="true"/>
    </NavLink>
    <button
      type="button"
      className="tools-menu-caret"
      aria-label="Toggle PDF Tools menu"
      aria-expanded={open}
      aria-controls={panelId}
      onClick={()=>setOpen(v=>!v)}
    >
      <ChevronDown size={13} aria-hidden="true"/>
    </button>
    <div id={panelId} className="tools-mega-panel" role="region" aria-label="PDF Tools categories">
      <div className="tools-mega-grid">
        {PDF_TOOLS_MEGA_MENU.map(cat=><div key={cat.id} className="tools-mega-col">
          <Link href={`/tools#${cat.id}`} className="tools-mega-cat" onClick={()=>setOpen(false)}>
            {cat.label}
          </Link>
          <ul>
            {cat.tools.map(tool=><li key={tool.slug}>
              <Link href={`/tools/${tool.slug}`} onClick={()=>setOpen(false)}>{tool.title}</Link>
            </li>)}
          </ul>
        </div>)}
      </div>
      <div className="tools-mega-foot">
        <span>100% browser-local PDF suite — zero files uploaded to server</span>
        <Link href="/tools" className="tools-mega-all" onClick={()=>setOpen(false)}>
          All PDF Tools (33) <ArrowRight size={14} aria-hidden="true"/>
        </Link>
      </div>
    </div>
  </div>;
}

export function MobileNav({items,signedIn=false,showToolsMenu=true}:{items:string[][];signedIn?:boolean;showToolsMenu?:boolean}) {
  const [open,setOpen]=useState(false);
  const toggle=useRef<HTMLButtonElement>(null);
  const closeOnEscape=(event:React.KeyboardEvent)=>{
    if(!open||event.key!=='Escape')return;
    event.preventDefault();
    setOpen(false);
    toggle.current?.focus();
  };
  return <><button ref={toggle} className="icon-btn mobile-toggle" type="button" aria-label={open?'Close navigation':'Open navigation'} aria-controls="mobile-links" aria-expanded={open} onClick={()=>setOpen(!open)} onKeyDown={closeOnEscape}>{open?<X/>:<Menu/>}</button>
    {open&&<nav aria-label="Mobile navigation" className="mobile-drawer" id="mobile-links" onKeyDown={closeOnEscape}>
      {items.map(([label,url])=><a key={url} href={url} onClick={()=>setOpen(false)}>{label}<ChevronRight size={16}/></a>)}
      {showToolsMenu&&<details className="mobile-drawer-tools">
        <summary>PDF Tools (33) <ChevronDown size={15} aria-hidden="true"/></summary>
        <div className="mobile-drawer-tools-list">
          <Link href="/tools" onClick={()=>setOpen(false)}><strong>All PDF Tools →</strong></Link>
          {PDF_TOOLS_MEGA_MENU.map(cat=><div key={cat.id} className="mobile-drawer-tools-cat">
            <Link href={`/tools#${cat.id}`} onClick={()=>setOpen(false)}>{cat.label}</Link>
            <div>
              {cat.tools.slice(0,3).map(t=><Link key={t.slug} href={`/tools/${t.slug}`} onClick={()=>setOpen(false)}>{t.title}</Link>)}
            </div>
          </div>)}
        </div>
      </details>}
      {!signedIn&&<MobileLoginTrigger onTriggered={()=>setOpen(false)}/>}<div className="mobile-drawer-theme"><ThemeToggle variant="menu-item"/><LocaleToggle variant="menu-item"/></div>
    </nav>}</>;
}
export function ContactForm({choices=[],selection='',description='',storage=false}:{choices?:string[];selection?:string;description?:string;storage?:boolean}) {
  const job=useJob();
  return <AnimatedCard as="div" interactive={false} disableParallax className="contact-form-slot"><form className="panel form" onSubmit={event=>{
    event.preventDefault();const data=formData(event), form=event.currentTarget;
    void job.run(async()=>{
      try {
        const result=await post('lead',{...data,source:storage?'storage':selection?'quote':'enquiry'});
        form.reset();
        const msg='Enquiry received. Your reference is '+result.reference+'.';
        pushToast({title:'Enquiry sent',description:msg,tone:'success'});
        return msg;
      } catch(error) {
        const errMsg=error instanceof Error?error.message:'Could not send enquiry.';
        pushToast({title:'Enquiry could not be sent',description:errMsg,tone:'error'});
        throw error;
      }
    });
  }}><h3>{storage?'Send a storage enquiry':'Send an enquiry'}</h3>
    <label>Your name<input name="name" required maxLength={220} autoComplete="name"/></label><label>Email or phone<input name="contact" required maxLength={220}/></label>
    <label>Service<select name="service" defaultValue={selection}><option value="">General enquiry</option>{[...new Set([...(selection?[selection]:[]),...choices])].map(choice=><option key={choice}>{choice}</option>)}</select></label>
    <label>How can we help?<textarea name="message" rows={4} required minLength={3} defaultValue={description} maxLength={3000}/></label>
    <Button disabled={job.busy}>{job.busy?'Sending…':'Send enquiry'}<ArrowRight size={17}/></Button><Status job={job}/>
  </form></AnimatedCard>;
}
type AvailabilityPreview={
  facility:string;
  facilityTitle:string;
  start:string;
  end:string;
  quantity:number;
  closed:boolean;
  availableUnits:{code:string;zone:string;type:string}[];
  totalOpen:number;
  heldCount:number;
  occupiedCount:number;
};

function addDaysISO(base:string,days:number) {
  const [y,m,d]=base.split('-').map(Number);
  const dt=new Date(Date.UTC(y,m-1,d+days));
  return dt.toISOString().slice(0,10);
}

export function StorageJump({facilities,today}:{facilities:{key:string;title:string;mapped?:boolean}[];today?:string}) {
  const minDate=today||new Date().toISOString().slice(0,10);
  const [facility,setFacility]=useState(facilities[0]?.key??'');
  const [start,setStart]=useState(()=>addDaysISO(minDate,1));
  const [end,setEnd]=useState(()=>addDaysISO(minDate,31));
  const [quantity,setQuantity]=useState('2');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [invalid,setInvalid]=useState<'facility'|'start'|'end'|'quantity'>();
  const [result,setResult]=useState<AvailabilityPreview|null>(null);
  const reduce=useReducedMotion();
  const feedbackId=useId();

  const selectedFacility=facilities.find(item=>item.key===facility);

  async function checkAvailability(event:FormEvent<HTMLFormElement>) {
    if(!facilities.length||(selectedFacility&&selectedFacility.mapped===false)) {
      track('availability');
      return;
    }
    event.preventDefault();
    const form=event.currentTarget;
    function markInvalid(field:NonNullable<typeof invalid>,message:string) {
      setInvalid(field);setError(message);
      const control=form.elements.namedItem(field);
      if(control instanceof HTMLElement)control.focus();
    }
    setError('');setInvalid(undefined);
    const qty=Number(quantity);
    if(!facility){markInvalid('facility','Select a warehouse facility to continue.');return;}
    if(!start||!end){markInvalid(!start?'start':'end','Select both start and end dates to check availability.');return;}
    if(start<minDate){markInvalid('start','Start date cannot be earlier than today.');return;}
    if(end<=start){markInvalid('end','End date must be after the start date.');return;}
    if(!Number.isFinite(qty)||qty<1){markInvalid('quantity','Enter a valid storage quantity of 1 or more.');return;}

    setBusy(true);
    try {
      track('availability');
      const qs=new URLSearchParams({start,end}).toString();
      const [availRes,layoutRes]=await Promise.all([
        fetch(`/api/warehouses/${encodeURIComponent(facility)}/availability?${qs}`),
        fetch(`/api/warehouses/${encodeURIComponent(facility)}/layout`),
      ]);
      const availJson=await availRes.json().catch(()=>null);
      const layoutJson=await layoutRes.json().catch(()=>null);
      if(!availRes.ok||!availJson) {
        throw Error(availJson?.error??'Could not retrieve live availability for the selected dates.');
      }
      if(!layoutRes.ok||!layoutJson?.layout) {
        throw Error(layoutJson?.error??'Could not load the warehouse floor layout.');
      }
      const states=availJson.states as Record<string,string>;
      const units=(layoutJson.layout.units??[]) as {code:string;zone?:string;type?:string;state?:string}[];
      const bookable=units.filter(u=>u.state==='open'||states[u.code]);
      const availableUnits=bookable
        .filter(u=>states[u.code]==='available')
        .map(u=>({code:u.code,zone:u.zone||'General',type:u.type||'unit'}));
      const heldCount=Object.values(states).filter(s=>s==='held').length;
      const occupiedCount=Object.values(states).filter(s=>s==='occupied').length;
      setResult({
        facility,
        facilityTitle:selectedFacility?.title??facility,
        start,
        end,
        quantity:qty,
        closed:!!availJson.closed,
        availableUnits,
        totalOpen:bookable.length,
        heldCount,
        occupiedCount,
      });
    } catch(err) {
      setResult(null);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const mapHref=result
    ?`/warehouse-booking/${encodeURIComponent(result.facility)}/map?${new URLSearchParams({start:result.start,end:result.end,quantity:String(result.quantity)})}`
    :`/warehouse-booking${facility?`?facility=${encodeURIComponent(facility)}`:''}`;

  return <m.form
    action="/warehouse-booking"
    className="panel booking-quick booking-card-raised"
    noValidate
    onSubmit={checkAvailability}
    initial={reduce?false:{opacity:0,y:32,scale:0.97}}
    whileInView={reduce?undefined:{opacity:1,y:0,scale:1}}
    viewport={{once:true,amount:.12}}
    transition={{duration:.58,ease:CARD_EASE}}
  >
    <div className="quick-title">
      <AnimatedCardBadge className="service-icon"><CalendarDays size={22}/></AnimatedCardBadge>
      <div>
        <div className="quick-title-heading"><h3>Plan your storage</h3></div>
        <p>{facilities.length?'Check live capacity, open units, and receiving slots before you reserve.':'Send your dates and quantity to our warehouse team.'}</p>
      </div>
    </div>

    <div className="booking-quick-fields">
      <label>
        <span>Facility</span>
        <select name="facility" aria-invalid={invalid==='facility'||undefined} aria-describedby={invalid==='facility'?feedbackId:undefined} value={facility} onChange={e=>{setFacility(e.target.value);setResult(null);setError('');setInvalid(undefined);}}>
          {facilities.length?facilities.map(item=><option key={item.key} value={item.key}>{item.title}</option>):<option value="">Ranchi · Storage enquiry</option>}
        </select>
      </label>

      <div className="split booking-date-pair">
        <label>
          <span>Start date</span>
          <input name="start" aria-invalid={invalid==='start'||undefined} aria-describedby={invalid==='start'?feedbackId:undefined} type="date" min={minDate} value={start} onChange={e=>{setStart(e.target.value);setResult(null);setError('');setInvalid(undefined);}} required/>
        </label>
        <label>
          <span>End date</span>
          <input name="end" aria-invalid={invalid==='end'||undefined} aria-describedby={invalid==='end'?feedbackId:undefined} type="date" min={start||minDate} value={end} onChange={e=>{setEnd(e.target.value);setResult(null);setError('');setInvalid(undefined);}} required/>
        </label>
      </div>

      <label>
        <span>Quantity or positions needed</span>
        <input name="quantity" aria-invalid={invalid==='quantity'||undefined} aria-describedby={invalid==='quantity'?feedbackId:undefined} type="number" min="1" max="500" value={quantity} onChange={e=>{setQuantity(e.target.value);setResult(null);setError('');setInvalid(undefined);}} placeholder="e.g. 10" required/>
      </label>
      {selectedFacility?.mapped!==false&&facility&&<LiveCapacityBar warehouse={facility} start={start} end={end}/>}
    </div>

    <div className="booking-quick-actions">
      <MagneticButton disabled={busy}>
        <button className="button booking-submit-btn" type="submit" disabled={busy} aria-busy={busy}>
          {busy?<><Loader2 size={17} className="spin"/>Checking availability…</>
            :facilities.length?<>Check availability<ArrowUpRight size={17}/></>
            :<>Continue to storage enquiry<ArrowUpRight size={17}/></>}
        </button>
      </MagneticButton>
    </div>

    {error&&<p id={feedbackId} className="form-error booking-feedback" role="alert">{error}</p>}

    <AnimatePresence initial={false} mode="wait">
      {result&&<m.div
        key={`${result.facility}-${result.start}-${result.end}-${result.quantity}`}
        className={'booking-availability-result'+(result.closed||result.availableUnits.length<result.quantity?' is-limited':' is-available')}
        initial={reduce?false:{opacity:0,y:8}}
        animate={{opacity:1,y:0}}
        exit={{opacity:0,y:-4}}
        transition={{duration:.25}}
        role="status"
      >
        <div className="availability-result-head">
          <div>
            <strong>
              {result.closed
                ?'Facility closed for selected dates'
                :result.availableUnits.length>=result.quantity
                  ?<><RollingNumber value={result.availableUnits.length}/> positions available</>
                  :<>Only <RollingNumber value={result.availableUnits.length}/> of <RollingNumber value={result.quantity}/> requested positions open</>}
            </strong>
            <span>{result.facilityTitle} · {result.start} to {result.end}</span>
          </div>
          <span className={'availability-pill'+(result.closed||!result.availableUnits.length?' is-warn':'')}>
            {result.closed?'Closed':result.availableUnits.length>0?'Live match':'Full'}
          </span>
        </div>

        {!result.closed&&result.availableUnits.length>0&&<ul className="availability-unit-chips" aria-label="Sample available storage positions">
          {result.availableUnits.slice(0,6).map(u=><li key={u.code}><i aria-hidden="true"/><span>{u.code}</span><small>{u.zone}</small></li>)}
          {result.availableUnits.length>6&&<li className="more-units">+{result.availableUnits.length-6} more open</li>}
        </ul>}

        <div className="availability-result-foot">
          <small>
            {result.heldCount>0||result.occupiedCount>0
              ?<><RollingNumber value={result.occupiedCount}/> occupied · <RollingNumber value={result.heldCount}/> temporarily held</>
              :<><RollingNumber value={result.totalOpen}/> total bookable units on floor plan</>}
          </small>
          <a className="button small" href={mapHref} onClick={()=>trackCrmActivity('warehouse_map_opened')}>
            <MapPin size={15}/> Open interactive map <ArrowRight size={15}/>
          </a>
        </div>
      </m.div>}
    </AnimatePresence>
  </m.form>;
}
export function AuthForm({register,next}:{register:boolean;next?:string}) {
  const job=useJob();
  const [accountType,setAccountType]=useState<'customer'|'seller'>('customer');
  return <div className="auth-page-shell">
    {!register&&<div className="panel auth-quick-panel">
      <div className="auth-quick-head">
        <h3>Continue with Google or Phone OTP</h3>
        <p className="muted">Fast, passwordless verification for customers and brand teams.</p>
      </div>
      <DynamicAuthMethods returnTo={next||'/'} showPasswordToggle={false}/>
    </div>}
    <form className="panel form narrow" onSubmit={event=>{
      event.preventDefault();const data={...formData(event),...(register?{accountType}:{})};
      void job.run(async()=>{
        try {
          const result=await post(register?'register':'login',data);
          notifyAuthChanged();
          pushToast({
            title:register?'Account created':'Signed in',
            description:'Redirecting to your ZYNTEK dashboard…',
            tone:'success',
          });
          const target=next&&isPathAllowedForRole(next,result.role)?next:(result.home||homePathForRole(result.role));
          location.assign(target);
        } catch(error) {
          pushToast({
            title:register?'Could not create account':'Sign in failed',
            description:error instanceof Error?error.message:'Check your credentials and try again.',
            tone:'error',
          });
          throw error;
        }
      });
    }}><h3>{register?'Create your account':'Email & Password Sign In'}</h3>
      {!register&&<p className="muted" style={{marginTop:-6}}>For staff, admins, and existing email/password accounts.</p>}
      {register&&<div className="auth-account-toggle" role="radiogroup" aria-label="Account type">
        <button type="button" role="radio" aria-checked={accountType==='customer'}
          className={'auth-type-btn'+(accountType==='customer'?' is-active':'')} onClick={()=>setAccountType('customer')}>
          <UserRound size={16} aria-hidden="true"/>
          <span><strong>Customer Account</strong><small>Shop products &amp; services</small></span>
        </button>
        <button type="button" role="radio" aria-checked={accountType==='seller'}
          className={'auth-type-btn'+(accountType==='seller'?' is-active':'')} onClick={()=>setAccountType('seller')}>
          <Building2 size={16} aria-hidden="true"/>
          <span><strong>Seller / Brand Account</strong><small>Book warehouse space &amp; 3PL</small></span>
        </button>
      </div>}
      {register&&<label>Full name<input name="name" required autoComplete="name"/></label>}
      {register&&accountType==='seller'&&<>
        <label>Business / Brand name<input name="businessName" required maxLength={160} placeholder="e.g. Acme Brands Pvt Ltd"/></label>
        <div className="split">
          <label>GSTIN (optional)<input name="gstin" maxLength={15} placeholder="15-digit GSTIN"/></label>
          <label>Preferred warehouse city<input name="warehouseCity" maxLength={80} placeholder="Ranchi / Bangalore"/></label>
        </div>
      </>}
      <label>Email<input name="email" type="email" autoComplete="email" required/></label><label>Password<input name="password" type="password" minLength={register?8:undefined} required autoComplete={register?'new-password':'current-password'}/></label>
      {register&&<p className="muted">Use at least 8 characters including a letter and a number.</p>}
      <button className="button" disabled={job.busy}>{job.busy?'Please wait…':register?(accountType==='seller'?'Create seller account':'Create account'):'Sign in'}<ArrowRight size={16}/></button>
      <Status job={job}/><p style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><a className="text-link" href={(register?'/login':'/register')+(next?'?next='+encodeURIComponent(next):'')}>{register?'Already have an account? Sign in':'New here? Create an account'}</a>{!register&&<a className="text-link" href="/forgot-password">Forgot password?</a>}</p></form>
  </div>;
}
export function PrintReceipt() {
  return <Button variant="secondary" onClick={()=>window.print()}>Print receipt</Button>;
}
export function SignOut() {
  const job=useJob();
  return <><button type="button" className="button secondary small" disabled={job.busy} onClick={()=>job.run(async()=>{await post('logout',{});notifyAuthChanged();pushToast({title:'Signed out',description:'Your session has ended safely.',tone:'default'});location.assign('/');})}>Sign out</button><Status job={job}/></>;
}
let checkoutScript:Promise<void>|undefined;
async function hostedCheckout(data:Data,setState:(value:string)=>void) {
  const isOrder=!String(data.reference??'').startsWith('ZB');
  const finishRedirect=()=>{
    if(isOrder){
      try{localStorage.removeItem('zyntekCart');window.dispatchEvent(new CustomEvent('zyntek-cart-updated'));}catch{}
    }
    location.assign(isOrder?'/account/orders':'/account/bookings?confirmation='+encodeURIComponent(data.reference));
  };
  if(data.sandbox&&data.sandboxPaymentId&&data.sandboxSignature) {
    setState('Verifying signed sandbox payment…');
    try {
      await post('checkout/verify',{order:data.order,payment:data.sandboxPaymentId,signature:data.sandboxSignature});
      finishRedirect();
    } catch(error) {
      setState((error as Error).message+' See your account for updates.');
    }
    return;
  }
  if(!(window as any).Razorpay) checkoutScript??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://checkout.razorpay.com/v1/checkout.js';
    script.onload=()=>resolve();script.onerror=()=>{checkoutScript=undefined;script.remove();reject(Error('Checkout could not load. Try again from your account.'));};document.head.append(script);
  });
  await checkoutScript;
  const isDark=typeof document!=='undefined'&&document.documentElement.dataset.theme==='dark';
  const instance=new (window as any).Razorpay({
    key:data.key,order_id:data.order,amount:data.amount,currency:data.currency,name:document.title.split('|').at(-1)?.trim()||'ZYNTEK',description:data.reference,
    theme:{color:isDark?'#111111':'#262626'},
    handler:async (res:Data)=>{
      setState('Verifying your payment…');
      try {
        await post('checkout/verify',{order:res.razorpay_order_id,payment:res.razorpay_payment_id,signature:res.razorpay_signature});
        finishRedirect();
      } catch(error) {
        setState((error as Error).message+' See your account for updates.');
      }
    },
    modal:{ondismiss:()=>setState('Checkout closed. You can retry from your account before the hold expires.')},
  });
  instance.on('payment.failed',(resp:Data)=>{
    const reason=resp?.error?.description||resp?.error?.reason;
    setState(reason?`Payment failed: ${reason} You can retry in checkout or from your account.`:'Payment did not go through. You can retry in checkout or from your account.');
  });
  instance.open();
}
export function RetryPayment({reference}:{reference:string}) {
  const job=useJob(),[state,setState]=useState('');
  return <><button className="button small" disabled={job.busy} onClick={()=>job.run(async()=>{await hostedCheckout(await post('checkout/retry',{reference}),setState);})}>Retry payment</button><Status job={job}/><p role="status">{state}</p></>;
}
export function QuoteSummary({quote,layered=false}:{quote:Data;layered?:boolean}) {
  return <div className={'quote-summary'+(layered?' layer-stack':'')}><h3>Price breakdown</h3><dl>{quote.lines.map((line:Data,index:number)=><div key={index}><dt>{line.label}</dt><dd>{money(line.amount)}</dd></div>)}<div><dt>Discount</dt><dd>−{money(quote.discount)}</dd></div><div><dt>Tax</dt><dd>{money(quote.tax)}</dd></div>{quote.shipping!=null&&<div><dt>Shipping</dt><dd>{money(quote.shipping)}</dd></div>}<div className="quote-total"><dt>Total</dt><dd>{money(quote.total)}</dd></div>{quote.total!==quote.amount&&<div><dt>Deposit due now</dt><dd>{money(quote.amount)}</dd></div>}</dl>{quote.terms&&<p className="muted">{quote.terms}</p>}</div>;
}
const bookingSteps=['Storage','Dates','Add-ons','Business','Review','Payment','Confirmation'];
export function BookingStepper({step,onBack}:{step:number;onBack:(step:number)=>void}) {
  const reduce=useReducedMotion();
  return <nav className="booking-stepper" aria-label="Warehouse booking progress"><div className="booking-progress-track"><m.span initial={false} animate={{width:(step/(bookingSteps.length-1))*100+'%'}} transition={{duration:reduce?0:.32}}/></div>
    <ol>{bookingSteps.map((label,i)=><li key={label}><button type="button" disabled={i>=step||step>=5} aria-current={i===step?'step':undefined}
      onClick={()=>onBack(i)} title={label}><span>{i<step?<Check size={14}/>:i+1}</span><strong>{label}</strong></button></li>)}</ol></nav>;
}
export function BookingForm({facilities,slots,prefill,paymentReady,sandboxAllowed=false,signedIn,documentsReady}:{facilities:Data[];slots:Data[];prefill:Data;paymentReady:boolean;sandboxAllowed?:boolean;signedIn:boolean;documentsReady:boolean}) {
  const [facility,setFacility]=useState(facilities.find(w=>w.key===prefill.facility)?.key??facilities[0]?.key??'');
  const selected=facilities.find(w=>w.key===facility);
  const [unit,setUnit]=useState(selected?.units.find((u:Data)=>u.key===prefill.unit)?.key??selected?.units[0]?.key??'');
  const [quantity,setQuantity]=useState(prefill.quantity??1),[start,setStart]=useState(prefill.start??''),[end,setEnd]=useState(prefill.end??'');
  const [step,setStep]=useState(0),[quote,setQuote]=useState<Data|null>(null),[original,setOriginal]=useState<Data|null>(null),[state,setState]=useState(''),[hold,setHold]=useState<Data|null>(null);
  const job=useJob(),reduce=useReducedMotion(),form=useRef<HTMLFormElement>(null),heading=useRef<HTMLHeadingElement>(null);
  const availableUnit=selected?.units.find((row:Data)=>row.key===unit);
  const options=slots.filter(row=>row.facility===facility&&(!start||row.date>=start)&&(!end||row.date<end));
  function go(i:number) {
    setStep(i);
    requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
  }
  function proceed(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!form.current||step>=4)return;
    const activeInputs=form.current.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('[data-booking-step="'+step+'"] input, [data-booking-step="'+step+'"] select, [data-booking-step="'+step+'"] textarea');
    for(const field of activeInputs) if(!field.reportValidity())return;
    if(step===1&&start>=end) {void job.run(async()=>{throw Error('The storage end date must be after the start date.');});return;}
    if(step<3){go(step+1);return;}
    const fields=new FormData(form.current);
    const data={...Object.fromEntries(fields),addons:fields.getAll('addon'),deposit:fields.has('deposit'),
      documentKey:fields.get('document')||undefined,whatsappConsent:fields.has('whatsappConsent')};
    void job.run(async()=>{track('availability');const value=await post('quote/booking',data);setQuote(value);setOriginal(data);track('warehouse_quote');go(4);return 'Quote ready. Review the terms before payment.';});
  }
  const prefilledLink='/warehouse-booking?'+new URLSearchParams(Object.entries(original??prefill)
    .filter(([field,value])=>['facility','unit','slot','start','end','quantity'].includes(field)&&typeof value==='string') as [string,string][]);
  return <div className="booking-flow">
    <BookingStepper step={step} onBack={go}/>
    <div className="two-col booking-layout">
      <form ref={form} className="panel form booking-form" noValidate onSubmit={proceed}>
        <m.div key={step} initial={false} animate={reduce?undefined:{opacity:[.72,1],y:[6,0]}} transition={{duration:.26}}>
          <small className="card-meta-inline">Step {step+1} of {bookingSteps.length}</small><h3 ref={heading} tabIndex={-1}>{['Choose your storage','Set storage dates','Choose optional services','Tell us about your business','Review your quote','Complete payment','Booking confirmed'][step]}</h3></m.div>
        <fieldset hidden={step!==0} data-booking-step="0"><legend className="sr-only">Storage</legend>
          <label>Facility<select name="facility" value={facility} onChange={e=>{const next=facilities.find(row=>row.key===e.target.value);setFacility(e.target.value);setUnit(next?.units[0]?.key??'');}}>{facilities.map(w=><option key={w.key} value={w.key}>{w.title}</option>)}</select></label>
          <div className="split"><label>Storage type<select name="unit" value={unit} onChange={e=>setUnit(e.target.value)} required>{selected?.units.map((u:Data)=><option key={u.key} value={u.key}>{u.title}</option>)}</select></label>
            <label>Quantity<input name="quantity" type="number" min={availableUnit?.minimum??1} max={availableUnit?.capacity||undefined} value={quantity} onChange={e=>setQuantity(e.target.value)} required/></label></div>
          {availableUnit?.capacity>0&&<div className="capacity-preview"><progress aria-label="Requested share of configured storage" max={availableUnit.capacity} value={Math.max(0,Number(quantity)||0)}/><span>Configured capacity: {availableUnit.capacity}. Availability is checked for your dates.</span></div>}
        </fieldset>
        <fieldset hidden={step!==1} data-booking-step="1"><legend className="sr-only">Dates</legend>
          <div className="split"><label>Storage start<input name="start" type="date" value={start} onChange={e=>setStart(e.target.value)} required/></label>
            <label>Storage end<input name="end" type="date" min={start||undefined} value={end} onChange={e=>setEnd(e.target.value)} required/></label></div>
          <label>Receiving appointment (IST)<select key={facility} name="slot" defaultValue={prefill.slot} required><option value="">Choose a receiving appointment</option>{options.map(s=><option value={s.key} key={s.key}>{s.date} at {s.time}</option>)}</select></label>
          {!options.length&&<p className="notice">No published receiving appointments match these dates.</p>}
        </fieldset>
        <fieldset hidden={step!==2} data-booking-step="2"><legend className="sr-only">Add-ons</legend>
          {!!selected?.addons?.length?<div className="booking-addons">{selected.addons.map((addon:Data)=><label className="inline-label" key={addon.key}><input name="addon" type="checkbox" value={addon.key}/><span>{addon.title}</span><strong>{money(addon.price*100)}</strong></label>)}</div>:<p>No optional services are listed for this facility.</p>}
          <div className="split"><label>Inbound items<input name="inboundQuantity" type="number" min="0" defaultValue="0"/></label><label>SKU count<input name="skuCount" type="number" min="0" defaultValue="0"/></label></div>
        </fieldset>
        <fieldset hidden={step!==3} data-booking-step="3"><legend className="sr-only">Business details</legend>
          <div className="split"><label>Company name<input name="company" required/></label><label>GSTIN (optional)<input name="gst" maxLength={20}/></label></div>
          <label>Phone with country code<input name="phone" required type="tel" autoComplete="tel" placeholder="+91"/></label>
          <label className="inline-label"><input name="whatsappConsent" type="checkbox"/>Send booking updates on WhatsApp when available</label>
          <label>Goods and handling requirements<textarea name="description" required rows={3}/></label>
          {documentsReady&&signedIn&&<Upload privateFile name="document" label="Supporting document"/>}
          <label>Coupon (optional)<input name="coupon"/></label>
          {!!selected?.depositPercent&&<label className="inline-label"><input name="deposit" type="checkbox"/>{'Pay a '+selected.depositPercent+'% deposit'}</label>}
        </fieldset>
        {step<4&&<div className="actions booking-step-actions">{step>0&&<button type="button" className="button secondary" onClick={()=>go(step-1)}><ArrowLeft size={16}/> Back</button>}
          <button className="button" disabled={job.busy}>{job.busy?'Checking…':step===3?'Get an itemised quote':'Continue'}<ArrowRight size={16}/></button></div>}
        {step>=4&&quote&&<m.div className="booking-review" initial={false} animate={reduce?undefined:{opacity:[.75,1]}} transition={{duration:.3}}>
          <div className="booking-review-header"><span>{quote.facilityName} · {quote.unitTitle}</span><strong>{original?.quantity} units</strong></div>
          <p>Receiving: {quote.appointmentDate} at {quote.time} IST</p><QuoteSummary quote={quote}/>
          {step===4&&<div className="actions booking-step-actions"><button type="button" className="button secondary" onClick={()=>go(3)}><ArrowLeft size={16}/> Edit details</button>
            {!signedIn?<a className="button" href={'/login?next='+encodeURIComponent(prefilledLink)}>Sign in to book</a>:<button type="button" className="button" disabled={(!paymentReady&&!sandboxAllowed)||job.busy} onClick={()=>job.run(async()=>{
              const result=await post('checkout/booking',{...original,token:quote.token});
              setHold(result);go(5);await hostedCheckout(result,setState);
            })}>Accept terms and pay {money(quote.amount)}</button>}</div>}
          {hold&&<div className="notice"><p>Hold expires at {new Date(hold.expiresAt).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})} IST.</p><a className="text-link" href="/account/bookings">Open bookings and payment status</a></div>}
        </m.div>}
        <p role="status">{state}</p><Status job={job}/>
      </form>
      <aside className="panel quote-panel booking-aside layer-stack"><span className="service-icon"><Warehouse size={22}/></span><h3>{selected?.title??'Receiving information'}</h3>
        <p>{selected?.restrictions||'Ask the warehouse team about accepted goods before booking.'}</p>{selected?.openingHours&&<p>Receiving hours: {selected.openingHours} IST</p>}
        {quote&&<p>Available at the time of quote: <strong>{quote.available} {quote.unitTitle}</strong></p>}
        {!paymentReady&&!sandboxAllowed&&<p className="notice">Online payments are awaiting configuration. You can still check availability and get a quote.</p>}
        {!paymentReady&&sandboxAllowed&&<p className="notice">Local Sandbox Mode active: checkout runs signed local verification until live Razorpay keys are configured.</p>}
        <a href="/contact?service=Warehouse%20storage" className="text-link">Request custom storage <ArrowRight size={15}/></a>
      </aside>
    </div>
  </div>;
}
type Item={product:string;variant?:string;service?:boolean;quantity:number};
function getCart():Item[] {
  try {const data=JSON.parse(localStorage.getItem('zyntekCart')??'[]');return Array.isArray(data)?data:[];}catch{return [];}
}
export function CartAdd({product,variants=[],minimum=1,service=false,basePrice,detail=false,initialVariant,onVariantChange}:{product:string;variants?:Data[];minimum?:number;service?:boolean;basePrice?:number;detail?:boolean;initialVariant?:string;onVariantChange?:(key:string)=>void}) {
  const [added,setAdded]=useState(false),[variant,setVariant]=useState(variants.find(v=>v.key===initialVariant)?.key??variants.find(v=>v.stock>=minimum)?.key??variants[0]?.key??'');
  const reduce=useReducedMotion();
  const activeVariant=variants.find(v=>v.key===variant);
  return <div className={'cart-add'+(detail?' catalogue-purchase':'')}>{!!variants.length&&<label>Variant<select value={variant} onChange={e=>{setVariant(e.target.value);setAdded(false);onVariantChange?.(e.target.value);}}>{variants.map(v=><option key={v.key} value={v.key} disabled={!v.stock}>{v.title}{!v.stock?' (out of stock)':''}</option>)}</select></label>}
    {detail&&basePrice!=null&&<m.strong className="variant-price tabular-nums" initial={false} animate={reduce?undefined:{opacity:[.58,1],y:[3,0]}} transition={{duration:.22}}>{money((activeVariant?.price??basePrice)*100)}</m.strong>}
    {detail&&activeVariant&&<span className="variant-availability" role="status">{activeVariant.stock>=minimum?'In stock':'Unavailable in the minimum quantity'}</span>}
    <button type="button" className="button small" disabled={!!variants.length&&(activeVariant?.stock??0)<minimum} onClick={()=>{
      const cart=getCart(),item=cart.find(row=>row.product===product&&!!row.service===service&&row.variant===(variant||undefined));
      if(item&&!service) item.quantity+=minimum;else if(!item) cart.push({product,variant:variant||undefined,service,quantity:minimum});
      localStorage.setItem('zyntekCart',JSON.stringify(cart));setAdded(true);
      window.dispatchEvent(new CustomEvent('zyntek-cart-updated'));
      pushToast({title:'Added to cart',description:activeVariant?.title?`Variant: ${activeVariant.title}`:undefined,tone:'success',action:{label:'View Cart →',href:'/cart'}});
    }}>{added?<Check size={15}/>:<ShoppingBag size={15}/>} {added?'Added to cart':'Add to cart'}</button>{added&&<span aria-live="polite"><a className="text-link" href="/cart">View cart</a></span>}</div>;
}
export function Cart({products,checkout,paymentReady,sandboxAllowed=false,signedIn}:{products:Data[];checkout:boolean;paymentReady:boolean;sandboxAllowed?:boolean;signedIn:boolean}) {
  const [items,setItems]=useState<Item[]|null>(null),[quote,setQuote]=useState<Data|null>(null),[original,setOriginal]=useState<Data|null>(null),[state,setState]=useState(''),[hold,setHold]=useState<Data|null>(null);
  const job=useJob();
  const canPay=paymentReady||sandboxAllowed;
  useEffect(()=>{setItems(getCart());track('cart_open');},[]);
  const update=(next:Item[],toastMsg?:string)=>{setItems(next);setQuote(null);localStorage.setItem('zyntekCart',JSON.stringify(next));window.dispatchEvent(new CustomEvent('zyntek-cart-updated'));if(toastMsg)pushToast({title:toastMsg});};
  if(!items) return <p className="empty" role="status">Loading cart…</p>;
  if(!items.length) return <p className="empty">Your cart is empty. <a className="text-link" href="/products">Browse products</a></p>;
  return <AnimatedCardGrid className="two-col booking-layout" disableParallax><AnimatedCard as="div" interactive={false} disableParallax className="panel">
    {items.map((item,index)=>{const product=products.find(p=>p.key===item.product&&!!p.service===!!item.service);return <div className="cart-line" key={item.product+':'+item.variant}><div><strong>{product?.title??'Unavailable item'}</strong><p>{product?.variants?.find((v:Data)=>v.key===item.variant)?.title}</p></div>
    <label>Quantity<input type="number" min="1" readOnly={item.service} value={item.quantity} onChange={e=>update(items.map((row,i)=>i===index?{...row,quantity:Math.max(1,Number(e.target.value)||1)}:row))}/></label>
    <button type="button" className="button secondary small" onClick={()=>update(items.filter((_,i)=>i!==index),'Removed item from cart')}>Remove</button></div>;})}
    {!checkout&&<a href="/checkout" className="button">Continue to checkout <ArrowRight size={16}/></a>}</AnimatedCard>
    {checkout&&<AnimatedCard as="div" interactive={false} disableParallax className="cart-checkout-slot"><form className="panel form" onChange={()=>setQuote(null)} onSubmit={event=>{event.preventDefault();const data={...formData(event),items};void job.run(async()=>{setQuote(await post('quote/order',data));setOriginal(data);});}}>
      <h3>Delivery and payment</h3>{items.some(item=>!item.service)&&<label>Delivery address<textarea required name="address" rows={3}/></label>}<label>Coupon<input name="coupon"/></label>
      <button className="button secondary" disabled={job.busy}>Review current prices</button><Status job={job}/>{quote&&<QuoteSummary quote={quote} layered/>}
      {!paymentReady&&!sandboxAllowed&&<p className="notice">Online payments are awaiting configuration.</p>}
      {!paymentReady&&sandboxAllowed&&<p className="notice">Sandbox Test Mode: live Razorpay keys are not set in `.env`. Completing payment runs signed local verification.</p>}
      {quote&&(signedIn?<button type="button" className="button" disabled={!canPay||job.busy||!!hold} onClick={()=>job.run(async()=>{const result=await post('checkout/order',{...original,token:quote.token});setHold(result);await hostedCheckout(result,setState);})}>Pay {money(quote.amount)} via Razorpay</button>:<a className="button" href="/login?next=/checkout">Sign in to pay</a>)}
      {hold&&<p className="notice">Stock hold expires at {new Date(hold.expiresAt).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})} IST.</p>}<p role="status">{state}</p>
    </form></AnimatedCard>}</AnimatedCardGrid>;
}
export function Upload({privateFile,name,label}:{privateFile?:boolean;name?:string;label?:string}) {
  const job=useJob(),[url,setUrl]=useState('');
  return <div><label>{label??'Upload an image'}<input type="file" accept={privateFile?'application/pdf,image/jpeg,image/png,image/webp':'image/jpeg,image/png,image/webp'} disabled={job.busy} onChange={event=>{
    const file=event.target.files?.[0];if(!file)return;
    void job.run(async()=>{const result=await fetch('/api/upload/'+(privateFile?'document':'media'),{method:'POST',headers:{'Content-Type':file.type,'x-file-name':file.name.replace(/[^\x20-\x7E]/g,'_')},body:file});const data=await result.json();if(!result.ok)throw Error(data.error);setUrl(privateFile?data.key:data.url);return 'Uploaded. '+(privateFile?'Find the file in your account.':data.url);});
  }}/></label>{name&&<input type="hidden" name={name} value={url}/>}<Status job={job}/></div>;
}
export function ProfileForm({profile}:{profile:Data}) {
  const job=useJob();
  return <form className="panel form narrow" onSubmit={event=>{event.preventDefault();const input=formData(event);void job.run(async()=>{await post('profile',input);return 'Profile saved.';});}}>
    {[['name','Name'],['company','Company'],['gst','GSTIN'],['address','Saved address'],['phone','Phone']].map(([key,label])=><label key={key}>{label}<input name={key} defaultValue={profile[key]??''} required={key==='name'}/></label>)}<button className="button" disabled={job.busy}>Save profile</button><Status job={job}/></form>;
}
const analyticsCookie=()=>document.cookie.split('; ').includes('zyntek_analytics=1');
function identifier(store:Storage,key:string) {
  const previous=store.getItem(key);if(previous) return previous;
  const id=crypto.randomUUID();store.setItem(key,id);return id;
}
export function track(type:string) {
  if(!analyticsCookie()) return;
  try {
    const visitor=identifier(localStorage,'zyntekVisitor'),session=identifier(sessionStorage,'zyntekSession');
    const refer=document.referrer?new URL(document.referrer).hostname:'';
    const source=refer&&refer!==location.hostname?refer:'Direct',device=innerWidth<740?'mobile':innerWidth<1024?'tablet':'desktop';
    void post('analytics',{type,visitor,session,path:location.pathname,source,device}).catch(()=>{});
  } catch { /* Analytics does not affect navigation. */ }
}
export function Consent() {
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    if(analyticsCookie()){
      track('page_view');
      if(location.pathname.startsWith('/services/'))track('service_view');
      if(location.pathname.startsWith('/products/'))track('product_view');
      if(location.pathname==='/products'&&new URLSearchParams(location.search).has('q'))track('product_search');
    } else if(!document.cookie.includes('zyntek_analytics=0')) setOpen(true);
  },[]);
  useEffect(()=>{
    if(location.pathname!=='/cookie-policy') return;
    const handler=()=>setOpen(true);window.addEventListener('zyntek-consent',handler);
    return ()=>window.removeEventListener('zyntek-consent',handler);
  },[]);
  function choose(value:number) {
    document.cookie='zyntek_analytics='+value+'; Path=/; Max-Age=15552000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
    if(value) {track('consent');track('page_view');} else {localStorage.removeItem('zyntekVisitor');sessionStorage.removeItem('zyntekSession');}
    setOpen(false);
  }
  return <>{open&&<aside aria-label="Analytics preferences" className="consent"><strong>Analytics preferences</strong><p>Allow optional analytics to help us improve this site?</p><div className="actions"><Button variant="secondary" size="sm" onClick={()=>choose(0)}>Decline</Button><Button size="sm" onClick={()=>choose(1)}>Allow analytics</Button></div></aside>}</>;
}
export function CookieChoices(){return <button className="button secondary" onClick={()=>window.dispatchEvent(new Event('zyntek-consent'))}>Change analytics preference</button>;}
