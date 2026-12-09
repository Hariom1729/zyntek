'use client';
import {useState,type FormEvent} from 'react';
import Link from 'next/link';
import {ArrowRight,ArrowUpRight,CalendarClock,CheckCircle2,Download,FileCheck2,Lock,Package,QrCode,ShieldAlert,ShieldCheck,Truck,Upload,Warehouse} from 'lucide-react';
import {
  BUSINESS_TYPES,
  SELLER_MARKETPLACES,
  SELLER_STATUS_LABEL,
  isAdminRole,
  type SellerDocumentMeta,
  type SellerProfileDto,
} from '@/lib/portal-shared';
import {
  DOCK_DOORS,
  DOCK_TIME_SLOTS,
  type AsnRecord,
  type CapacityAlert,
  type DispatchRecord,
  type DockAppointmentRecord,
  type GatePassClientData,
  type RestockAlert,
  type SellerInventoryRow,
} from '@/lib/logistics-shared';
import {indiaDate} from '@/lib/space-shared';
import {AccountInventoryPortal} from './account-inventory';
import {GatePassCard} from './gate-pass';
import {money,post} from './interactive';
import {SellerShell} from './seller-shell';

type MappedSellerBooking={
  key:string;
  warehouse:string;
  warehouseName:string;
  start:string;
  end:string;
  status:string;
  positionCodes:string[];
  appointmentDate?:string;
  time?:string;
  total:number;
  amount:number;
  deposit:number;
  receipt?:string;
  razorpayPaymentId?:string;
  storedUnits:number;
  capacityPct:number;
  gatePass?:GatePassClientData;
};

type SellerPaymentRow={
  key:string;
  receipt:string;
  reference:string;
  amount:number;
  refunded:number;
  status:string;
  paidAt:string;
  razorpayPaymentId:string;
  invoice?:Record<string,any>;
  gstBreakdown:{mode:'CGST_SGST'|'IGST';cgst:number;sgst:number;igst:number;sacCode:string};
};

export type SellerHubData={
  user:{id:string;name:string;email:string;role:string};
  sellerProfile:SellerProfileDto|null;
  kpis:{activeBays:number;totalStoredUnits:number;pendingAsns:number;openDispatches:number;nextDueDate:string|null;totalPaidPaise:number};
  bookings:MappedSellerBooking[];
  logistics:{
    inventory:SellerInventoryRow[];
    bookings:Array<{key:string;warehouse:string;warehouseName:string;start:string;end:string;positionCodes:string[];company:string}>;
    asns:AsnRecord[];
    dispatches:DispatchRecord[];
    docks:DockAppointmentRecord[];
    restockAlerts:RestockAlert[];
    capacityAlerts:CapacityAlert[];
    warehouses:Array<{key:string;title:string}>;
    ledger:Array<{key:string;warehouse:string;sku:string;direction:string;channel?:string;source?:string;quantity:number;orderId?:string;reference?:string;occurredAt?:string}>;
  };
  payments:SellerPaymentRow[];
};

export function SellerPortal({
  initial,
  section,
  brand,
}:{
  initial:SellerHubData;
  section:string;
  brand:string;
}) {
  const [profile,setProfile]=useState<SellerProfileDto|null>(initial.sellerProfile);
  const [asns,setAsns]=useState<AsnRecord[]>(initial.logistics.asns);
  const [docks,setDocks]=useState<DockAppointmentRecord[]>(initial.logistics.docks);
  const [openPassKey,setOpenPassKey]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');

  // KYC form fields
  const [businessName,setBusinessName]=useState(profile?.businessName??initial.user.name);
  const [businessType,setBusinessType]=useState<string>(profile?.businessType??'Proprietorship');
  const [gstin,setGstin]=useState(profile?.gstin??'');
  const [pan,setPan]=useState(profile?.pan??'');
  const [registeredAddress,setRegisteredAddress]=useState(profile?.registeredAddress??'');
  const [warehouseCity,setWarehouseCity]=useState(profile?.warehouseCity??'Ranchi');
  const [marketplaces,setMarketplaces]=useState<string[]>(profile?.marketplaces??['Amazon','Flipkart']);
  const [documents,setDocuments]=useState<SellerDocumentMeta[]>(profile?.documents??[]);
  const [docUploading,setDocUploading]=useState(false);

  // Verified seller Inbound ASN / Dock Scheduler form
  const [asnBookingKey,setAsnBookingKey]=useState(initial.logistics.bookings[0]?.key??'');
  const [asnArrival,setAsnArrival]=useState(indiaDate());
  const [asnCartons,setAsnCartons]=useState(10);
  const [asnVehicle,setAsnVehicle]=useState('');
  const [asnSku,setAsnSku]=useState('');
  const [asnTitle,setAsnTitle]=useState('');
  const [asnQty,setAsnQty]=useState(40);
  const [asnDockDoor,setAsnDockDoor]=useState<string>(DOCK_DOORS[0]);
  const [asnDockTime,setAsnDockTime]=useState<string>('10:00');
  const [reserveDock,setReserveDock]=useState(true);

  const verificationStatus=profile?.verificationStatus??'UNVERIFIED';
  const isVerified=verificationStatus==='VERIFIED'||isAdminRole(initial.user.role);

  function toggleMarketplace(name:string) {
    setMarketplaces(cur=>cur.includes(name)?cur.filter(m=>m!==name):[...cur,name]);
  }

  async function uploadKycDoc(file:File) {
    setDocUploading(true);setError('');
    try{
      const fd=new FormData();
      fd.set('file',file);
      const res=await fetch('/api/upload/document',{method:'POST',body:fd});
      if(!res.ok)throw Error((await res.json().catch(()=>null))?.error??'Upload failed.');
      const data=await res.json() as {key:string;url:string};
      setDocuments(cur=>[...cur,{key:data.key,name:file.name,url:data.url,uploadedAt:new Date().toISOString()}]);
    }catch(err){
      setError((err as Error).message);
    }finally{
      setDocUploading(false);
    }
  }

  async function submitKyc(e:FormEvent) {
    e.preventDefault();
    setBusy(true);setError('');setNotice('');
    try{
      const saved=await post('seller/kyc',{
        businessName,
        businessType,
        gstin:gstin||undefined,
        pan:pan||undefined,
        registeredAddress:registeredAddress||undefined,
        warehouseCity:warehouseCity||undefined,
        marketplaces,
        documents,
      }) as SellerProfileDto;
      setProfile(saved);
      setNotice('Seller KYC submitted for ZYNTEK Admin review.');
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy(false);
    }
  }

  async function scheduleVerifiedAsn(e:FormEvent) {
    e.preventDefault();
    const booking=initial.logistics.bookings.find(b=>b.key===asnBookingKey)??initial.logistics.bookings[0];
    if(!booking){setError('Book an active warehouse bay before scheduling an inbound ASN.');return;}
    setBusy(true);setError('');setNotice('');
    try{
      const created=await post('seller/asns',{
        warehouse:booking.warehouse,
        bookingKey:booking.key,
        cartonCount:asnCartons,
        vehicleNumber:asnVehicle||undefined,
        expectedArrival:asnArrival,
        items:[{sku:asnSku.trim(),title:asnTitle.trim(),expectedQty:asnQty,cartons:asnCartons,position:booking.positionCodes[0]}],
        ...(reserveDock?{dockSlot:{dock:asnDockDoor,date:asnArrival,startTime:asnDockTime,durationMinutes:60}}:{}),
      }) as AsnRecord;
      setAsns(cur=>[created,...cur]);
      if(created.dockKey){
        const dockRes=await fetch(`/api/warehouses/${encodeURIComponent(booking.warehouse)}/docks?date=${encodeURIComponent(asnArrival)}`);
        if(dockRes.ok){
          const dJson=await dockRes.json() as {appointments:DockAppointmentRecord[]};
          setDocks(dJson.appointments);
        }
      }
      setNotice(`Inbound ASN ${created.key} scheduled cleanly.`);
      setAsnSku('');setAsnTitle('');
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy(false);
    }
  }

  const kycBanner=verificationStatus!=='VERIFIED'&&<section className={'panel kyc-banner is-'+verificationStatus.toLowerCase()} role="region" aria-label="Seller KYC Status">
    <div className="kyc-banner-head">
      <ShieldAlert size={18} aria-hidden="true"/>
      <div>
        <strong>KYC Status: {SELLER_STATUS_LABEL[verificationStatus]}</strong>
        <p className="muted">
          {verificationStatus==='PENDING_REVIEW'
            ?'Your business documents are under review by ZYNTEK Ops. Browsing warehouse maps and quotes remains available while operational ASNs & dock locks await approval.'
            :verificationStatus==='REJECTED'
              ?`Changes requested: ${profile?.verificationNotes||'Review and update your GSTIN / business details.'}`
              :'Submit your Business Name, GSTIN/PAN, and supporting document to unlock live ASN scheduling, loading dock booking, and outbound dispatch.'}
        </p>
      </div>
      {section!=='verification'&&<Link href="/seller/verification" className="button small">Complete Verification <ArrowRight size={14}/></Link>}
    </div>
  </section>;

  return <SellerShell section={section} brand={brand} user={initial.user} sellerProfile={profile}>
    {kycBanner}
    {notice&&<p className="notice" role="status"><CheckCircle2 size={15}/> {notice}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}

    {!section&&<div className="portal-grid">
      <div className="metric-cards">
        <article className="panel ops-kpi-card"><span className="kicker">Active Booked Bays</span><strong>{initial.kpis.activeBays}</strong><small className="muted">{initial.bookings.filter(b=>b.status==='confirmed').length} confirmed bookings</small></article>
        <article className="panel ops-kpi-card"><span className="kicker">Total Stored Units</span><strong>{initial.kpis.totalStoredUnits.toLocaleString('en-IN')}</strong><small className="muted">Across all zones</small></article>
        <article className="panel ops-kpi-card"><span className="kicker">Pending Inbound ASNs</span><strong>{initial.kpis.pendingAsns}</strong><small className="muted">{docks.length} dock appointments</small></article>
        <article className="panel ops-kpi-card"><span className="kicker">Open Dispatches</span><strong>{initial.kpis.openDispatches}</strong><small className="muted">Next due: {initial.kpis.nextDueDate??'No active lease'}</small></article>
        <article className="panel ops-kpi-card"><span className="kicker">Total Paid</span><strong>{money(initial.kpis.totalPaidPaise)}</strong><small className="muted">{initial.payments.length} invoices</small></article>
      </div>

      {initial.logistics.restockAlerts.length>0&&<section className="panel form">
        <h3>Restock &amp; Capacity Recommendations</h3>
        <div className="alert-strip">
          {initial.logistics.restockAlerts.slice(0,3).map(a=><article key={a.id} className={'alert-card panel is-'+a.severity}>
            <div className="alert-card-head"><strong>{a.sku} · {a.daysOfCover}d cover</strong></div>
            <p>{a.message}</p>
            <Link href="/seller/inbound" className="button small">Schedule ASN <ArrowRight size={14}/></Link>
          </article>)}
        </div>
      </section>}

      <div className="two-col">
        <section className="panel form">
          <h3>Quick Actions</h3>
          <div className="actions">
            <Link href="/warehouse-booking" className="button small">Reserve New Bays</Link>
            <Link href="/seller/inventory" className="button small secondary">Sync Channel CSV</Link>
            <Link href="/seller/inbound" className="button small secondary">Schedule Inbound ASN</Link>
            <Link href="/seller/billing" className="button small secondary">Download GST Invoices</Link>
          </div>
        </section>
        <section className="panel form">
          <h3>Verified Seller Checklist</h3>
          <ul className="benefits">
            <li><ShieldCheck size={16}/> Business KYC: <strong>{SELLER_STATUS_LABEL[verificationStatus]}</strong></li>
            <li><Warehouse size={16}/> Mapped Bays: <strong>{initial.kpis.activeBays}</strong> assigned</li>
            <li><Package size={16}/> Live SKUs tracked: <strong>{initial.logistics.inventory.length}</strong></li>
          </ul>
        </section>
      </div>
    </div>}

    {section==='verification'&&<div className="portal-grid">
      <section className="panel form">
        <span className="kicker">Onboarding Progress</span>
        <div className="order-timeline">
          <span className={'timeline-step '+(verificationStatus!=='UNVERIFIED'?'is-done':'')}>1. Submitted</span>
          <span className={'timeline-step '+(['PENDING_REVIEW','VERIFIED'].includes(verificationStatus)?'is-done':'')}>2. Under Admin Review</span>
          <span className={'timeline-step '+(verificationStatus==='VERIFIED'?'is-done':'')}>3. Verified</span>
        </div>
        {profile?.verificationNotes&&<p className="notice">Admin Review Note: {profile.verificationNotes}</p>}
      </section>

      <div className="two-col">
        <form className="panel form" onSubmit={submitKyc}>
          <div className="portal-card-head"><FileCheck2 size={18}/><h3>Business &amp; Tax Details</h3></div>
          <label>Legal Business / Brand Name<input required value={businessName} onChange={e=>setBusinessName(e.target.value)}/></label>
          <div className="calc-grid">
            <label>Business Type<select value={businessType} onChange={e=>setBusinessType(e.target.value)}>
              {BUSINESS_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
            </select></label>
            <label>Warehouse Hub City<input value={warehouseCity} onChange={e=>setWarehouseCity(e.target.value)} placeholder="Ranchi / Bangalore"/></label>
          </div>
          <div className="calc-grid">
            <label>GSTIN (15-char)<input maxLength={15} value={gstin} onChange={e=>setGstin(e.target.value.toUpperCase())} placeholder="20AAICZ9412K1Z5"/></label>
            <label>PAN (10-char)<input maxLength={10} value={pan} onChange={e=>setPan(e.target.value.toUpperCase())} placeholder="AAICZ9412K"/></label>
          </div>
          <label>Registered Business Address<textarea rows={2} value={registeredAddress} onChange={e=>setRegisteredAddress(e.target.value)} placeholder="Street, city, state, PIN code"/></label>

          <div className="kyc-marketplaces">
            <span>Active Marketplaces</span>
            <div className="actions">{SELLER_MARKETPLACES.map(mp=><button key={mp} type="button"
              className={'button small '+(marketplaces.includes(mp)?'':'secondary')}
              onClick={()=>toggleMarketplace(mp)}>{mp}</button>)}</div>
          </div>

          <label>Supporting Business Document (GST Certificate / COIs)
            <input type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={docUploading} onChange={e=>{const f=e.target.files?.[0];if(f)void uploadKycDoc(f);}}/>
          </label>
          {documents.length>0&&<ul>{documents.map(d=><li key={d.key}><a className="text-link" href={d.url}>{d.name}</a></li>)}</ul>}

          <button type="submit" className="button" disabled={busy||docUploading}>{busy?'Submitting KYC…':'Submit / Update KYC for Verification'}</button>
        </form>

        <section className="panel form">
          <h3>Feature Access Matrix</h3>
          <div className="table-wrap"><table><thead><tr><th>Capability</th><th>Status</th></tr></thead>
            <tbody>
              <tr><td>Browse 3D/2D warehouse maps &amp; calculate space</td><td><span className="status positive">Unlocked</span></td></tr>
              <tr><td>View pricing quotes &amp; hold slots for 10 min</td><td><span className="status positive">Unlocked</span></td></tr>
              <tr><td>Schedule Inbound ASNs &amp; Loading Docks</td><td><span className={'status '+(isVerified?'positive':'')}>{isVerified?'Unlocked':'Requires VERIFIED'}</span></td></tr>
              <tr><td>Request Outbound FBA / FBF / B2C Dispatches</td><td><span className={'status '+(isVerified?'positive':'')}>{isVerified?'Unlocked':'Requires VERIFIED'}</span></td></tr>
              <tr><td>B2B GST Tax Invoices &amp; QR Gate Passes</td><td><span className={'status '+(isVerified?'positive':'')}>{isVerified?'Unlocked':'Requires VERIFIED'}</span></td></tr>
            </tbody>
          </table></div>
        </section>
      </div>
    </div>}

    {section==='warehouses'&&<div className="portal-grid">
      {!initial.bookings.length?<section className="panel" style={{padding:20}}>
        <p className="muted">No mapped warehouse bookings under this seller account yet.</p>
        <Link href="/warehouse-booking" className="button">Explore Interactive Warehouse Maps <ArrowUpRight size={15}/></Link>
      </section>:initial.bookings.map(b=><div key={b.key} className="portal-grid" style={{gap:10}}>
        <article className="panel record">
          <div className="record-title">
            <div><span className="kicker">{b.key} · {b.warehouseName}</span><h3>Bays: {b.positionCodes.join(', ')||'Pending bay assignment'}</h3></div>
            <span className={'status '+(b.status==='confirmed'?'positive':'')}>{b.status}</span>
          </div>
          <dl className="facts">
            <div><dt>Lease Dates</dt><dd>{b.start} → {b.end}</dd></div>
            <div><dt>Capacity Used</dt><dd>{b.storedUnits} units ({b.capacityPct}%)</dd></div>
            <div><dt>Total Value</dt><dd>{money(b.total)}</dd></div>
            {b.appointmentDate&&<div><dt>Receiving Slot</dt><dd>{b.appointmentDate} · {b.time} IST</dd></div>}
          </dl>
          <div className="actions">
            {b.gatePass&&<button type="button" className="button small secondary" onClick={()=>setOpenPassKey(cur=>cur===b.key?'':b.key)}>
              <QrCode size={14}/> {openPassKey===b.key?'Hide QR Gate Pass':'QR Gate Pass'}
            </button>}
            <Link className="button small secondary" href={`/warehouse-booking/${b.warehouse}/map`}>View Facility Map <ArrowUpRight size={14}/></Link>
            {b.receipt&&<a className="button small secondary" href={'/api/download/invoice/'+encodeURIComponent(b.receipt)}><Download size={14}/> GST Invoice</a>}
          </div>
        </article>
        {openPassKey===b.key&&b.gatePass&&<GatePassCard pass={b.gatePass}/>}
      </div>)}
    </div>}

    {section==='inventory'&&<div className="portal-grid">
      {!isVerified&&<div className="panel" style={{padding:14}}>
        <p className="muted"><Lock size={14}/> Outbound dispatch creation is locked until your seller KYC is <strong>VERIFIED</strong>. You can still inspect live stock &amp; sync forecasts.</p>
      </div>}
      <AccountInventoryPortal initial={initial.logistics}/>
    </div>}

    {section==='inbound'&&<div className="portal-grid">
      {!isVerified?<section className="panel form">
        <div className="portal-card-head"><Lock size={18}/><h3>Verification Required for Inbound ASNs &amp; Dock Scheduling</h3></div>
        <p className="muted">Complete your Business KYC at <Link className="text-link" href="/seller/verification">KYC &amp; Verification</Link> so ZYNTEK warehouse security and dock teams can authorize incoming vehicles.</p>
      </section>:<>
        <form className="panel form" onSubmit={scheduleVerifiedAsn}>
          <h3>Schedule Verified Inbound ASN &amp; Dock Appointment</h3>
          {!initial.logistics.bookings.length?<p className="notice">Reserve an active warehouse bay first before creating an inbound ASN.</p>:
          <>
            <div className="calc-grid">
              <label>Warehouse Booking<select value={asnBookingKey} onChange={e=>setAsnBookingKey(e.target.value)}>
                {initial.logistics.bookings.map(b=><option key={b.key} value={b.key}>{b.warehouseName} · {b.key} ({b.positionCodes.join(', ')})</option>)}
              </select></label>
              <label>Expected Arrival<input type="date" min={indiaDate()} value={asnArrival} onChange={e=>setAsnArrival(e.target.value)} required/></label>
              <label>Carton Count<input type="number" min={1} value={asnCartons} onChange={e=>setAsnCartons(Math.max(1,Number(e.target.value)||1))} required/></label>
              <label>Vehicle Number<input value={asnVehicle} onChange={e=>setAsnVehicle(e.target.value.toUpperCase())} placeholder="JH01AB4521"/></label>
            </div>
            <div className="calc-grid">
              <label>SKU Code<input required value={asnSku} onChange={e=>setAsnSku(e.target.value)} placeholder="SKU-104"/></label>
              <label>Item Title<input required value={asnTitle} onChange={e=>setAsnTitle(e.target.value)} placeholder="Running Shoes"/></label>
              <label>Expected Units<input type="number" min={1} value={asnQty} onChange={e=>setAsnQty(Math.max(1,Number(e.target.value)||1))} required/></label>
            </div>
            <label className="inline-label"><input type="checkbox" checked={reserveDock} onChange={e=>setReserveDock(e.target.checked)}/>
              <CalendarClock size={14}/> Reserve Loading Dock Door Window
            </label>
            {reserveDock&&<div className="calc-grid">
              <label>Dock Door<select value={asnDockDoor} onChange={e=>setAsnDockDoor(e.target.value)}>
                {DOCK_DOORS.map(d=><option key={d} value={d}>{d}</option>)}
              </select></label>
              <label>Start Time (IST)<select value={asnDockTime} onChange={e=>setAsnDockTime(e.target.value)}>
                {DOCK_TIME_SLOTS.map(s=><option key={s} value={s}>{s} IST</option>)}
              </select></label>
            </div>}
            <button type="submit" className="button" disabled={busy}>{busy?'Scheduling…':'Schedule Verified ASN'}</button>
          </>}
        </form>
      </>}

      <section className="panel">
        <h3>Inbound ASNs &amp; Dock History ({asns.length})</h3>
        {!asns.length?<p className="muted">No ASNs scheduled yet.</p>:
        <div className="asn-list">{asns.map(a=><article key={a.key} className="asn-card">
          <div className="asn-card-head">
            <div><span className="kicker">{a.key} · {a.warehouseName}</span>
              <strong>{a.cartonCount} cartons · Arrival {a.expectedArrival}</strong>
              <p className="muted">{a.items.map(i=>`${i.sku} × ${i.expectedQty} (rec: ${i.receivedQty??0})`).join(', ')}{a.dockWindow?` · ${a.dockWindow}`:''}</p>
            </div>
            <div className="actions">
              <span className={'status '+(a.status==='RECEIVED'?'positive':'')}>{a.status}</span>
              {a.gatePass&&<button type="button" className="button small secondary" onClick={()=>setOpenPassKey(cur=>cur===a.key?'':a.key)}>
                <QrCode size={14}/> {openPassKey===a.key?'Hide Pass':'Gate Pass'}
              </button>}
            </div>
          </div>
          {openPassKey===a.key&&a.gatePass&&<div style={{marginTop:12}}><GatePassCard pass={a.gatePass} compact/></div>}
        </article>)}</div>}
      </section>
    </div>}

    {section==='billing'&&<div className="portal-grid">
      <section className="panel">
        <h3>Billing, Razorpay Payments &amp; B2B GST Invoices ({initial.payments.length})</h3>
        {!initial.payments.length?<p className="muted">No captured payments recorded yet.</p>:
        <div className="table-wrap"><table><thead><tr><th>Receipt</th><th>Booking Ref</th><th>Razorpay Payment ID</th><th>Tax Mode (SAC 996729)</th><th>Paid Amount</th><th>Actions</th></tr></thead>
          <tbody>{initial.payments.map(p=><tr key={p.key}>
            <td><strong>{p.receipt}</strong><br/><small className="muted">{p.paidAt.slice(0,10)}</small></td>
            <td>{p.reference}</td>
            <td><code>{p.razorpayPaymentId}</code></td>
            <td className="tabular-cell">{p.gstBreakdown.mode==='IGST'?`IGST ${money(p.gstBreakdown.igst)}`:`CGST ${money(p.gstBreakdown.cgst)} + SGST ${money(p.gstBreakdown.sgst)}`}</td>
            <td className="tabular-cell"><strong>{money(p.amount)}</strong>{p.refunded>0&&<small className="muted"> (Ref: {money(p.refunded)})</small>}</td>
            <td><div className="actions">
              {p.invoice?.number&&<a className="button small" href={'/api/download/invoice/'+encodeURIComponent(p.receipt)}><Download size={13}/> GST PDF</a>}
              <a className="button small secondary" href={'/api/download/payment/'+encodeURIComponent(p.receipt)}><Download size={13}/> Receipt</a>
            </div></td>
          </tr>)}</tbody>
        </table></div>}
      </section>

      <section className="panel">
        <h3>Security Deposit &amp; Lease Balance Ledger</h3>
        {!initial.bookings.length?<p className="muted">No warehouse leases.</p>:
        <div className="table-wrap"><table><thead><tr><th>Booking</th><th>Facility</th><th>Total Quote</th><th>Paid Online</th><th>Balance / Deposit</th><th>Status</th></tr></thead>
          <tbody>{initial.bookings.map(b=><tr key={b.key}>
            <td><strong>{b.key}</strong></td>
            <td>{b.warehouseName}</td>
            <td className="tabular-cell">{money(b.total)}</td>
            <td className="tabular-cell">{money(b.amount)}</td>
            <td className="tabular-cell">{money(b.deposit)}</td>
            <td><span className="status">{b.status}</span></td>
          </tr>)}</tbody>
        </table></div>}
      </section>
    </div>}
  </SellerShell>;
}
