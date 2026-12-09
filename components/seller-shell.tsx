'use client';
import {useEffect,useState,type ReactNode} from 'react';
import Link from 'next/link';
import {ArrowUpRight,BadgeCheck,Boxes,Command,FileCheck2,LayoutGrid,Menu,PanelLeftClose,ReceiptText,ShieldAlert,ShieldCheck,Truck,Warehouse,X} from 'lucide-react';
import {isAdminRole,SELLER_STATUS_LABEL,type SellerProfileDto} from '@/lib/portal-shared';
import {SignOut} from './interactive';
import {ThemeToggle,useThemeMode} from './theme-toggle';

const sellerNav=[
  ['','Overview',LayoutGrid],
  ['verification','KYC & Verification',FileCheck2],
  ['warehouses','My Warehouse Slots',Warehouse],
  ['inventory','Live Inventory & Sync',Boxes],
  ['inbound','Inbound ASNs & Docks',Truck],
  ['billing','Billing & GST Invoices',ReceiptText],
] as const;

export function SellerShell({
  section,
  brand,
  user,
  sellerProfile,
  children,
}:{
  section:string;
  brand:string;
  user:{name:string;email:string;role:string};
  sellerProfile:SellerProfileDto|null;
  children:ReactNode;
}) {
  const [collapsed,setCollapsed]=useState(false);
  const [mobile,setMobile]=useState(false);
  const {theme}=useThemeMode();
  const dark=theme==='dark';

  useEffect(()=>{setCollapsed(localStorage.getItem('zyntekSellerCollapsed')==='1');},[]);
  useEffect(()=>{
    if(!mobile)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setMobile(false);};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[mobile]);

  const status=sellerProfile?.verificationStatus??'UNVERIFIED';
  const verified=status==='VERIFIED';
  const admin=isAdminRole(user.role);
  const initials=user.name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()||'SL';
  const title=sellerNav.find(([k])=>k===section)?.[1]??'Seller Hub';

  return <main id="main" className={'ops-shell'+(collapsed?' ops-collapsed':'')+(dark?' ops-dark':'')}>
    <a href="#seller-content" className="skip">Skip to Seller Hub content</a>
    {mobile&&<button type="button" aria-label="Close sidebar" className="ops-backdrop" onClick={()=>setMobile(false)}/>}
    <aside className={'ops-sidebar'+(mobile?' mobile-open':'')}>
      <div className="ops-brand">
        <Link href="/seller"><span className="brand-mark"><Command size={19}/></span><span>{brand}</span></Link>
        <button type="button" className="icon-btn ops-collapse" title={collapsed?'Expand sidebar':'Collapse sidebar'}
          aria-label={collapsed?'Expand sidebar':'Collapse sidebar'}
          onClick={()=>{localStorage.setItem('zyntekSellerCollapsed',collapsed?'0':'1');setCollapsed(!collapsed);}}>
          <PanelLeftClose size={17}/>
        </button>
        <button type="button" className="icon-btn ops-mobile-close" aria-label="Close sidebar" onClick={()=>setMobile(false)}><X size={18}/></button>
      </div>

      <nav aria-label="Seller Hub navigation">
        <div className="ops-nav-group">
          <span>Seller Workspace</span>
          {sellerNav.map(([key,label,Icon])=>{
            const href='/seller'+(key?'/'+key:'');
            return <Link key={key} href={href} aria-current={section===key?'page':undefined} aria-label={label} title={label}>
              <Icon size={17}/><span>{label}</span>
            </Link>;
          })}
        </div>
        <div className="ops-nav-group">
          <span>Shortcuts</span>
          <Link href="/warehouse-booking"><Warehouse size={17}/><span>Book Warehouse Space</span></Link>
          <Link href="/account"><BadgeCheck size={17}/><span>Retail Orders &amp; Account</span></Link>
          {admin&&<Link href="/admin"><ShieldCheck size={17}/><span>Admin Control Center</span></Link>}
        </div>
      </nav>

      <div className="ops-sidebar-footer">
        <Link href="/">View website <ArrowUpRight size={15}/></Link>
      </div>
    </aside>

    <div className="ops-main">
      <header className="ops-topbar">
        <button type="button" className="icon-btn ops-menu" aria-label="Open seller sidebar" aria-expanded={mobile} onClick={()=>setMobile(true)}>
          <Menu size={19}/>
        </button>
        <div className="portal-topbar-meta">
          <span className="portal-role-badge">Seller Hub</span>
          <span className={'status '+(verified?'positive':'')}>
            {verified?<ShieldCheck size={13}/>:<ShieldAlert size={13}/>} {SELLER_STATUS_LABEL[status]}
          </span>
        </div>
        <div className="ops-top-actions">
          <ThemeToggle/>
          <details className="ops-profile">
            <summary><span className="ops-avatar">{initials}</span><span>{sellerProfile?.businessName||user.name}</span></summary>
            <div className="ops-profile-menu">
              <Link href="/seller/verification">Business KYC Profile</Link>
              <Link href="/account/profile">Account settings</Link>
              <SignOut/>
            </div>
          </details>
        </div>
      </header>

      <div className="ops-content dashboard-content" id="seller-content" tabIndex={-1}>
        <div className="ops-crumb"><Link href="/seller">Seller Hub</Link><span>/</span><span>{title}</span></div>
        <div className="dash-title">
          <div><span className="kicker">{sellerProfile?.businessName||user.email}</span><h1>{title}</h1></div>
          <Link href="/warehouse-booking" className="button small">Book More Space <ArrowUpRight size={15}/></Link>
        </div>
        {children}
      </div>
    </div>
  </main>;
}
