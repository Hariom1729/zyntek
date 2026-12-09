'use client';
import {useState,type FormEvent} from 'react';
import {AlertTriangle,ArrowUpRight,CalendarDays,CheckCircle2,Clock3,Package,QrCode,RefreshCw,ShieldAlert,ShieldCheck,Trash2,Truck,Upload,Warehouse} from 'lucide-react';
import {
  MARKETPLACE_CHANNELS,
  type AsnRecord,
  type CapacityAlert,
  type MarketplaceChannel,
  type RestockAlert,
} from '@/lib/logistics-shared';
import type {Area,Layout,Position,UnitState} from '@/lib/space-shared';
import {indiaDate,inr,iso,asDate,statusLabel,typeLabel} from '@/lib/space-shared';
import {FloorAreas,FloorCanvas,PositionLegend,useLiveSpaces} from './warehouse-map';
import {post,Status,useJob} from './interactive';
import type {Visual} from '@/lib/visuals';
import {FieldHint,InfoTip} from './dashboard-clarity';
type Row=Record<string,any>;
const future=(days:number)=>iso(new Date(asDate(indiaDate()).getTime()+days*86400_000));
export function AvailabilityOps({warehouse,layout,states,version,start,end,blocks,holds=[],bookings=[],background}:{warehouse:string;layout:Layout;states:Record<string,UnitState>;version:number;start:string;end:string;blocks:Row[];holds?:Row[];bookings?:Row[];background?:Visual}) {
  const [selected,setSelected]=useState<string[]>([]),job=useJob();
  const selectedSet=new Set(selected);
  const live=useLiveSpaces(warehouse,start,end,{states,version,closed:false},true);
  const statusFor=(code:string)=>live.snapshot?.states[code]??states[code]??'unavailable';
  function toggle(code:string){setSelected(rows=>rows.includes(code)?rows.filter(value=>value!==code):[...rows,code]);}
  return <div className="warehouse-admin-page">
    <form className="filter-bar panel"><label>Availability from<input name="start" defaultValue={start} type="date" required/></label><label>Through (exclusive)<input name="end" defaultValue={end} type="date" required/></label><button className="button secondary">Show availability</button></form>
    <div className="layout-editor-grid"><div className="panel editor-canvas"><div className="space-map-heading"><h2>Published warehouse availability <InfoTip tipKey="admin.wh.states"/></h2><span className={'live-map-status '+(live.connection==='Live'?'connected':'')}>{live.connection}</span></div><PositionLegend/>
      {live.snapshot?.version!==version&&<p className="notice">The layout changed. <button type="button" className="text-link" onClick={()=>location.reload()}>Reload map</button></p>}
      <FloorCanvas layout={layout} background={background}><FloorAreas layout={layout}/>{layout.units.map(unit=><button key={unit.code} type="button" data-map-item aria-pressed={selectedSet.has(unit.code)}
        aria-label={unit.code+' · '+statusLabel[statusFor(unit.code)]} style={{left:unit.x,top:unit.y,width:unit.w,height:unit.h,transform:'rotate('+unit.rotation+'deg)'}}
        className={'floor-unit state-'+(selectedSet.has(unit.code)?'selected':statusFor(unit.code))} onClick={()=>toggle(unit.code)}>{unit.code}</button>)}</FloorCanvas></div>
      <form className="panel form" onSubmit={event=>{
        event.preventDefault();const data=Object.fromEntries(new FormData(event.currentTarget));
        void job.run(async()=>{await post('warehouses/'+warehouse+'/block',{...data,codes:selected,customer:data.customer||undefined});location.reload();});
      }}>
        <h3>Block or reserve positions</h3><p>{selected.length?selected.join(', '):'Select positions on the map.'}</p>
        <div className="split"><label>From<input type="date" name="start" defaultValue={start} required/></label><label>End date<input type="date" name="end" defaultValue={end} required/></label></div>
        <label>Action<select name="kind"><option value="maintenance">Maintenance block</option><option value="reserved">Reserve for staff or customer</option></select></label>
        <label>Customer email (optional)<input type="email" name="customer"/></label><label>Internal reason<textarea name="note" rows={3} required maxLength={500}/></label>
        <button className="button" disabled={!selected.length||job.busy}>Save date block</button><Status job={job}/>
      </form></div>
    <div className="chart-grid">
      <section className="panel"><h3>Active temporary holds <InfoTip label="10-Minute Checkout Holds" what="Bays temporarily locked while a customer reviews checkout or pays via Razorpay." why="Prevents double-booking during payment; automatically releases if unpaid when the timer expires."/></h3>{!holds.length?<p className="muted">No active holds on this warehouse.</p>:
        <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Positions</th><th>Dates</th><th>Expires</th></tr></thead><tbody>
          {holds.map(h=><tr key={h.id}><td>{h.customerName} <small>{h.customerEmail}</small></td><td>{(h.selection?.codes??[]).join(', ')}</td><td>{h.start} to {h.end}</td><td>{new Date(h.expiresAt).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})} IST</td></tr>)}
        </tbody></table></div>}</section>
      <section className="panel"><h3>Bookings in selected window</h3>{!bookings.length?<p className="muted">No overlapping bookings.</p>:
        <div className="table-wrap"><table><thead><tr><th>Booking</th><th>Customer</th><th>Positions</th><th>Dates</th><th>Status</th></tr></thead><tbody>
          {bookings.map(b=><tr key={b.key}><td><a className="text-link" href={'/admin/warehouses/'+warehouse+'/bookings?record='+b.key}>{b.key}</a></td><td>{b.company}</td><td>{(b.positionCodes??[]).join(', ')}</td><td>{b.start} to {b.end}</td><td>{b.status.replaceAll('_',' ')}</td></tr>)}
        </tbody></table></div>}</section>
    </div>
    <section className="panel"><h3>Scheduled blocks and reservations</h3>{!blocks.length?<p>No temporary maintenance blocks or reservations.</p>:
      <div className="table-wrap"><table><thead><tr><th>Positions</th><th>Dates</th><th>Status</th><th>Note</th><th>Action</th></tr></thead><tbody>{blocks.map(row=><tr key={row.key}><td>{row.positions.join(', ')}</td><td>{row.start} to {row.end}</td><td>{row.kind}</td><td>{row.note}</td>
      <td><button type="button" className="button secondary small" onClick={()=>{if(confirm('Remove this date block and reopen these positions?'))void job.run(async()=>{await post('warehouses/'+warehouse+'/block/'+row.key,{});location.reload();});}} disabled={job.busy}><Trash2 size={14}/> Reopen</button></td></tr>)}</tbody></table></div>}</section>
  </div>;
}
function InventoryForm({warehouse,booking,media,record}:{warehouse:string;booking:Row;media:{key:string;title:string}[];record?:Row}) {
  const job=useJob();
  return <form className="panel form" onSubmit={event=>{
    event.preventDefault();const fields=new FormData(event.currentTarget),data=Object.fromEntries(fields);
    void job.run(async()=>{
      const counts=Object.fromEntries(['received','returned','dispatched','damaged','reorder'].map(key=>[key,Number(fields.get(key))]));
      await post('warehouses/'+warehouse+'/inventory',{...data,...counts,reference:booking.key,media:data.media||undefined});location.reload();
    });
  }}>
    <h3>{record?'Edit stock totals':'Record inbound or outbound stock'}</h3><p>Enter cumulative totals for this customer, position and SKU.</p>
    <div className="split"><label>Position<select name="position" required defaultValue={record?.position}>{booking.positionCodes.map((id:string)=><option key={id}>{id}</option>)}</select></label><label>SKU<input name="sku" required defaultValue={record?.sku}/></label></div>
    <label>Product name<input name="title" required defaultValue={record?.title}/></label>
    <div className="split"><label>Category<input name="category" defaultValue={record?.category??booking.category}/></label><label>Product thumbnail<select name="media" defaultValue={record?.media}><option value="">No image</option>{media.map(item=><option key={item.key} value={item.key}>{item.title}</option>)}</select></label></div>
    <div className="split">{[['received','Inbound received'],['dispatched','Outbound dispatched'],['returned','Returned'],['damaged','Damaged on hand'],['reorder','Reorder level']].map(([id,label])=>
      <label key={id}>{label}<input name={id} type="number" min="0" defaultValue={record?.[id]??0} required/></label>)}</div>
    <button className="button" disabled={job.busy}>Save stock record</button><Status job={job}/>
  </form>;
}
export function BookingSpaceActions({warehouse,booking,layout,slots,inventory,media}:{warehouse:string;booking:Row;layout:Layout;slots:{key:string;date:string;time:string}[];inventory:Row[];media:{key:string;title:string}[]}) {
  const job=useJob(),[editing,setEditing]=useState<Row>();
  const active=['confirmed','rescheduled','active'].includes(booking.status);
  const unused=active&&!(booking.received>0);
  function run(action:string,data:Record<string,unknown>={},operation='manage') {
    void job.run(async()=>{await post('warehouses/'+warehouse+'/booking/'+booking.key+'/'+operation,{action,...data});location.reload();});
  }
  return <div className="warehouse-admin-page">
    <section className="panel form"><h3>Booking operations</h3>
      <div className="actions">
        {booking.status==='payment_started'&&booking.warehouseApproval!=='approved'&&<button className="button secondary small" type="button" disabled={job.busy} onClick={()=>run('approve')}>Approve booking details</button>}
        {booking.status==='payment_started'&&booking.warehouseApproval==='approved'&&<p className="notice">Warehouse details approved. Payment confirmation is still pending.</p>}
        {unused&&<button className="button secondary small" disabled={job.busy} onClick={()=>{if(confirm('Cancel this booking and release the positions?'))run('cancel');}}>Cancel unused booking</button>}
        {active&&!(booking.balance>0)&&<button className="button secondary small" disabled={job.busy} onClick={()=>{if(confirm('Complete this booking and release its positions?'))run('complete',{},'complete');}}>Complete booking</button>}
        {booking.documentKey&&<a className="text-link" href={'/api/warehouses/'+warehouse+'/booking-document/'+booking.key}>View customer document <ArrowUpRight size={14}/></a>}
        {booking.receipt&&<a className="text-link" href={'/admin/payments?q='+encodeURIComponent(booking.key)}>Payment and refunds <ArrowUpRight size={14}/></a>}
      </div>
      {unused&&<details><summary>Change dates or transfer positions</summary>
        <form className="form" onSubmit={event=>{event.preventDefault();const fields=new FormData(event.currentTarget);run('reschedule',{...Object.fromEntries(fields),codes:fields.getAll('codes')});}}>
          <div className="split"><label>Start date<input name="start" defaultValue={booking.start} type="date" required/></label><label>End date<input name="end" defaultValue={booking.end} type="date" required/></label></div>
          <label>Receiving appointment<select name="slot" defaultValue={booking.slot} required>{slots.map(row=><option key={row.key} value={row.key}>{row.date} at {row.time} IST</option>)}</select></label>
          <label>Positions<select name="codes" multiple defaultValue={booking.positionCodes} required>{layout.units.map(unit=><option key={unit.code} value={unit.code}>{unit.code} · {typeLabel[unit.type]}</option>)}</select></label>
          <p>Transfers require empty positions of equivalent value. Fully received bookings stay at their original location.</p>
          <button className="button small" disabled={job.busy}>Save new dates or positions</button>
        </form></details>}
      <details><summary>Apply admin discount</summary>
        <form className="form" onSubmit={event=>{event.preventDefault();const fields=new FormData(event.currentTarget);run('discount',{discountAmount:Number(fields.get('discountAmount')),note:String(fields.get('note')??'')});}}>
          <div className="split"><label>Discount amount (₹)<input name="discountAmount" type="number" min="1" step="0.01" required/></label><label>Reason<input name="note" required placeholder="e.g. Volume customer credit"/></label></div>
          <button className="button secondary small" disabled={job.busy}>Apply discount</button>
        </form></details>
      <form className="form" onSubmit={event=>{event.preventDefault();run('note',{note:new FormData(event.currentTarget).get('note')});}}><label>Internal note<textarea name="note" required rows={2}/></label><button className="button secondary small" disabled={job.busy}>Add internal note</button></form>
      <Status job={job}/>
    </section>
    <section className="panel"><h3>Customer inventory</h3>{!inventory.length?<p>No products have been received.</p>:<div className="table-wrap"><table><thead><tr><th>Product</th><th>Position</th><th>Received</th><th>Returned</th><th>Dispatched</th><th>Damaged</th><th>Available</th>{active&&<th>Action</th>}</tr></thead><tbody>
      {inventory.map(row=>{const available=row.received+row.returned-row.dispatched-row.damaged;const low=row.reorder>0&&available<=row.reorder;return <tr key={row.id}><td><span className="warehouse-inventory-name">{row.image&&<img src={row.image.src} alt={row.image.alt}/>}<span>{row.title}<small>{row.sku}{row.category?' · '+row.category:''}</small></span></span></td><td>{row.position}</td><td>{row.received}</td><td>{row.returned}</td><td>{row.dispatched}</td><td>{row.damaged}</td><td>{available}{low&&<span className="status" style={{marginLeft:6}}>Low</span>}</td>
        {active&&<td><button className="text-link" type="button" onClick={()=>setEditing(row)}>Edit totals</button></td>}</tr>;})}</tbody></table></div>}</section>
    {active&&<InventoryForm key={editing?.id??'new'} warehouse={warehouse} booking={booking} record={editing} media={media}/>}
  </div>;
}

export function AsnReceivingOps({warehouse,initialAsns}:{warehouse:string;initialAsns:AsnRecord[]}) {
  const [asns,setAsns]=useState<AsnRecord[]>(initialAsns);
  const [activeKey,setActiveKey]=useState('');
  const [verifiedCartons,setVerifiedCartons]=useState<number>(0);
  const [verifiedQtys,setVerifiedQtys]=useState<Record<string,number>>({});
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');

  async function updateStatus(asn:AsnRecord,status:'IN_TRANSIT'|'AT_DOCK'|'DISCREPANCY'|'RECEIVED',withItems=false) {
    setBusy(true);setError('');setNotice('');
    try{
      const payload=withItems?{
        status,
        verifiedCartons:verifiedCartons||asn.cartonCount,
        note:note||undefined,
        verifiedItems:asn.items.map(it=>({
          sku:it.sku,
          receivedQty:verifiedQtys[it.sku]??it.expectedQty,
          position:it.position,
          batchCode:it.batchCode,
          expiryDate:it.expiryDate,
        })),
      }:{status,note:note||undefined};
      const updated=await post(`warehouses/${warehouse}/asns/${asn.key}/receive`,payload) as AsnRecord;
      setAsns(cur=>cur.map(a=>a.key===updated.key?updated:a));
      setActiveKey('');
      setNotice(`ASN ${updated.key} updated to ${updated.status}${updated.status==='RECEIVED'?' and bay stock incremented atomically.':'.'}`);
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy(false);
    }
  }

  return <section className="panel">
    <div className="ops-section-head"><div><span className="kicker">Inbound Dock Receiving</span><h3>Advance Shipping Notices ({asns.length}) <InfoTip label="ASN Dock Verification" what="Confirms arrived carton counts per SKU against the seller’s scheduled shipment notice." why="Clicking Confirm Receive atomically adds verified quantities into the seller’s assigned bay inventory."/></h3></div></div>
    {notice&&<p className="notice" role="status">{notice}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {!asns.length?<p className="muted">No ASNs scheduled for this facility yet.</p>:
    <div className="asn-list">{asns.map(asn=><article key={asn.key} className="asn-card">
      <div className="asn-card-head">
        <div>
          <span className="kicker">{asn.key} · Booking {asn.bookingKey}</span>
          <strong>{asn.company} · {asn.cartonCount} cartons · Arrival {asn.expectedArrival}</strong>
          <p className="muted">{asn.items.map(i=>`${i.sku} × ${i.expectedQty} (${i.position})`).join(' · ')}{asn.dockWindow?` · ${asn.dockWindow}`:''}</p>
        </div>
        <div className="actions">
          <span className={'status '+(asn.status==='RECEIVED'?'positive':'')}>{asn.status}</span>
          {asn.status!=='RECEIVED'&&<>
            <button type="button" className="button small secondary" disabled={busy} onClick={()=>void updateStatus(asn,'IN_TRANSIT')}>In Transit</button>
            <button type="button" className="button small secondary" disabled={busy} onClick={()=>void updateStatus(asn,'AT_DOCK')}>At Dock</button>
            <button type="button" className="button small secondary" disabled={busy} onClick={()=>void updateStatus(asn,'DISCREPANCY')}>Discrepancy</button>
            <button type="button" className="button small" disabled={busy} onClick={()=>{
              setActiveKey(cur=>cur===asn.key?'':asn.key);
              setVerifiedCartons(asn.cartonCount);
              setVerifiedQtys(Object.fromEntries(asn.items.map(i=>[i.sku,i.expectedQty])));
            }}><Truck size={14}/> Verify &amp; Receive Stock</button>
          </>}
        </div>
      </div>

      {activeKey===asn.key&&asn.status!=='RECEIVED'&&<div className="asn-receive-drawer form">
        <div className="calc-grid">
          <label>Verified cartons<input type="number" min={0} value={verifiedCartons} onChange={e=>setVerifiedCartons(Math.max(0,Number(e.target.value)||0))}/></label>
          <label>Receiving note<input value={note} onChange={e=>setNote(e.target.value)} placeholder="Condition / seal number"/></label>
        </div>
        <div className="asn-verify-items">
          {asn.items.map(it=><label key={it.sku}>{it.sku} ({it.title}) → Bay {it.position}
            <input type="number" min={0} value={verifiedQtys[it.sku]??it.expectedQty} onChange={e=>setVerifiedQtys(cur=>({...cur,[it.sku]:Math.max(0,Number(e.target.value)||0)}))}/>
          </label>)}
        </div>
        <button type="button" className="button small" disabled={busy} onClick={()=>void updateStatus(asn,'RECEIVED',true)}>
          <CheckCircle2 size={14}/> Confirm Receive &amp; Increment Bay Stock
        </button>
      </div>}
    </article>)}</div>}
  </section>;
}

type VerifyResponse={
  valid:boolean;
  status:'authorized'|'expired'|'cancelled'|'invalid';
  reason:string;
  liveStatus?:string;
  pass?:{id:string;type:string;ref:string;warehouseName:string;holder:string;bays:string[];dockWindow?:string;vehicle?:string;validFrom:string;validUntil:string};
};

export function GateVerificationPanel() {
  const [token,setToken]=useState('');
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<VerifyResponse|null>(null);
  const [error,setError]=useState('');

  async function verify(e:FormEvent) {
    e.preventDefault();
    if(!token.trim())return;
    setBusy(true);setError('');
    try{
      const res=await post('warehouses/gate-pass/verify',{token:token.trim()}) as VerifyResponse;
      setResult(res);
    }catch(err){
      setError((err as Error).message);
      setResult(null);
    }finally{
      setBusy(false);
    }
  }

  return <section className="panel form">
    <span className="kicker"><QrCode size={13}/> Security Gate Verification</span>
    <h3>Verify QR Gate Pass or Reference <InfoTip tipKey="seller.qrGatePass"/></h3>
    <p className="muted">Paste a signed <code>ZGP1...</code> QR payload or enter a Booking / ASN / Dock reference ID (e.g. <code>ZB-...</code>, <code>ASN-...</code>, <code>DK-...</code>).</p>
    <form className="gate-verify-form" onSubmit={verify}>
      <input required value={token} onChange={e=>setToken(e.target.value)} placeholder="Scan ZGP1... pass token or type reference ID"/>
      <button type="submit" className="button small" disabled={busy}>{busy?'Verifying…':'Verify Pass'}</button>
    </form>
    <FieldHint what="Accepts HMAC-signed ZGP1... tokens or direct ZB-..., ASN-..., and DK-... codes." why="Confirms cryptographic validity and checks that the pass is within its authorized date/dock window."/>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {result&&<div className={'gate-verify-result is-'+result.status} role="status">
      <div className="gate-verify-head">
        {result.valid?<ShieldCheck size={18}/>:<ShieldAlert size={18}/>}
        <strong>{result.status.toUpperCase()}</strong>
        <span>{result.reason}</span>
      </div>
      {result.pass&&<dl className="gate-pass-meta">
        <div><dt>Pass ID</dt><dd>{result.pass.id}</dd></div>
        <div><dt>Warehouse</dt><dd>{result.pass.warehouseName}</dd></div>
        <div><dt>Holder</dt><dd>{result.pass.holder}</dd></div>
        <div><dt>Bays / Dock</dt><dd>{result.pass.bays.join(', ')||'—'}</dd></div>
        <div><dt>Window</dt><dd>{result.pass.dockWindow||`${result.pass.validFrom} → ${result.pass.validUntil}`}</dd></div>
        {result.liveStatus&&<div><dt>Live Status</dt><dd>{result.liveStatus}</dd></div>}
      </dl>}
    </div>}
  </section>;
}

export function AdminChannelSyncPanel({
  warehouse,
  restockAlerts,
  capacityAlerts,
}:{
  warehouse:string;
  restockAlerts:RestockAlert[];
  capacityAlerts:CapacityAlert[];
}) {
  const [channel,setChannel]=useState<MarketplaceChannel>('Flipkart');
  const [csv,setCsv]=useState('');
  const [busy,setBusy]=useState(false);
  const [msg,setMsg]=useState('');
  const [err,setErr]=useState('');

  async function runSync(e:FormEvent) {
    e.preventDefault();
    if(!csv.trim())return;
    setBusy(true);setErr('');setMsg('');
    try{
      const res=await post('warehouses/channel-sync',{warehouse,channel,csv,source:'csv'});
      setMsg(`Synced ${res.processedRows} ${channel} row(s) — deducted ${res.totalDeducted} unit(s).`);
    }catch(error){
      setErr((error as Error).message);
    }finally{
      setBusy(false);
    }
  }

  return <div className="ops-channel-stack">
    {(restockAlerts.length>0||capacityAlerts.length>0)&&<section className="alert-strip" aria-label="Warehouse restock and capacity alerts">
      {restockAlerts.map(a=><article key={a.id} className={'alert-card panel is-'+a.severity}>
        <div className="alert-card-head"><AlertTriangle size={15}/><strong>{a.sku} · {a.daysOfCover}d cover</strong></div>
        <p>{a.message}</p>
      </article>)}
      {capacityAlerts.map(a=><article key={a.id} className="alert-card panel is-capacity">
        <div className="alert-card-head"><Package size={15}/><strong>{a.zone} · {a.utilizationPct}% utilized</strong></div>
        <p>{a.message}</p>
      </article>)}
    </section>}
    <section className="panel form">
      <span className="kicker"><RefreshCw size={13}/> Marketplace Sync</span>
      <h3>Bulk Channel Deduction (CSV)</h3>
      <form className="form" onSubmit={runSync}>
        <label>Channel<select value={channel} onChange={e=>setChannel(e.target.value as MarketplaceChannel)}>
          {MARKETPLACE_CHANNELS.map(c=><option key={c} value={c}>{c}</option>)}
        </select></label>
        <label>Order CSV (<code>sku,quantity,order_id</code>)
          <textarea rows={3} value={csv} onChange={e=>setCsv(e.target.value)} placeholder={'sku,quantity,order_id\nSKU-104,4,ORD-1029'}/>
        </label>
        <button type="submit" className="button small" disabled={busy}><Upload size={14}/> {busy?'Syncing…':'Run Channel Deduction'}</button>
      </form>
      {msg&&<p className="notice">{msg}</p>}
      {err&&<p className="form-error">{err}</p>}
    </section>
  </div>;
}
