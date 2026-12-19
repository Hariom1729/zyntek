'use client';
import {useCallback,useEffect,useRef,useState,type ClipboardEvent,type KeyboardEvent} from 'react';
import {AnimatePresence,m} from 'framer-motion';
import {ArrowLeft,ArrowRight,Check,CheckCircle2,Copy,KeyRound,Loader2,Lock,Phone,RefreshCw,ShieldCheck,Smartphone,X} from 'lucide-react';
import {useSafeReducedMotion} from './motion-primitives';
import {pushToast} from './toast-provider';
import {homePathForRole,isPathAllowedForRole} from '@shared/portal-shared';
import {safeInternalRedirect} from '@shared/url-safety';

export type AuthModalOptions={
  returnTo?:string;
  heading?:string;
  subtitle?:string;
  defaultMode?:'quick'|'password';
};

const OPEN_AUTH_EVENT='zyntek:open-auth-modal';
export const AUTH_CHANGED_EVENT='zyntek:auth-changed';

export function openAuthModal(options:AuthModalOptions={}) {
  if(typeof window==='undefined')return;
  window.dispatchEvent(new CustomEvent<AuthModalOptions>(OPEN_AUTH_EVENT,{detail:options}));
}

export function notifyAuthChanged() {
  if(typeof window==='undefined')return;
  window.dispatchEvent(new CustomEvent(AUTH_CHANGED_EVENT));
}

export function GoogleBrandLogo({size=20}:{size?:number}) {
  return <svg className="auth-google-logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
  </svg>;
}

function formatTimer(seconds:number):string {
  const m=Math.floor(seconds/60);
  const s=seconds%60;
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

export function DynamicAuthMethods({
  returnTo='/',
  onSuccess,
  showPasswordToggle=true,
  defaultMode='quick',
  compact=false,
}:{
  returnTo?:string;
  onSuccess?:(redirectTo:string)=>void;
  showPasswordToggle?:boolean;
  defaultMode?:'quick'|'password';
  compact?:boolean;
}) {
  const [mode,setMode]=useState<'quick'|'password'|'google_setup'>(defaultMode);
  const [googleConfigured,setGoogleConfigured]=useState<boolean|null>(null);
  const [googleRedirecting,setGoogleRedirecting]=useState(false);
  const [copiedUri,setCopiedUri]=useState(false);
  const [step,setStep]=useState<'phone'|'otp'>('phone');
  const [phoneInput,setPhoneInput]=useState('');
  const [normalizedPhone,setNormalizedPhone]=useState('');
  const [maskedPhone,setMaskedPhone]=useState('');
  const [otpDigits,setOtpDigits]=useState<string[]>(['','','','','','']);
  const [nameInput,setNameInput]=useState('');
  const [devOtp,setDevOtp]=useState<string|null>(null);
  const [cooldown,setCooldown]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [emailInput,setEmailInput]=useState('');
  const [passwordInput,setPasswordInput]=useState('');

  const digitRefs=useRef<Array<HTMLInputElement|null>>([]);

  useEffect(()=>{
    let active=true;
    fetch('/api/auth/me',{cache:'no-store'})
      .then(res=>res.ok?res.json():null)
      .then(data=>{
        if(active&&data?.providers)setGoogleConfigured(Boolean(data.providers.googleConfigured));
      })
      .catch(()=>{});
    return ()=>{active=false;};
  },[]);

  useEffect(()=>{
    if(cooldown<=0)return;
    const id=window.setInterval(()=>{
      setCooldown(prev=>prev>1?prev-1:0);
    },1000);
    return ()=>window.clearInterval(id);
  },[cooldown]);

  useEffect(()=>{
    if(step==='otp') {
      window.setTimeout(()=>digitRefs.current[0]?.focus(),60);
    }
  },[step]);

  const handleGoogleClick=()=>{
    setError('');
    if(googleConfigured===false) {
      setMode('google_setup');
      pushToast({
        title:'Connect Google OAuth credentials',
        description:'Add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in .env to enable live Google Sign-In, or use Phone OTP right away.',
        tone:'default',
        durationMs:5500,
      });
      return;
    }
    setGoogleRedirecting(true);
    const target=safeInternalRedirect(returnTo,'/');
    window.location.assign(`/api/auth/google?returnTo=${encodeURIComponent(target)}`);
  };

  const callbackUri=typeof window!=='undefined'
    ?`${window.location.origin}/api/auth/google/callback`
    :'http://localhost:3000/api/auth/google/callback';

  const copyCallbackUri=async()=>{
    try {
      await navigator.clipboard.writeText(callbackUri);
      setCopiedUri(true);
      pushToast({title:'Redirect URI copied',description:callbackUri,tone:'success',durationMs:3500});
      window.setTimeout(()=>setCopiedUri(false),2500);
    } catch {
      pushToast({title:'Copy failed',description:'Select and copy the redirect URI manually.',tone:'error'});
    }
  };

  const requestOtp=async(phoneRaw:string)=>{
    const clean=phoneRaw.replace(/\D/g,'').slice(-10);
    if(!/^[6-9]\d{9}$/.test(clean)) {
      const msg='Enter a valid 10-digit Indian mobile number starting with 6–9.';
      setError(msg);
      pushToast({title:'Check mobile number',description:msg,tone:'error'});
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res=await fetch('/api/auth/phone/send-otp',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({phone:clean}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok) {
        const msg=data.error||'Could not send verification code. Try again.';
        setError(msg);
        pushToast({title:'Could not send OTP',description:msg,tone:'error'});
        return;
      }
      setNormalizedPhone(data.phone||`+91${clean}`);
      setMaskedPhone(data.maskedPhone||`+91 ••••• ${clean.slice(-4)}`);
      setStep('otp');
      setOtpDigits(['','','','','','']);
      setCooldown(Number(data.resendCooldownSeconds??30));
      setDevOtp(typeof data.devOtp==='string'?data.devOtp:null);
      pushToast({
        title:'OTP sent to your phone',
        description:typeof data.devOtp==='string'
          ?`Local dev OTP: ${data.devOtp} (sent to ${data.maskedPhone||clean})`
          :`Enter the 6-digit code sent to ${data.maskedPhone||clean}.`,
        tone:'success',
        durationMs:typeof data.devOtp==='string'?9000:5000,
      });
    } catch {
      setError('Network error while sending OTP. Please try again.');
      pushToast({title:'Network error',description:'Could not reach the OTP service.',tone:'error'});
    } finally {
      setBusy(false);
    }
  };

  const handleDigitChange=(index:number,rawVal:string)=>{
    const digits=rawVal.replace(/\D/g,'');
    if(!digits) {
      setOtpDigits(prev=>{const next=[...prev];next[index]='';return next;});
      return;
    }
    if(digits.length>1) {
      const next=[...otpDigits];
      for(let i=0;i<digits.length&&index+i<6;i++) {
        next[index+i]=digits[i];
      }
      setOtpDigits(next);
      const focusIdx=Math.min(5,index+digits.length);
      digitRefs.current[focusIdx]?.focus();
      return;
    }
    setOtpDigits(prev=>{const next=[...prev];next[index]=digits[0];return next;});
    if(index<5)digitRefs.current[index+1]?.focus();
  };

  const handleDigitKeyDown=(index:number,event:KeyboardEvent<HTMLInputElement>)=>{
    if(event.key==='Backspace'&&!otpDigits[index]&&index>0) {
      event.preventDefault();
      setOtpDigits(prev=>{const next=[...prev];next[index-1]='';return next;});
      digitRefs.current[index-1]?.focus();
    } else if(event.key==='ArrowLeft'&&index>0) {
      event.preventDefault();
      digitRefs.current[index-1]?.focus();
    } else if(event.key==='ArrowRight'&&index<5) {
      event.preventDefault();
      digitRefs.current[index+1]?.focus();
    }
  };

  const handleDigitPaste=(event:ClipboardEvent<HTMLInputElement>)=>{
    const pasted=event.clipboardData.getData('text').replace(/\D/g,'').slice(0,6);
    if(!pasted)return;
    event.preventDefault();
    const next=['','','','','',''];
    for(let i=0;i<pasted.length;i++)next[i]=pasted[i];
    setOtpDigits(next);
    digitRefs.current[Math.min(5,pasted.length)]?.focus();
  };

  const verifyOtp=async()=>{
    const code=otpDigits.join('');
    if(!/^\d{6}$/.test(code)) {
      setError('Enter all 6 digits of your verification code.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res=await fetch('/api/auth/phone/verify-otp',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          phone:normalizedPhone||phoneInput,
          otp:code,
          name:nameInput.trim()||undefined,
          returnTo,
        }),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok) {
        const msg=data.error||'Verification failed. Check your OTP and try again.';
        setError(msg);
        pushToast({title:'Verification failed',description:msg,tone:'error'});
        return;
      }
      notifyAuthChanged();
      pushToast({
        title:`Welcome, ${data.user?.name||'back'}!`,
        description:'Phone verified. Unlocking your ZYNTEK experience.',
        tone:'success',
      });
      const destination=typeof data.redirectTo==='string'?safeInternalRedirect(data.redirectTo,'/'):'/';
      if(onSuccess)onSuccess(destination);
      else window.location.assign(destination);
    } catch {
      setError('Network error during verification. Try again.');
      pushToast({title:'Network error',description:'Could not verify your OTP right now.',tone:'error'});
    } finally {
      setBusy(false);
    }
  };

  const submitPasswordLogin=async()=>{
    setBusy(true);
    setError('');
    try {
      const res=await fetch('/api/login',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email:emailInput.trim(),password:passwordInput}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok) {
        const msg=data.error||'Check your email and password.';
        setError(msg);
        pushToast({title:'Sign in failed',description:msg,tone:'error'});
        return;
      }
      notifyAuthChanged();
      pushToast({
        title:'Signed in successfully',
        description:'Redirecting to your workspace…',
        tone:'success',
      });
      const cleanReturn=returnTo?safeInternalRedirect(returnTo,''):'';
      const dest=cleanReturn&&isPathAllowedForRole(cleanReturn,data.role)?cleanReturn:safeInternalRedirect(data.home,homePathForRole(data.role));
      if(onSuccess)onSuccess(dest);
      else window.location.assign(dest);
    } catch {
      setError('Could not complete sign in. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const otpComplete=otpDigits.every(d=>/^\d$/.test(d));

  return <div className={'dynamic-auth-stack'+(compact?' is-compact':'')}>
    {mode==='google_setup'?<div className="google-sheet-card" role="region" aria-label="Sign in with Google">
      <div className="google-sheet-topbar">
        <GoogleBrandLogo size={18}/>
        <span>Sign in with Google</span>
      </div>
      <div className="google-sheet-body">
        <div className="google-sheet-brand-row">
          <span className="google-sheet-app-badge" aria-hidden="true">Z</span>
          <div>
            <strong>Choose an account</strong>
            <p className="muted">to continue to <strong>ZYNTEK</strong></p>
          </div>
        </div>
        <div className="google-sheet-setup-box">
          <p className="google-sheet-setup-title"><Lock size={14}/> Google OAuth 2.0 Client Required</p>
          <p className="muted">Add <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in your <code>.env</code> (and Render Environment) with this Authorized Redirect URI in Google Cloud Console:</p>
          <div className="google-sheet-uri-row">
            <code className="tabular-nums">{callbackUri}</code>
            <button type="button" className="icon-btn" aria-label="Copy Google redirect URI" onClick={()=>void copyCallbackUri()}>
              {copiedUri?<Check size={14}/>:<Copy size={14}/>}
            </button>
          </div>
        </div>
        <p className="google-sheet-disclosure">
          To continue, Google will share your name, email address, language preference, and profile picture with ZYNTEK. Review ZYNTEK&apos;s <a className="text-link" href="/privacy-policy">privacy policy</a> and <a className="text-link" href="/terms">terms of service</a>.
        </p>
        <div className="google-sheet-actions">
          <button type="button" className="button secondary small" onClick={()=>{setMode('quick');setError('');}}>
            <ArrowLeft size={14}/> Back
          </button>
          <button type="button" className="button small" onClick={()=>{setMode('quick');setError('');}}>
            <Smartphone size={14}/> Use Phone OTP instead
          </button>
        </div>
      </div>
    </div>:mode==='quick'?<>
      <div className="auth-google-block">
        <button type="button" className="auth-google-btn" onClick={handleGoogleClick} disabled={busy||googleRedirecting}>
          <span className="auth-google-logo-wrap" aria-hidden="true">
            {googleRedirecting?<Loader2 size={18} className="spin"/>:<GoogleBrandLogo size={20}/>}
          </span>
          <span className="auth-google-label">{googleRedirecting?'Connecting to Google…':'Continue with Google'}</span>
        </button>
        <p className="auth-google-trust">
          <ShieldCheck size={13} aria-hidden="true"/>
          <span>Google OAuth 2.0 &amp; PKCE · Shares only your name, email &amp; profile photo</span>
        </p>
      </div>

      <div className="auth-or-divider" role="separator"><span>or continue with mobile OTP</span></div>

      {step==='phone'?<form className="auth-otp-form" onSubmit={e=>{e.preventDefault();void requestOtp(phoneInput);}}>
        <label className="auth-phone-label">
          <span>Indian Mobile Number</span>
          <div className="auth-phone-input-wrap">
            <span className="auth-country-prefix tabular-nums" aria-hidden="true"><Smartphone size={14}/> +91</span>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              placeholder="98765 43210"
              value={phoneInput}
              onChange={e=>setPhoneInput(e.target.value.replace(/\D/g,'').slice(0,10))}
              required
              aria-label="10-digit Indian mobile number"
            />
          </div>
        </label>
        <button type="submit" className="button auth-submit-btn" disabled={busy||phoneInput.length<10}>
          {busy?<><Loader2 size={16} className="spin"/> Sending OTP…</>:<><Phone size={15}/> Send 6-Digit OTP <ArrowRight size={15}/></>}
        </button>
      </form>:<form className="auth-otp-form" onSubmit={e=>{e.preventDefault();void verifyOtp();}}>
        <div className="auth-otp-meta">
          <span>Code sent to <strong className="tabular-nums">{maskedPhone}</strong></span>
          <button type="button" className="text-link auth-change-phone" onClick={()=>{setStep('phone');setError('');setDevOtp(null);}}>Change number</button>
        </div>

        <div className="auth-otp-boxes" role="group" aria-label="6-digit OTP">
          {otpDigits.map((digit,idx)=><input
            key={idx}
            ref={el=>{digitRefs.current[idx]=el;}}
            type="text"
            inputMode="numeric"
            autoComplete={idx===0?'one-time-code':'off'}
            maxLength={6}
            value={digit}
            aria-label={`OTP digit ${idx+1}`}
            className={'auth-otp-box tabular-nums'+(digit?' is-filled':'')}
            onChange={e=>handleDigitChange(idx,e.target.value)}
            onKeyDown={e=>handleDigitKeyDown(idx,e)}
            onPaste={handleDigitPaste}
          />)}
        </div>

        {devOtp&&<div className="auth-dev-otp-pill tabular-nums">
          <ShieldCheck size={14}/>
          <span>Local Dev OTP: <strong>{devOtp}</strong></span>
          <button type="button" className="text-link" onClick={()=>setOtpDigits(devOtp.split(''))}>Auto-fill</button>
        </div>}

        <label className="auth-optional-name">
          <span>Your Name <small>(optional for new accounts)</small></span>
          <input
            type="text"
            maxLength={120}
            autoComplete="name"
            placeholder="e.g. Aarav Sharma"
            value={nameInput}
            onChange={e=>setNameInput(e.target.value)}
          />
        </label>

        <button type="submit" className="button auth-submit-btn" disabled={busy||!otpComplete}>
          {busy?<><Loader2 size={16} className="spin"/> Verifying…</>:<><CheckCircle2 size={16}/> Verify &amp; Explore <ArrowRight size={15}/></>}
        </button>

        <div className="auth-resend-row tabular-nums">
          {cooldown>0
            ?<span className="muted">Resend code in <strong>{formatTimer(cooldown)}</strong></span>
            :<button type="button" className="text-link" disabled={busy} onClick={()=>void requestOtp(normalizedPhone||phoneInput)}>
              <RefreshCw size={13}/> Resend OTP
            </button>}
        </div>
      </form>}
    </>:<form className="auth-otp-form" onSubmit={e=>{e.preventDefault();void submitPasswordLogin();}}>
      <label>
        <span>Email address</span>
        <input type="email" required autoComplete="email" value={emailInput} onChange={e=>setEmailInput(e.target.value)} placeholder="you@company.in"/>
      </label>
      <label>
        <span>Password</span>
        <input type="password" required autoComplete="current-password" value={passwordInput} onChange={e=>setPasswordInput(e.target.value)} placeholder="Enter password"/>
      </label>
      <button type="submit" className="button auth-submit-btn" disabled={busy}>
        {busy?<><Loader2 size={16} className="spin"/> Signing in…</>:<>Sign in with Password <ArrowRight size={15}/></>}
      </button>
      <div className="auth-resend-row">
        <a className="text-link" href="/forgot-password">Forgot password?</a>
        <a className="text-link" href="/register">Create seller/customer account</a>
      </div>
    </form>}

    {error&&<p className="status error auth-inline-error" role="alert">{error}</p>}

    {showPasswordToggle&&<div className="auth-mode-switch">
      {mode==='quick'
        ?<button type="button" className="text-link" onClick={()=>{setMode('password');setError('');}}>
          <KeyRound size={14}/> Staff / Email Password Login
        </button>
        :<button type="button" className="text-link" onClick={()=>{setMode('quick');setError('');}}>
          <Smartphone size={14}/> Back to Google &amp; Phone OTP
        </button>}
    </div>}
  </div>;
}

export function AuthModalHost() {
  const [open,setOpen]=useState(false);
  const [options,setOptions]=useState<AuthModalOptions>({});
  const reduce=useSafeReducedMotion();

  const close=useCallback(()=>{
    setOpen(false);
  },[]);

  useEffect(()=>{
    const onOpen=(event:Event)=>{
      const detail=(event as CustomEvent<AuthModalOptions>).detail??{};
      setOptions(detail);
      setOpen(true);
    };
    window.addEventListener(OPEN_AUTH_EVENT,onOpen);
    return ()=>window.removeEventListener(OPEN_AUTH_EVENT,onOpen);
  },[]);

  useEffect(()=>{
    if(!open) {
      delete document.documentElement.dataset.authModalOpen;
      return;
    }
    document.documentElement.dataset.authModalOpen='1';
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const onKey=(e:globalThis.KeyboardEvent)=>{
      if(e.key==='Escape')close();
    };
    window.addEventListener('keydown',onKey);
    return ()=>{
      delete document.documentElement.dataset.authModalOpen;
      document.body.style.overflow=previousOverflow;
      window.removeEventListener('keydown',onKey);
    };
  },[open,close]);

  const targetUrl=options.returnTo||(typeof window!=='undefined'?window.location.pathname:'/');

  return <AnimatePresence>
    {open&&<m.div
      className="auth-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zyntek-auth-modal-title"
      initial={reduce?false:{opacity:0}}
      animate={{opacity:1}}
      exit={{opacity:0}}
      transition={{duration:reduce?0.05:0.18}}
      onClick={e=>{if(e.target===e.currentTarget)close();}}
    >
      <m.div
        className="auth-modal-card"
        initial={reduce?false:{opacity:0,y:16,scale:0.97}}
        animate={{opacity:1,y:0,scale:1}}
        exit={reduce?{opacity:0}:{opacity:0,y:10,scale:0.98}}
        transition={{duration:reduce?0.05:0.2}}
      >
        <div className="auth-modal-head">
          <div>
            <h2 id="zyntek-auth-modal-title">{options.heading||'Verify to explore ZYNTEK'}</h2>
            <p className="muted">{options.subtitle||'Sign in in seconds with Google or a 6-digit mobile OTP to unlock live warehouse booking, orders, and seller tools.'}</p>
          </div>
          <button type="button" className="icon-btn auth-modal-close" aria-label="Close sign-in modal" onClick={close}>
            <X size={18}/>
          </button>
        </div>

        <DynamicAuthMethods
          returnTo={targetUrl}
          defaultMode={options.defaultMode??'quick'}
          showPasswordToggle
          onSuccess={destination=>{
            close();
            if(destination&&destination!==window.location.pathname) {
              window.location.assign(destination);
            } else {
              window.location.reload();
            }
          }}
        />
      </m.div>
    </m.div>}
  </AnimatePresence>;
}
