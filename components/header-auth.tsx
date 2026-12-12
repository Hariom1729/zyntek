'use client';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import Link from 'next/link';
import {ChevronDown,LayoutDashboard,LogIn,LogOut,Package,ShieldCheck,UserRound} from 'lucide-react';
import {AUTH_CHANGED_EVENT,GoogleBrandLogo,notifyAuthChanged,openAuthModal} from './auth-modal';
import {pushToast} from './toast-provider';
import {portalHeaderInfo} from '@/lib/portal-shared';

export type AuthUserSnapshot={
  id:string;
  name:string;
  email:string|null;
  phone:string|null;
  displayContact:string;
  role:string;
  avatarUrl:string|null;
  authProvider:string;
  home:string;
};

function getInitials(name:string):string {
  const parts=name.trim().split(/\s+/).filter(Boolean);
  if(parts.length>=2)return (parts[0][0]+parts[1][0]).toUpperCase();
  return (parts[0]?.slice(0,2)||'ZY').toUpperCase();
}

function maskContact(contact:string):string {
  if(contact.startsWith('+91')&&contact.length>=10) {
    return `${contact.slice(0,3)} •••• ${contact.slice(-4)}`;
  }
  return contact;
}

export function HeaderAuthControls({
  initialSignedIn,
  initialRole,
}:{
  initialSignedIn:boolean;
  initialRole?:string;
}) {
  const [signedIn,setSignedIn]=useState(initialSignedIn);
  const [role,setRole]=useState<string|undefined>(initialRole);
  const [profile,setProfile]=useState<AuthUserSnapshot|null>(null);
  const [menuOpen,setMenuOpen]=useState(false);
  const [signingOut,setSigningOut]=useState(false);
  const menuRef=useRef<HTMLDivElement>(null);

  const refreshMe=useCallback(async()=>{
    try {
      const res=await fetch('/api/auth/me',{cache:'no-store'});
      if(!res.ok)return;
      const data=await res.json();
      setSignedIn(Boolean(data.authenticated));
      setProfile(data.user??null);
      setRole(data.user?.role??undefined);
    } catch {
      // Keep SSR state cleanly on transient offline error
    }
  },[]);

  useEffect(()=>{
    void refreshMe();
    const onChanged=()=>void refreshMe();
    window.addEventListener(AUTH_CHANGED_EVENT,onChanged);
    return ()=>window.removeEventListener(AUTH_CHANGED_EVENT,onChanged);
  },[refreshMe]);

  useEffect(()=>{
    if(!menuOpen)return;
    const onDocClick=(e:MouseEvent)=>{
      if(menuRef.current&&!menuRef.current.contains(e.target as Node))setMenuOpen(false);
    };
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape')setMenuOpen(false);
    };
    document.addEventListener('mousedown',onDocClick);
    window.addEventListener('keydown',onKey);
    return ()=>{
      document.removeEventListener('mousedown',onDocClick);
      window.removeEventListener('keydown',onKey);
    };
  },[menuOpen]);

  const handleSignOut=async()=>{
    setSigningOut(true);
    try {
      await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      setSignedIn(false);
      setProfile(null);
      setRole(undefined);
      setMenuOpen(false);
      notifyAuthChanged();
      pushToast({
        title:'Signed out',
        description:'You have been securely logged out of ZYNTEK.',
        tone:'default',
      });
      window.location.assign('/');
    } catch {
      pushToast({title:'Could not sign out',description:'Please try again.',tone:'error'});
    } finally {
      setSigningOut(false);
    }
  };

  if(!signedIn) {
    return <button
      type="button"
      className="login-link header-login-trigger"
      onClick={()=>openAuthModal({
        returnTo:typeof window!=='undefined'?window.location.pathname:'/',
        heading:'Sign in to ZYNTEK',
        subtitle:'Continue with Google or verify your Indian mobile number with an instant 6-digit OTP.',
      })}
    >
      <LogIn size={15} aria-hidden="true"/>
      <span>Login</span>
    </button>;
  }

  const portal=portalHeaderInfo(role);
  const displayName=profile?.name||portal.label;
  const subLabel=profile?.displayContact?maskContact(profile.displayContact):portal.badge;
  const bookingsHref=role==='seller'?'/seller/warehouses':'/account/bookings';

  return <div className="header-profile-wrap" ref={menuRef}>
    <button
      type="button"
      className="header-user-pill"
      aria-expanded={menuOpen}
      aria-haspopup="menu"
      onClick={()=>setMenuOpen(o=>!o)}
    >
      {profile?.avatarUrl
        ?<img src={profile.avatarUrl} alt="" className="header-user-avatar" width={24} height={24} referrerPolicy="no-referrer"/>
        :<span className="header-user-initials" aria-hidden="true">{getInitials(displayName)}</span>}
      <span className="header-user-name">{displayName.split(' ')[0]}</span>
      <span className="header-role-badge">{portal.badge}</span>
      <ChevronDown size={13} aria-hidden="true"/>
    </button>

    {menuOpen&&<div className="header-user-menu" role="menu" aria-label="Account menu">
      <div className="header-user-menu-head">
        <strong>{displayName}</strong>
        <small className="tabular-nums">{subLabel}</small>
        {profile?.authProvider==='GOOGLE'&&<span className="header-auth-provider-chip"><GoogleBrandLogo size={12}/> Verified with Google</span>}
        {profile?.authProvider==='PHONE'&&<span className="header-auth-provider-chip"><ShieldCheck size={12}/> Verified via Phone OTP</span>}
      </div>
      <Link role="menuitem" className="header-user-menu-item" href={portal.href} onClick={()=>setMenuOpen(false)}>
        <LayoutDashboard size={15} aria-hidden="true"/>
        <span>{portal.label}</span>
      </Link>
      <Link role="menuitem" className="header-user-menu-item" href={bookingsHref} onClick={()=>setMenuOpen(false)}>
        <Package size={15} aria-hidden="true"/>
        <span>My Bookings &amp; Orders</span>
      </Link>
      <Link role="menuitem" className="header-user-menu-item" href="/account" onClick={()=>setMenuOpen(false)}>
        <UserRound size={15} aria-hidden="true"/>
        <span>Account Profile</span>
      </Link>
      <div className="header-user-menu-sep" role="separator"/>
      <button role="menuitem" type="button" className="header-user-menu-item is-danger" disabled={signingOut} onClick={()=>void handleSignOut()}>
        <LogOut size={15} aria-hidden="true"/>
        <span>{signingOut?'Signing out…':'Sign Out'}</span>
      </button>
    </div>}
  </div>;
}

/**
 * Primary exploration CTA wrapper: if unauthenticated, smoothly opens the dynamic
 * Google + Phone OTP AuthModal with `returnTo={href}` so visitors verify and land
 * straight on the target page. Once authenticated, navigates directly with zero friction.
 */
export function ExploreAuthLink({
  href,
  className,
  children,
  initialSignedIn=false,
  heading,
}:{
  href:string;
  className?:string;
  children:ReactNode;
  initialSignedIn?:boolean;
  heading?:string;
}) {
  const [signedIn,setSignedIn]=useState(initialSignedIn);

  useEffect(()=>{
    let active=true;
    const sync=async()=>{
      try {
        const res=await fetch('/api/auth/me',{cache:'no-store'});
        if(!res.ok)return;
        const data=await res.json();
        if(active)setSignedIn(Boolean(data.authenticated));
      } catch {}
    };
    void sync();
    window.addEventListener(AUTH_CHANGED_EVENT,sync);
    return ()=>{active=false;window.removeEventListener(AUTH_CHANGED_EVENT,sync);};
  },[]);

  return <Link
    href={href}
    className={className}
    onClick={event=>{
      if(!signedIn) {
        event.preventDefault();
        openAuthModal({
          returnTo:href,
          heading:heading||'Verify to explore ZYNTEK',
          subtitle:'Verify quickly with Google or a 6-digit phone OTP to continue right into this experience.',
        });
      }
    }}
  >
    {children}
  </Link>;
}

/** Mobile drawer trigger for Login when logged out. */
export function MobileLoginTrigger({onTriggered}:{onTriggered?:()=>void}) {
  return <button
    type="button"
    className="mobile-drawer-login-btn"
    onClick={()=>{
      onTriggered?.();
      openAuthModal({
        returnTo:typeof window!=='undefined'?window.location.pathname:'/',
        heading:'Sign in to ZYNTEK',
      });
    }}
  >
    <ShieldCheck size={16} aria-hidden="true"/>
    <span>Login with Google / OTP</span>
  </button>;
}
