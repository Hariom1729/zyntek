'use client';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {ArrowRight,ArrowUpRight,CalendarClock,CheckCircle2,Download,FileCheck2,Lock,Package,QrCode,ShieldAlert,ShieldCheck,Truck,Upload,Warehouse} from 'lucide-react';
import {
  BUSINESS_TYPES,
  SELLER_MARKETPLACES,
  SELLER_STATUS_LABEL,
  isAdminRole,
  type SellerDocumentMeta,
  type SellerProfileDto,
} from '@shared/portal-shared';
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
} from '@shared/logistics-shared';
import {indiaDate} from '@shared/space-utils';
import {safeNavigationHref} from '@shared/url-safety';
import {AccountInventoryPortal} from './account-inventory';
import {AccountSecurityCard} from './account-security';
import {GatePassCard} from './gate-pass';
import {money,post} from './interactive';
import {SellerShell} from './seller-shell';
import {FieldHint,InfoTip} from './dashboard-clarity';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {RollingNumber} from './motion-primitives';
import {
  SellerCsvImporterPanel,
  SellerCurrentChargesPanel,
  SellerNotificationsAndIntegrationsPanel,
  SellerReceiptsAndSelfServicePanel,
  SellerTeamPanel,
} from './seller-saas-views';
import {SellerProductsManager} from './seller-products';
import {SellerPayoutsPanel} from './seller-payouts';
import type {PickerMediaItem} from './product-image-picker';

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
  products?:Record<string,any>[];
  sellerMedia?:PickerMediaItem[];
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
  const [pan,setPan]=useState('');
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
  const [availableDoors,setAvailableDoors]=useState<string[]>([...DOCK_DOORS]);
  const [availableSlots,setAvailableSlots]=useState<string[]>([...DOCK_TIME_SLOTS]);
  const [reserveDock,setReserveDock]=useState(true);

  useEffect(()=>{
    const booking=initial.logistics.bookings.find(b=>b.key===asnBookingKey);
    const wh=booking?.warehouse;
    if(!wh)return;
    let activeReq=true;
    fetch(`/api/warehouses/${encodeURIComponent(wh)}/docks?date=${encodeURIComponent(asnArrival)}`,{cache:'no-store'})
      .then(r=>r.ok?r.json():null)
      .then((data:{doors?:string[];slots?:string[]}|null)=>{
        if(!activeReq||!data)return;
        if(Array.isArray(data.doors)&&data.doors.length){
          setAvailableDoors(data.doors);
          setAsnDockDoor(cur=>data.doors!.includes(cur)?cur:data.doors![0]);
        }
        if(Array.isArray(data.slots)&&data.slots.length){
          setAvailableSlots(data.slots);
          setAsnDockTime(cur=>data.slots!.includes(cur)?cur:data.slots![0]);
        }
      })
      .catch(()=>{/* keep default slots */});
    return ()=>{activeReq=false;};
  },[asnBookingKey,asnArrival,initial.logistics.bookings]);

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
      {(!isVerified||initial.kpis.activeBays===0)&&<section className="simple-onboarding-bar" aria-label="Getting started steps">
        <div>
          <strong>Getting started with ZYNTEK Storage</strong>
          <p className="muted" style={{margin:'2px 0 0',fontSize:'.84rem'}}>Follow these 3 simple steps to store and ship your products.</p>
        </div>
        <div className="simple-onboarding-steps">
          <Link href="/seller/verification" className={'simple-step-pill '+(isVerified?'is-done':'is-current')}>1. Verify Business {isVerified?'✓':''}</Link>
          <Link href="/warehouse-booking" className={'simple-step-pill '+(initial.kpis.activeBays>0?'is-done':isVerified?'is-current':'')}>2. Book Storage Bays {initial.kpis.activeBays>0?'✓':''}</Link>
          <Link href="/seller/inbound" className={'simple-step-pill '+(asns.length>0?'is-done':initial.kpis.activeBays>0?'is-current':'')}>3. Send Goods {asns.length>0?'✓':''}</Link>
        </div>
      </section>}

      <AnimatedCardGrid variant="portal" disableParallax className="metric-cards">
        <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Booked Bays <InfoTip tipKey="seller.kpi.activeBays"/></span><strong><RollingNumber value={initial.kpis.activeBays}/></strong><small className="muted">{initial.bookings.filter(b=>b.status==='confirmed').length} confirmed leases</small></AnimatedCard>
        <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Units in Storage <InfoTip tipKey="seller.kpi.storedUnits"/></span><strong><RollingNumber value={initial.kpis.totalStoredUnits}/></strong><small className="muted">{initial.logistics.inventory.length} tracked SKUs</small></AnimatedCard>
        <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Incoming &amp; Dispatches <InfoTip tipKey="seller.kpi.pendingAsns"/></span><strong><RollingNumber value={initial.kpis.pendingAsns}/></strong><small className="muted">{initial.kpis.openDispatches} dispatches · {docks.length} dock slots</small></AnimatedCard>
        <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Total Paid <InfoTip tipKey="seller.kpi.totalPaid"/></span><strong><RollingNumber value={Math.round(initial.kpis.totalPaidPaise/100)} prefix="₹"/></strong><small className="muted">{initial.kpis.nextDueDate?`Next due ${initial.kpis.nextDueDate}`:`${initial.payments.length} invoices`}</small></AnimatedCard>
      </AnimatedCardGrid>

      {initial.logistics.restockAlerts.length>0&&<AnimatedCard as="section" variant="portal" disableParallax className="panel form">
        <h3>Restock Reminders <InfoTip tipKey="seller.restockAlerts"/></h3>
        <AnimatedCardGrid variant="portal" disableParallax className="alert-strip">
          {initial.logistics.restockAlerts.slice(0,3).map(a=><AnimatedCard key={a.id} variant="portal" interactive disableParallax className={'alert-card panel is-'+a.severity}>
            <div className="alert-card-head"><strong>{a.sku} · {a.daysOfCover}d left</strong></div>
            <p>{a.message}</p>
            <Link href="/seller/inbound" className="button small">Send More Stock <ArrowRight size={14}/></Link>
          </AnimatedCard>)}
        </AnimatedCardGrid>
      </AnimatedCard>}

      <AnimatedCardGrid variant="portal" disableParallax className="two-col">
        <AnimatedCard as="section" variant="portal" disableParallax className="panel form">
          <h3>Quick Actions</h3>
          <div className="actions">
            <Link href="/warehouse-booking" className="button small">Book Storage Space</Link>
            <Link href="/seller/inbound" className="button small secondary">Send Goods to Warehouse</Link>
            <Link href="/seller/billing" className="button small secondary">View Bills &amp; Invoices</Link>
            <Link href="/seller/inventory" className="button small secondary">Sync Marketplace Stock</Link>
          </div>
        </AnimatedCard>
        <AnimatedCard as="section" variant="portal" disableParallax className="panel form">
          <h3>Workspace Status</h3>
          <ul className="benefits">
            <li><ShieldCheck size={16}/> Verification: <strong>{SELLER_STATUS_LABEL[verificationStatus]}</strong></li>
            <li><Warehouse size={16}/> Assigned bays: <strong>{initial.kpis.activeBays}</strong></li>
            <li><Package size={16}/> Products stored: <strong>{initial.logistics.inventory.length}</strong></li>
          </ul>
        </AnimatedCard>
      </AnimatedCardGrid>
    </div>}

    {section==='verification'&&<div className="portal-grid">
      <section className="panel form">
        <span className="kpi-label-inline" style={{fontWeight:700}}>Onboarding Progress <InfoTip tipKey="seller.kycStatus"/></span>
        <div className="order-timeline">
          <span className={'timeline-step '+(verificationStatus!=='UNVERIFIED'?'is-done':'')}>1. Submitted</span>
          <span className={'timeline-step '+(['PENDING_REVIEW','VERIFIED'].includes(verificationStatus)?'is-done':'')}>2. Waiting for Review</span>
          <span className={'timeline-step '+(verificationStatus==='VERIFIED'?'is-done':'')}>3. Verified</span>
        </div>
        {profile?.verificationNotes&&<p className="notice">Admin Review Note: {profile.verificationNotes}</p>}
      </section>

      <div className="two-col">
        <form className="panel form" onSubmit={submitKyc}>
          <div className="portal-card-head"><FileCheck2 size={18}/><h3>Business &amp; Tax Details</h3><InfoTip tipKey="seller.kycStatus"/></div>
          <label>Legal Business / Brand Name<input required value={businessName} onChange={e=>setBusinessName(e.target.value)}/><FieldHint what="Exact legal entity or trade name registered on your tax certificate." why="Appears on B2B GST invoices and official warehouse storage receipts." example="Nimbus D2C Apparel Pvt Ltd"/></label>
          <div className="calc-grid">
            <label>Business Type<select value={businessType} onChange={e=>setBusinessType(e.target.value)}>
              {BUSINESS_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
            </select></label>
            <label>Warehouse Hub City<input value={warehouseCity} onChange={e=>setWarehouseCity(e.target.value)} placeholder="Ranchi / Bangalore"/><FieldHint hintKey="warehouseCity"/></label>
          </div>
          <div className="calc-grid">
            <label>GSTIN (15-char)<input maxLength={15} value={gstin} onChange={e=>setGstin(e.target.value.toUpperCase())} placeholder="20AAICZ9412K1Z5"/><FieldHint hintKey="gstin"/></label>
            <label>PAN (10-char)<input maxLength={10} value={pan} onChange={e=>setPan(e.target.value.toUpperCase())} placeholder={profile?.panMasked?`${profile.panMasked} (saved — enter to replace)`:'AAICZ9412K'}/><FieldHint hintKey="pan"/></label>
          </div>
          <label>Registered Business Address<textarea rows={2} value={registeredAddress} onChange={e=>setRegisteredAddress(e.target.value)} placeholder="Street, city, state, PIN code"/><FieldHint what="Complete registered billing address with state and PIN code." why="Determines intra-state (CGST+SGST) vs. inter-state (IGST) tax treatment."/></label>

          <div className="kyc-marketplaces">
            <span>Active Marketplaces <InfoTip label="Active Marketplaces" what="Sales channels where your brand sells inventory." why="Pre-configures outbound dispatch presets (FBA, FBF, B2C) and CSV sync templates."/></span>
            <div className="actions">{SELLER_MARKETPLACES.map(mp=><button key={mp} type="button"
              className={'button small '+(marketplaces.includes(mp)?'':'secondary')}
              onClick={()=>toggleMarketplace(mp)}>{mp}</button>)}</div>
          </div>

          <label>Supporting Business Document (GST Certificate / COIs)
            <input type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={docUploading} onChange={e=>{const f=e.target.files?.[0];if(f)void uploadKycDoc(f);}}/>
            <FieldHint what="PDF, PNG, or JPG of your GST Registration Certificate or Certificate of Incorporation." why="Reviewed by ZYNTEK compliance staff to mark your workspace Verified."/>
          </label>
          {documents.length>0&&<ul>{documents.map(d=><li key={d.key}><a className="text-link" href={safeNavigationHref(d.url,'#',{allowHttp:false,allowMailTel:false})} rel="noopener noreferrer">{d.name}</a></li>)}</ul>}

          <button type="submit" className="button" disabled={busy||docUploading}>{busy?'Submitting KYC…':'Submit / Update KYC for Verification'}</button>
        </form>

        <section className="panel form">
          <h3>Feature Access Matrix <InfoTip label="Why Features Unlock After KYC" what="Shows which tools work immediately vs. after business verification." why="Physical dock arrivals and B2B tax invoices legally require verified shipper details."/></h3>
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

    {section==='products'&&<SellerProductsManager
      initialProducts={initial.products??[]}
      initialMedia={initial.sellerMedia??[]}
      verified={isVerified}
    />}

    {section==='warehouses'&&<div className="portal-grid">
      {!initial.bookings.length?<section className="panel" style={{padding:20}}>
        <p className="muted">No mapped warehouse bookings under this seller account yet.</p>
        <Link href="/warehouse-booking" className="button">Explore Interactive Warehouse Maps <ArrowUpRight size={15}/></Link>
      </section>:initial.bookings.map(b=><div key={b.key} className="portal-grid" style={{gap:10}}>
        <article className="panel record">
          <div className="record-title">
            <div><small className="card-meta-inline">{b.key} · {b.warehouseName}</small><h3>Bays: {b.positionCodes.join(', ')||'Pending bay assignment'} <InfoTip tipKey="seller.bayCode"/></h3></div>
            <span className={'status '+(b.status==='confirmed'?'positive':'')}>{b.status}</span>
          </div>
          <dl className="facts">
            <div><dt>Lease Dates</dt><dd>{b.start} → {b.end}</dd></div>
            <div><dt>Capacity Used <InfoTip label="Bay Capacity Percentage" what="Ratio of stored physical units to your bay’s rated unit capacity." why="Reserve adjacent bays early when utilization passes 85%."/></dt><dd>{b.storedUnits} units ({b.capacityPct}%)</dd></div>
            <div><dt>Total Value</dt><dd>{money(b.total)}</dd></div>
            {b.appointmentDate&&<div><dt>Receiving Slot</dt><dd>{b.appointmentDate} · {b.time} IST</dd></div>}
          </dl>
          <div className="actions">
            {b.gatePass&&<><button type="button" className="button small secondary" onClick={()=>setOpenPassKey(cur=>cur===b.key?'':b.key)}>
              <QrCode size={14}/> {openPassKey===b.key?'Hide QR Gate Pass':'QR Gate Pass'}
            </button><InfoTip tipKey="seller.qrGatePass"/></>}
            <Link className="button small secondary" href={`/warehouse-booking/${b.warehouse}/map`}>View Facility Map <ArrowUpRight size={14}/></Link>
            {b.receipt&&<a className="button small secondary" href={'/api/download/invoice/'+encodeURIComponent(b.receipt)}><Download size={14}/> GST Invoice</a>}
          </div>
        </article>
        {openPassKey===b.key&&b.gatePass&&<GatePassCard pass={b.gatePass}/>}
      </div>)}
      <SellerReceiptsAndSelfServicePanel bookings={initial.bookings}/>
    </div>}

    {section==='inventory'&&<div className="portal-grid">
      {!isVerified&&<div className="panel" style={{padding:14}}>
        <p className="muted"><Lock size={14}/> Outbound dispatch creation is locked until your seller KYC is <strong>VERIFIED</strong>. You can still inspect live stock &amp; sync forecasts.</p>
      </div>}
      <AccountInventoryPortal initial={initial.logistics}/>
      <SellerCsvImporterPanel/>
    </div>}

    {section==='inbound'&&<div className="portal-grid">
      {!isVerified?<section className="panel form">
        <div className="portal-card-head"><Lock size={18}/><h3>Verification Required for Inbound ASNs &amp; Dock Scheduling</h3></div>
        <p className="muted">Complete your Business KYC at <Link className="text-link" href="/seller/verification">KYC &amp; Verification</Link> so ZYNTEK warehouse security and dock teams can authorize incoming vehicles.</p>
      </section>:<>
        <form className="panel form" onSubmit={scheduleVerifiedAsn}>
          <h3>Schedule Incoming Shipment (ASN) &amp; Dock Appointment <InfoTip tipKey="seller.kpi.pendingAsns"/></h3>
          {!initial.logistics.bookings.length?<p className="notice">Reserve an active warehouse bay first before creating an inbound ASN.</p>:
          <>
            <div className="calc-grid">
              <label>Warehouse Booking<select value={asnBookingKey} onChange={e=>setAsnBookingKey(e.target.value)}>
                {initial.logistics.bookings.map(b=><option key={b.key} value={b.key}>{b.warehouseName} · {b.key} ({b.positionCodes.join(', ')})</option>)}
              </select></label>
              <label>Expected Arrival<input type="date" min={indiaDate()} value={asnArrival} onChange={e=>setAsnArrival(e.target.value)} required/></label>
              <label>Carton Count<input type="number" min={1} value={asnCartons} onChange={e=>setAsnCartons(Math.max(1,Number(e.target.value)||1))} required/><FieldHint what="Total outer shipping boxes arriving on this vehicle." why="Checked against physical cartons counted at the warehouse door." example="10 cartons"/></label>
              <label>Vehicle Number<input value={asnVehicle} onChange={e=>setAsnVehicle(e.target.value.toUpperCase())} placeholder="JH01AB4521"/><FieldHint hintKey="vehicleNumber"/></label>
            </div>
            <div className="calc-grid">
              <label>SKU Code<input required value={asnSku} onChange={e=>setAsnSku(e.target.value)} placeholder="SKU-104"/><FieldHint what="Unique product identifier matching your marketplace catalogue." why="Maps incoming units directly to live bay inventory." example="SKU-104"/></label>
              <label>Item Title<input required value={asnTitle} onChange={e=>setAsnTitle(e.target.value)} placeholder="Running Shoes"/></label>
              <label>Expected Units<input type="number" min={1} value={asnQty} onChange={e=>setAsnQty(Math.max(1,Number(e.target.value)||1))} required/><FieldHint what="Total sellable pieces across all cartons." why="Used to detect short or split deliveries on Digital Goods Receipts." example="40 units"/></label>
            </div>
            <label className="inline-label"><input type="checkbox" checked={reserveDock} onChange={e=>setReserveDock(e.target.checked)}/>
              <CalendarClock size={14}/> Reserve Loading Dock Door Window
            </label>
            {reserveDock&&<div className="calc-grid">
              <label>Dock Door<select value={asnDockDoor} onChange={e=>setAsnDockDoor(e.target.value)}>
                {availableDoors.map(d=><option key={d} value={d}>{d}</option>)}
              </select><FieldHint hintKey="dockWindow"/></label>
              <label>Start Time (IST)<select value={asnDockTime} onChange={e=>setAsnDockTime(e.target.value)}>
                {availableSlots.map(s=><option key={s} value={s}>{s} IST</option>)}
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
            <div><small className="card-meta-inline">{a.key} · {a.warehouseName}</small>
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
      <SellerPayoutsPanel/>
      <SellerCurrentChargesPanel/>
      <section className="panel">
        <h3>Billing, Razorpay Payments &amp; B2B GST Invoices ({initial.payments.length}) <InfoTip tipKey="seller.gstSac"/></h3>
        {!initial.payments.length?<p className="muted">No captured payments recorded yet.</p>:
        <div className="table-wrap"><table><thead><tr><th>Receipt</th><th>Booking Ref</th><th>Razorpay Payment ID <InfoTip tipKey="seller.razorpayId"/></th><th>Tax Mode (SAC 996729) <InfoTip tipKey="seller.gstSac"/></th><th>Paid Amount</th><th>Actions</th></tr></thead>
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
        <h3>Security Deposit &amp; Lease Balance Ledger <InfoTip tipKey="seller.securityDeposit"/></h3>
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

    {section==='team'&&<SellerTeamPanel/>}

    {section==='settings'&&<div className="portal-grid">
      <SellerNotificationsAndIntegrationsPanel/>
      <AccountSecurityCard email={initial.user.email}/>
    </div>}
  </SellerShell>;
}
