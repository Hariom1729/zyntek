'use client';
import {useState,type FormEvent,type ReactNode} from 'react';
import Link from 'next/link';
import {ArrowRight,ArrowUpRight,BadgeCheck,Building2,CheckCircle2,Download,FileText,LayoutGrid,MapPin,MessageSquare,Package,ShieldCheck,ShoppingBag,Ticket,UserRound,Warehouse} from 'lucide-react';
import {BUSINESS_TYPES,isAdminRole,isSellerRole,roleLabel,type SellerProfileDto} from '@/lib/portal-shared';
import type {GatePassClientData} from '@/lib/logistics-shared';
import {ThemeToggle} from './theme-toggle';
import {GatePassCard} from './gate-pass';
import {money,post,ProfileForm,SignOut} from './interactive';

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
  ['','Overview',LayoutGrid],
  ['orders','My Orders & Payments',ShoppingBag],
  ['services','Service Requests',FileText],
  ['support','Support Tickets',Ticket],
  ['profile','Profile & Addresses',UserRound],
  ['bookings','Bookings & Passes',Warehouse],
] as const;

const orderSteps=['placed','paid','packed','shipped','completed'] as const;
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

  const admin=isAdminRole(data.user.role);
  const seller=isSellerRole(data.user.role);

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

  const pageTitle=navItems.find(([k])=>k===section)?.[1]??'Customer Portal';

  return <main id="main" className="portal-shell account-portal-shell">
    <aside className="portal-sidebar">
      <div className="portal-brand">
        <Link href="/account"><strong>{brand}</strong><span>Customer Portal</span></Link>
      </div>
      <nav aria-label="Customer portal navigation" className="portal-nav">
        {navItems.map(([key,label,Icon])=><Link key={key} href={'/account'+(key?'/'+key:'')}
          className={section===key?'is-active':''} aria-current={section===key?'page':undefined}>
          <Icon size={16} aria-hidden="true"/><span>{label}</span>
        </Link>)}
      </nav>
      <div className="portal-sidebar-foot">
        {seller&&<Link href="/seller" className="button small secondary" style={{width:'100%',justifyContent:'center'}}>Switch to Seller Hub <ArrowUpRight size={14}/></Link>}
        {admin&&<Link href="/admin" className="button small secondary" style={{width:'100%',justifyContent:'center'}}>Open Admin Panel <ArrowUpRight size={14}/></Link>}
        <Link href="/" className="text-link">Browse Storefront <ArrowUpRight size={14}/></Link>
      </div>
    </aside>

    <div className="portal-main">
      <header className="portal-topbar">
        <div className="portal-topbar-meta">
          <span className="portal-role-badge">{roleLabel(data.user.role)}</span>
          <span className="muted">{data.user.email}</span>
        </div>
        <div className="portal-topbar-actions">
          <ThemeToggle/>
          {seller&&<Link href="/seller" className="button small secondary">Seller Hub</Link>}
          {admin&&<Link href="/admin" className="button small secondary">Admin</Link>}
          <SignOut/>
        </div>
      </header>

      <div className="portal-content dashboard-content">
        <div className="dash-title">
          <div><span className="kicker">Customer Portal</span><h1>{pageTitle}</h1></div>
          <div className="actions">
            <Link className="button secondary small" href="/products">Shop Products</Link>
            <Link className="button small" href="/services">Request Service</Link>
          </div>
        </div>

        {notice&&<p className="notice" role="status"><CheckCircle2 size={15}/> {notice}</p>}
        {error&&<p className="form-error" role="alert">{error}</p>}

        {children??<>
          {!section&&<div className="portal-grid">
            <div className="metric-cards">
              <article className="panel ops-kpi-card"><span className="kicker">My Orders</span><strong>{data.orders.length}</strong><small className="muted">{data.orders.filter(o=>o.paymentVerified).length} payment verified</small></article>
              <article className="panel ops-kpi-card"><span className="kicker">Service Requests</span><strong>{data.leads.length}</strong><small className="muted">Quotes &amp; consultations</small></article>
              <article className="panel ops-kpi-card"><span className="kicker">Support Tickets</span><strong>{data.tickets.length}</strong><small className="muted">{data.tickets.filter(t=>t.status!=='closed').length} open</small></article>
              <article className="panel ops-kpi-card"><span className="kicker">Saved Addresses</span><strong>{data.addresses.length}</strong><small className="muted">Delivery &amp; billing</small></article>
            </div>

            <div className="two-col">
              <section className="panel form">
                <div className="portal-card-head"><BadgeCheck size={18}/><h2>Account &amp; Contact Verification</h2></div>
                <dl className="facts">
                  <div><dt>Account holder</dt><dd>{data.user.name}</dd></div>
                  <div><dt>Email status</dt><dd>{data.user.emailVerifiedAt
                    ?<span className="status positive">Verified ({data.user.emailVerifiedAt.slice(0,10)})</span>
                    :<button type="button" className="button small secondary" disabled={busy} onClick={()=>void verifyContact('email')}>Verify email now</button>}</dd></div>
                  <div><dt>Phone status</dt><dd>{data.user.phoneVerifiedAt
                    ?<span className="status positive">Verified ({data.user.phoneVerifiedAt.slice(0,10)})</span>
                    :<button type="button" className="button small secondary" disabled={busy} onClick={()=>void verifyContact('phone')}>Verify phone</button>}</dd></div>
                </dl>
                {data.addresses.length>0&&<div className="portal-address-list">
                  <strong>Saved Addresses</strong>
                  {data.addresses.map(a=><p key={a.id} className="muted"><MapPin size={13}/> {a.address}, {a.city}, {a.state} – {a.pincode} {a.isPrimary?'(Primary)':''}</p>)}
                </div>}
              </section>

              <section className="panel form portal-upgrade-card">
                <div className="portal-card-head"><Building2 size={18}/><h2>Sell or Store Inventory with ZYNTEK?</h2></div>
                <p className="muted">Apply for a Seller Hub account to reserve mapped 3D warehouse bays, submit GST KYC, schedule inbound ASNs &amp; loading docks, and sync marketplace orders.</p>
                {seller||data.sellerProfile?
                  <div className="actions"><Link href="/seller" className="button small">Open Seller Hub <ArrowRight size={15}/></Link></div>:
                  <button type="button" className="button" onClick={()=>setShowSellerModal(true)}>Apply for a Seller Account <ArrowRight size={15}/></button>}
              </section>
            </div>

            {showSellerModal&&!seller&&<form className="panel form" onSubmit={submitSellerApplication}>
              <div className="ops-modal-head"><h3>Seller / Brand Onboarding Application</h3>
                <button type="button" className="button small secondary" onClick={()=>setShowSellerModal(false)}>Close</button></div>
              <div className="calc-grid">
                <label>Business / Brand Name<input required value={bizName} onChange={e=>setBizName(e.target.value)} placeholder="e.g. Acme Apparel Pvt Ltd"/></label>
                <label>Business Type<select value={bizType} onChange={e=>setBizType(e.target.value)}>
                  {BUSINESS_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
                </select></label>
                <label>GSTIN (optional)<input value={gstin} maxLength={15} onChange={e=>setGstin(e.target.value.toUpperCase())} placeholder="15-digit GSTIN"/></label>
                <label>Preferred Warehouse City<input value={warehouseCity} onChange={e=>setWarehouseCity(e.target.value)} placeholder="Ranchi / Bangalore"/></label>
              </div>
              <label>Registered Address<input value={regAddress} onChange={e=>setRegAddress(e.target.value)} placeholder="Registered office or warehouse return address"/></label>
              <button type="submit" className="button" disabled={busy}>{busy?'Upgrading account…':'Submit Seller Application & Open Hub'}</button>
            </form>}
          </div>}

          {section==='orders'&&<div className="portal-grid">
            {!data.orders.length?<div className="panel" style={{padding:20}}><p className="muted">You have not placed any product orders yet. <Link className="text-link" href="/products">Browse products</Link></p></div>:
            data.orders.map(order=>{
              const idx=orderStageIndex(order.status);
              return <article key={order.key} className="panel record">
                <div className="record-title">
                  <div><span className="kicker">Order {order.key}</span><h3>{money(order.total??order.amount??0)}</h3></div>
                  <div className="actions">
                    {order.paymentVerified&&<span className="status positive"><ShieldCheck size={13}/> Verified Paid</span>}
                    <span className="status">{order.status.replaceAll('_',' ')}</span>
                  </div>
                </div>
                <div className="order-timeline" aria-label="Order status timeline">
                  {orderSteps.map((step,i)=><span key={step} className={'timeline-step'+(i<=idx?' is-done':'')}>{step}</span>)}
                </div>
                {order.items&&order.items.length>0&&<ul>{order.items.map((it,i)=><li key={i}>{it.title} × {it.quantity} — {money(it.unitPrice)}</li>)}</ul>}
                <dl className="facts">
                  <div><dt>Placed</dt><dd>{order.createdAt.slice(0,10)}</dd></div>
                  {order.paymentId&&<div><dt>Razorpay Payment ID</dt><dd><code>{order.paymentId}</code></dd></div>}
                  {order.receipt&&<div><dt>Receipt</dt><dd>{order.receipt}</dd></div>}
                </dl>
                {order.receipt&&<div className="actions">
                  <a className="button small secondary" href={'/api/download/payment/'+encodeURIComponent(order.receipt)}><Download size={14}/> Download Receipt PDF</a>
                </div>}
              </article>;
            })}
          </div>}

          {section==='services'&&<div className="portal-grid">
            <div className="panel form">
              <div className="portal-card-head"><h3>Service Requests &amp; Quotes</h3><Link href="/contact" className="button small">New Service Enquiry</Link></div>
              {!data.leads.length?<p className="muted">No service requests submitted yet.</p>:
              <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Service</th><th>Details</th><th>Date</th><th>Status</th></tr></thead>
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
              <h3>Open a Support Ticket</h3>
              <div className="calc-grid">
                <label>Subject<input required value={ticketTitle} onChange={e=>setTicketTitle(e.target.value)} placeholder="e.g. Question about order invoice"/></label>
                <label>Order / Booking Ref (optional)<input value={ticketRef} onChange={e=>setTicketRef(e.target.value)} placeholder="e.g. ZB-... or ZO-..."/></label>
              </div>
              <label>Message<textarea required rows={3} value={ticketDesc} onChange={e=>setTicketDesc(e.target.value)} placeholder="Describe how our team can help"/></label>
              <button type="submit" className="button small" disabled={busy}>Create Support Ticket</button>
            </form>

            {data.tickets.map(ticket=><article key={ticket.key} className="panel record">
              <div className="record-title">
                <div><span className="kicker">{ticket.key}{ticket.reference?` · Ref ${ticket.reference}`:''}</span><h3>{ticket.title}</h3></div>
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
              <h3>Saved Delivery &amp; Billing Addresses</h3>
              {!data.addresses.length?<p className="muted">Addresses used during checkout are saved automatically here.</p>:
              <ul className="portal-address-list">{data.addresses.map(a=><li key={a.id}><strong>{a.city}, {a.state} {a.pincode}</strong> — {a.address}</li>)}</ul>}
            </section>
          </div>}

          {section==='bookings'&&<div className="portal-grid">
            {!data.bookings.length?<div className="panel" style={{padding:20}}><p className="muted">No warehouse bookings under this account. <Link className="text-link" href="/warehouse-booking">Explore warehouse booking</Link></p></div>:
            data.bookings.map(b=><div key={b.key} className="portal-grid" style={{gap:10}}>
              <article className="panel record">
                <div className="record-title">
                  <div><span className="kicker">{b.key}</span><h3>{b.facilityName??'Warehouse Booking'}</h3></div>
                  <span className={'status '+(b.status==='confirmed'?'positive':'')}>{b.status}</span>
                </div>
                <div className="metric-row">
                  <div><strong>{b.quantity??0}</strong><span>Reserved</span></div>
                  <div><strong>{b.received??0}</strong><span>Received</span></div>
                  <div><strong>{b.balance??0}</strong><span>In storage</span></div>
                </div>
                <dl className="facts">
                  <div><dt>Dates</dt><dd>{b.start} → {b.end}</dd></div>
                  {b.positionCodes?.length?<div><dt>Positions</dt><dd>{b.positionCodes.join(', ')}</dd></div>:null}
                  <div><dt>Total</dt><dd>{money(b.total??0)}</dd></div>
                </dl>
                {b.receipt&&<div className="actions">
                  <Link className="text-link" href={b.mapped?'/warehouse-booking/confirmation/'+b.key:'/account/bookings?confirmation='+b.key}>Open confirmation <ArrowUpRight size={14}/></Link>
                  <a className="text-link" href={'/api/download/invoice/'+encodeURIComponent(b.receipt)}>Download GST invoice <ArrowUpRight size={14}/></a>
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
