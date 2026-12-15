'use client';
import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import Link from 'next/link';
import {ArrowRight,ArrowUpRight,BadgeCheck,Building2,CheckCircle2,Command,Download,FileText,LayoutGrid,MapPin,Menu,MessageSquare,PanelLeftClose,ShieldCheck,ShoppingBag,Ticket,UserRound,Warehouse,X} from 'lucide-react';
import {BUSINESS_TYPES,isAdminRole,isSellerRole,roleLabel,type SellerProfileDto} from '@shared/portal-shared';
import type {GatePassClientData} from '@shared/logistics-shared';
import {ThemeToggle,useThemeMode} from './theme-toggle';
import {AccountSecurityCard} from './account-security';
import {GatePassCard} from './gate-pass';
import {money,post,ProfileForm,SignOut} from './interactive';
import {FieldHint,HelpModeToggle,InfoTip,PageGuideCard,SectionHeader} from './dashboard-clarity';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {RollingNumber} from './motion-primitives';

type CustomerOrderRow={
  key:string;
  status:string;
  total?:number;
  amount?:number;
  createdAt:string;
  paidAt?:string;
  paymentId?:string;
  receipt?:string;
  paymentVerified?:boolean;
  invoiceNumber?:string;
  items?:Array<{title:string;quantity:number;unitPrice:number}>;
};

type CustomerLeadRow={
  key:string;
  status:string;
  service?:string;
  message?:string;
  contact?:string;
  createdAt:string;
};

type CustomerTicketRow={
  key:string;
  title:string;
  status:string;
  description?:string;
  reply?:string;
  reference?:string;
  createdAt:string;
  thread?:Array<{author:string;role:string;text:string;at:string}>;
};

type CustomerBookingRow={
  key:string;
  facilityName?:string;
  status:string;
  start:string;
  end:string;
  quantity?:number;
  received?:number;
  balance?:number;
  total?:number;
  amount?:number;
  receipt?:string;
  receivingAddress?:string;
  positionCodes?:string[];
  razorpayPaymentId?:string;
  gatePass?:GatePassClientData;
  mapped?:boolean;
};

type CustomerPortalInitial={
  user:{
    id:string;
    name:string;
    email:string;
    role:string;
    emailVerifiedAt:string|null;
    phoneVerifiedAt:string|null;
  };
  profile:Record<string,any>|null;
  addresses:Array<{id:string;address:string;city:string;state:string;pincode:string;isPrimary:boolean}>;
  orders:CustomerOrderRow[];
  payments:Array<{key:string;receipt:string;reference:string;amount:number;refunded?:number;status:string;paidAt:string;invoice?:Record<string,any>}>;
  leads:CustomerLeadRow[];
  tickets:CustomerTicketRow[];
  bookings:CustomerBookingRow[];
  sellerProfile:SellerProfileDto|null;
};

const navItems=[
  ['','Home',LayoutGrid],
  ['orders','My Orders',ShoppingBag],
  ['services','Service Quotes',FileText],
  ['support','Help & Support',Ticket],
  ['bookings','Storage Passes',Warehouse],
  ['profile','Profile & Addresses',UserRound],
] as const;

const orderSteps=[
  ['placed','Ordered'],
  ['paid','Paid'],
  ['packed','Packed'],
  ['shipped','Shipped'],
  ['completed','Delivered'],
] as const;
function orderStageIndex(status:string):number {
  const s=status.toLowerCase();
  if(s==='completed'||s==='delivered')return 4;
  if(s==='shipped')return 3;
  if(s==='packed'||s==='confirmed')return 2;
  if(s==='paid')return 1;
  return 0;
}

export function CustomerPortal({
  initial,
  section,
  brand,
  upgradeOpen=false,
  children,
}:{
  initial:CustomerPortalInitial;
  section:string;
  brand:string;
  upgradeOpen?:boolean;
  children?:ReactNode;
}) {
  const [data,setData]=useState(initial);
  const [showSellerModal,setShowSellerModal]=useState(upgradeOpen);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');

  // Seller application form
  const [bizName,setBizName]=useState(initial.profile?.company||'');
  const [bizType,setBizType]=useState<string>('Proprietorship');
  const [gstin,setGstin]=useState(initial.profile?.gst||'');
  const [warehouseCity,setWarehouseCity]=useState('Ranchi');
  const [regAddress,setRegAddress]=useState(initial.profile?.address||'');

  // Ticket creation & reply
  const [ticketTitle,setTicketTitle]=useState('');
  const [ticketDesc,setTicketDesc]=useState('');
  const [ticketRef,setTicketRef]=useState('');
  const [replyText,setReplyText]=useState<Record<string,string>>({});

  const [collapsed,setCollapsed]=useState(false);
  const [mobile,setMobile]=useState(false);
  const {theme}=useThemeMode();
  const dark=theme==='dark';

  useEffect(()=>{
    try{setCollapsed(localStorage.getItem('zyntekCustomerCollapsed')==='1');}catch{}
  },[]);
  useEffect(()=>{
    if(!mobile)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setMobile(false);};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[mobile]);

  const admin=isAdminRole(data.user.role);
  const seller=isSellerRole(data.user.role);
  const initials=data.user.name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()||'CU';

  async function verifyContact(field:'email'|'phone') {
    setBusy(true);setError('');setNotice('');
    try{
      const updated=await post('account/verify-contact',{field});
      setData(cur=>({...cur,user:{...cur.user,...updated}}));
      setNotice(field==='email'?'Email address verified.':'Phone number marked verified.');
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy(false);
    }
  }

  async function submitSellerApplication(e:FormEvent) {
    e.preventDefault();
    setBusy(true);setError('');setNotice('');
    try{
      const res=await post('account/apply-seller',{
        businessName:bizName,
        businessType:bizType,
        gstin:gstin||undefined,
        warehouseCity:warehouseCity||undefined,
        registeredAddress:regAddress||undefined,
      });
      location.assign(res.home||'/seller');
    }catch(err){
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function createTicket(e:FormEvent) {
    e.preventDefault();
    setBusy(true);setError('');setNotice('');
    try{
      const created=await post('account/tickets',{title:ticketTitle,description:ticketDesc,reference:ticketRef||undefined});
      setData(cur=>({...cur,tickets:[created,...cur.tickets]}));
      setTicketTitle('');setTicketDesc('');setTicketRef('');
      setNotice(`Support ticket ${created.key} created.`);
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy(false);
    }
  }

  async function sendReply(key:string) {
    const message=(replyText[key]??'').trim();
    if(!message)return;
    setBusy(true);setError('');
    try{
      const updated=await post(`account/tickets/${encodeURIComponent(key)}/reply`,{message});
      setData(cur=>({...cur,tickets:cur.tickets.map(t=>t.key===key?updated:t)}));
      setReplyText(cur=>({...cur,[key]:''}));
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy(false);
    }
  }

  const pageTitle=navItems.find(([k])=>k===section)?.[1]??'Home';

  return <main id="main" className={'ops-shell account-portal-shell'+(collapsed?' ops-collapsed':'')+(dark?' ops-dark':'')}>
    <a href="#account-content" className="skip">Skip to My Account content</a>
    {mobile&&<button type="button" aria-label="Close menu" className="ops-backdrop" onClick={()=>setMobile(false)}/>}
    <aside className={'ops-sidebar'+(mobile?' mobile-open':'')}>
      <div className="ops-brand">
        <Link href="/account"><span className="brand-mark"><Command size={19}/></span><span>{brand}</span></Link>
        <button type="button" className="icon-btn ops-collapse" title={collapsed?'Expand menu':'Collapse menu'}
          aria-label={collapsed?'Expand menu':'Collapse menu'}
          onClick={()=>{try{localStorage.setItem('zyntekCustomerCollapsed',collapsed?'0':'1');}catch{}setCollapsed(!collapsed);}}>
          <PanelLeftClose size={17}/>
        </button>
        <button type="button" className="icon-btn ops-mobile-close" aria-label="Close menu" onClick={()=>setMobile(false)}><X size={18}/></button>
      </div>

      <nav aria-label="Customer portal navigation">
        <div className="ops-nav-group">
          <span>My Account</span>
          {navItems.map(([key,label,Icon])=><Link key={key} href={'/account'+(key?'/'+key:'')}
            aria-current={section===key?'page':undefined} title={label} onClick={()=>setMobile(false)}>
            <Icon size={17} aria-hidden="true"/><span>{label}</span>
          </Link>)}
        </div>
        {(seller||admin)&&<div className="ops-nav-group">
          <span>Switch Workspace</span>
          {seller&&<Link href="/seller" onClick={()=>setMobile(false)}><Building2 size={17}/><span>Seller Hub</span></Link>}
          {admin&&<Link href="/admin" onClick={()=>setMobile(false)}><ShieldCheck size={17}/><span>Admin Control</span></Link>}
        </div>}
      </nav>

      <div className="ops-sidebar-footer">
        <Link href="/">Visit website <ArrowUpRight size={15}/></Link>
      </div>
    </aside>

    <div className="ops-main">
      <header className="ops-topbar">
        <button type="button" className="icon-btn ops-menu" aria-label="Open menu" aria-expanded={mobile} onClick={()=>setMobile(true)}>
          <Menu size={19}/>
        </button>
        <div className="portal-topbar-meta">
          <span className="portal-role-badge">{roleLabel(data.user.role)}</span>
          <span className="muted">{data.user.email}</span>
        </div>
        <div className="ops-top-actions">
          <HelpModeToggle/>
          <ThemeToggle/>
          <details className="ops-profile">
            <summary><span className="ops-avatar">{initials}</span><span>{data.user.name}</span></summary>
            <div className="ops-profile-menu">
              <Link href="/account/profile">Profile &amp; addresses</Link>
              {seller&&<Link href="/seller">Open Seller Hub</Link>}
              {admin&&<Link href="/admin">Open Admin</Link>}
              <SignOut/>
            </div>
          </details>
        </div>
      </header>

      <div className="ops-content dashboard-content" id="account-content" tabIndex={-1}>
        <div className="ops-crumb"><Link href="/account">My Account</Link><span>/</span><span>{pageTitle}</span></div>
        <SectionHeader
          guideId={`account.${section||'overview'}`}
          title={pageTitle}
          actions={<div className="actions">
            <Link className="button secondary small" href="/products">Shop Products</Link>
            <Link className="button small" href="/services">Request a Service</Link>
          </div>}
        />
        <PageGuideCard guideId={`account.${section||'overview'}`}/>

        {notice&&<p className="notice" role="status"><CheckCircle2 size={15}/> {notice}</p>}
        {error&&<p className="form-error" role="alert">{error}</p>}

        {children??<>
          {!section&&<div className="portal-grid">
            <AnimatedCardGrid variant="portal" disableParallax className="metric-cards">
              <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">My Orders <InfoTip tipKey="account.kpi.orders"/></span><strong><RollingNumber value={data.orders.length}/></strong><small className="muted">{data.orders.filter(o=>o.paymentVerified).length} paid online</small></AnimatedCard>
              <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Service Quotes <InfoTip tipKey="account.kpi.services"/></span><strong><RollingNumber value={data.leads.length}/></strong><small className="muted">Active requests</small></AnimatedCard>
              <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Open Help Tickets <InfoTip tipKey="account.kpi.tickets"/></span><strong><RollingNumber value={data.tickets.filter(t=>t.status!=='closed').length}/></strong><small className="muted">{data.tickets.length} total conversations</small></AnimatedCard>
              <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Saved Addresses <InfoTip tipKey="account.kpi.addresses"/></span><strong><RollingNumber value={data.addresses.length}/></strong><small className="muted">For quick checkout</small></AnimatedCard>
            </AnimatedCardGrid>

            <AnimatedCardGrid variant="portal" disableParallax className="two-col">
              <AnimatedCard as="section" variant="portal" disableParallax className="panel form">
                <div className="portal-card-head"><BadgeCheck size={18}/><h2>Your Account</h2></div>
                <dl className="facts">
                  <div><dt>Name</dt><dd>{data.user.name}</dd></div>
                  <div><dt>Email</dt><dd>{data.user.emailVerifiedAt
                    ?<span className="status positive">Verified</span>
                    :<button type="button" className="button small secondary" disabled={busy} onClick={()=>void verifyContact('email')}>Verify email</button>}</dd></div>
                  <div><dt>Phone</dt><dd>{data.user.phoneVerifiedAt
                    ?<span className="status positive">Verified</span>
                    :<button type="button" className="button small secondary" disabled={busy} onClick={()=>void verifyContact('phone')}>Verify phone</button>}</dd></div>
                </dl>
                {data.addresses.length>0&&<div className="portal-address-list">
                  <strong>Saved Addresses</strong>
                  {data.addresses.map(a=><p key={a.id} className="muted"><MapPin size={13}/> {a.address}, {a.city}, {a.state} – {a.pincode} {a.isPrimary?'(Default)':''}</p>)}
                </div>}
              </AnimatedCard>

              <AnimatedCard as="section" variant="portal" disableParallax className="panel form portal-upgrade-card">
                <div className="portal-card-head"><Building2 size={18}/><h2>Need Warehouse Space?</h2><InfoTip tipKey="account.sellerUpgrade"/></div>
                <p className="muted">Switch to a Seller account anytime to book storage bays on the 2D/3D map, track stored boxes, and send shipments.</p>
                {seller||data.sellerProfile?
                  <div className="actions"><Link href="/seller" className="button small">Open Seller Hub <ArrowRight size={15}/></Link></div>:
                  <button type="button" className="button" onClick={()=>setShowSellerModal(true)}>Switch to Seller Account <ArrowRight size={15}/></button>}
              </AnimatedCard>
            </AnimatedCardGrid>

            {showSellerModal&&!seller&&<form className="panel form" onSubmit={submitSellerApplication}>
              <div className="ops-modal-head"><h3>Create Your Seller Account</h3>
                <button type="button" className="button small secondary" onClick={()=>setShowSellerModal(false)}>Close</button></div>
              <div className="calc-grid">
                <label>Company or Brand Name<input required value={bizName} onChange={e=>setBizName(e.target.value)} placeholder="e.g. Acme Apparel Pvt Ltd"/></label>
                <label>Business Type<select value={bizType} onChange={e=>setBizType(e.target.value)}>
                  {BUSINESS_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
                </select></label>
                <label>GST Number (optional)<input value={gstin} maxLength={15} onChange={e=>setGstin(e.target.value.toUpperCase())} placeholder="e.g. 20AAICZ9412K1Z5"/><FieldHint hintKey="gstin"/></label>
                <label>Preferred City<input value={warehouseCity} onChange={e=>setWarehouseCity(e.target.value)} placeholder="e.g. Ranchi or Bangalore"/></label>
              </div>
              <label>Office / Return Address<input value={regAddress} onChange={e=>setRegAddress(e.target.value)} placeholder="Street, city, PIN code"/></label>
              <button type="submit" className="button" disabled={busy}>{busy?'Setting up your Seller Hub…':'Create Seller Account'}</button>
            </form>}
          </div>}

          {section==='orders'&&<div className="portal-grid">
            {!data.orders.length?<div className="panel" style={{padding:20}}><p className="muted">You have not placed any orders yet. <Link className="text-link" href="/products">Browse products</Link></p></div>:
            data.orders.map(order=>{
              const idx=orderStageIndex(order.status);
              return <article key={order.key} className="panel record">
                <div className="record-title">
                  <div><small className="card-meta-inline">Order {order.key}</small><h3>{money(order.total??order.amount??0)}</h3></div>
                  <div className="actions">
                    {order.paymentVerified&&<span className="status positive"><ShieldCheck size={13}/> Payment Verified <InfoTip tipKey="account.verifiedPaid"/></span>}
                    <span className="status">{order.status.replaceAll('_',' ')}</span>
                  </div>
                </div>
                <div className="order-timeline" aria-label="Order progress">
                  {orderSteps.map(([step,stepLabel],i)=><span key={step} className={'timeline-step'+(i<=idx?' is-done':'')}>{stepLabel}</span>)}
                </div>
                {order.items&&order.items.length>0&&<ul>{order.items.map((it,i)=><li key={i}>{it.title} × {it.quantity} — {money(it.unitPrice)}</li>)}</ul>}
                <dl className="facts">
                  <div><dt>Order date</dt><dd>{order.createdAt.slice(0,10)}</dd></div>
                  {order.receipt&&<div><dt>Receipt number</dt><dd>{order.receipt}</dd></div>}
                  {order.paymentId&&<div><dt>Payment reference</dt><dd>{order.paymentId}</dd></div>}
                </dl>
                {order.receipt&&<div className="actions">
                  <a className="button small secondary" href={'/api/download/payment/'+encodeURIComponent(order.receipt)}><Download size={14}/> Download Receipt PDF</a>
                </div>}
              </article>;
            })}
          </div>}

          {section==='services'&&<div className="portal-grid">
            <div className="panel form">
              <div className="portal-card-head"><h3>Service Requests &amp; Quotes <InfoTip label="Quote Workflow" what="Tracks inquiries from New → Contacted → Qualified → Won/Active." why="Shows whether a ZYNTEK growth specialist is preparing your proposal or awaiting your confirmation."/></h3><Link href="/contact" className="button small">New Service Enquiry</Link></div>
              {!data.leads.length?<p className="muted">No service requests submitted yet.</p>:
              <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Service</th><th>Details</th><th>Date</th><th>Status <InfoTip label="Inquiry Status" what="New = received; Contacted = specialist reached out; Qualified = scope agreed; Won = onboarding started." why="Lets you follow progress without sending repeat emails."/></th></tr></thead>
                <tbody>{data.leads.map(lead=><tr key={lead.key}>
                  <td><strong>{lead.key}</strong></td>
                  <td>{lead.service||'General consultation'}</td>
                  <td>{lead.message||'—'}</td>
                  <td className="tabular-cell">{lead.createdAt.slice(0,10)}</td>
                  <td><span className="status">{lead.status}</span></td>
                </tr>)}</tbody>
              </table></div>}
            </div>
          </div>}

          {section==='support'&&<div className="portal-grid">
            <form className="panel form" onSubmit={createTicket}>
              <h3>Open a Support Ticket <InfoTip label="Support Ticket Statuses" what="Open = awaiting agent review; In-Progress = being worked on; Closed = resolved." why="All replies stay threaded below so you have a clear record of every solution."/></h3>
              <div className="calc-grid">
                <label>Subject<input required value={ticketTitle} onChange={e=>setTicketTitle(e.target.value)} placeholder="e.g. Question about order invoice"/></label>
                <label>Order / Booking Ref (optional)<input value={ticketRef} onChange={e=>setTicketRef(e.target.value)} placeholder="e.g. ZB-... or ZO-..."/><FieldHint hintKey="ticketRef"/></label>
              </div>
              <label>Message<textarea required rows={3} value={ticketDesc} onChange={e=>setTicketDesc(e.target.value)} placeholder="Describe how our team can help"/></label>
              <button type="submit" className="button small" disabled={busy}>Create Support Ticket</button>
            </form>

            {data.tickets.map(ticket=><article key={ticket.key} className="panel record">
              <div className="record-title">
                <div><small className="card-meta-inline">{ticket.key}{ticket.reference?` · Ref ${ticket.reference}`:''}</small><h3>{ticket.title}</h3></div>
                <span className={'status '+(ticket.status==='closed'?'positive':'')}>{ticket.status}</span>
              </div>
              <p>{ticket.description}</p>
              {ticket.reply&&<p className="notice">Support response: {ticket.reply}</p>}
              {ticket.thread&&ticket.thread.length>0&&<ul className="ticket-thread">{ticket.thread.map((m,i)=><li key={i}><strong>{m.author}</strong> <small className="muted">{m.at.slice(0,10)}</small><p>{m.text}</p></li>)}</ul>}
              {ticket.status!=='closed'&&<div className="ticket-reply-bar">
                <input placeholder="Add follow-up message…" value={replyText[ticket.key]??''} onChange={e=>setReplyText(cur=>({...cur,[ticket.key]:e.target.value}))}/>
                <button type="button" className="button small secondary" disabled={busy} onClick={()=>void sendReply(ticket.key)}><MessageSquare size={14}/> Send Reply</button>
              </div>}
            </article>)}
          </div>}

          {section==='profile'&&<div className="portal-grid">
            <ProfileForm profile={{name:data.user.name,...data.profile}}/>
            <section className="panel form">
              <h3>Saved Delivery &amp; Billing Addresses <InfoTip tipKey="account.kpi.addresses"/></h3>
              {!data.addresses.length?<p className="muted">Addresses used during checkout are saved automatically here.</p>:
              <ul className="portal-address-list">{data.addresses.map(a=><li key={a.id}><strong>{a.city}, {a.state} {a.pincode}</strong> — {a.address}</li>)}</ul>}
            </section>
            <AccountSecurityCard
              email={data.user.email}
              emailVerifiedAt={data.user.emailVerifiedAt}
              phoneVerifiedAt={data.user.phoneVerifiedAt}
              onVerified={(patch)=>setData(cur=>({...cur,user:{...cur.user,...patch}}))}
            />
          </div>}

          {section==='bookings'&&<div className="portal-grid">
            {!data.bookings.length?<div className="panel" style={{padding:20}}><p className="muted">No warehouse bookings under this account. <Link className="text-link" href="/warehouse-booking">Explore warehouse booking</Link></p></div>:
            data.bookings.map(b=><div key={b.key} className="portal-grid" style={{gap:10}}>
              <article className="panel record">
                <div className="record-title">
                  <div><small className="card-meta-inline">{b.key}</small><h3>{b.facilityName??'Warehouse Booking'}</h3></div>
                  <span className={'status '+(b.status==='confirmed'?'positive':'')}>{b.status}</span>
                </div>
                <div className="metric-row">
                  <div><strong>{b.quantity??0}</strong><span>Reserved</span></div>
                  <div><strong>{b.received??0}</strong><span>Received</span></div>
                  <div><strong>{b.balance??0}</strong><span>In storage</span></div>
                </div>
                <dl className="facts">
                  <div><dt>Dates</dt><dd>{b.start} → {b.end}</dd></div>
                  {b.positionCodes?.length?<div><dt>Positions <InfoTip tipKey="seller.bayCode"/></dt><dd>{b.positionCodes.join(', ')}</dd></div>:null}
                  <div><dt>Total</dt><dd>{money(b.total??0)}</dd></div>
                </dl>
                {b.receipt&&<div className="actions">
                  <Link className="text-link" href={b.mapped?'/warehouse-booking/confirmation/'+b.key:'/account/bookings?confirmation='+b.key}>Open confirmation <ArrowUpRight size={14}/></Link>
                  <a className="text-link" href={'/api/download/invoice/'+encodeURIComponent(b.receipt)}>Download GST invoice <ArrowUpRight size={14}/></a>
                  <InfoTip tipKey="seller.gstSac"/>
                </div>}
              </article>
              {b.gatePass&&<GatePassCard pass={b.gatePass} compact/>}
            </div>)}
          </div>}
        </>}
      </div>
    </div>
  </main>;
}
