'use client';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bell,
  CalendarPlus,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  PackageMinus,
  QrCode,
  ReceiptText,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
  Webhook,
} from 'lucide-react';
import {
  API_KEY_SCOPES,
  formatPaiseINR,
  NOTIFICATION_EVENTS,
  WEBHOOK_EVENTS,
  WORKSPACE_ROLE_LABEL,
  WORKSPACE_ROLES,
  type WorkspaceRole,
} from '@shared/saas-shared';
import {pushToast} from './toast-provider';
import {FieldHint,InfoTip} from './dashboard-clarity';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';

export function SellerTeamPanel() {
  const [data,setData]=useState<{
    workspace:{id:string;name:string;slug:string};
    members:Array<{id:string;userId:string;name:string;email:string;role:WorkspaceRole;status:string}>;
    invites:Array<{id:string;email:string;role:WorkspaceRole;status:string;expiresAt:string}>;
  }|null>(null);
  const [email,setEmail]=useState('');
  const [role,setRole]=useState<WorkspaceRole>('SELLER_OPS');
  const [acceptToken,setAcceptToken]=useState('');
  const [lastToken,setLastToken]=useState('');
  const [err,setErr]=useState('');
  const [busy,setBusy]=useState(false);

  async function refresh() {
    setErr('');
    const res=await fetch('/api/saas/workspaces/team',{cache:'no-store'});
    const body=await res.json().catch(()=>null);
    if(!res.ok){setErr(body?.error||'Team access requires Seller Owner permissions.');return;}
    setData(body);
  }
  useEffect(()=>{void refresh();},[]);

  async function sendInvite(e:FormEvent) {
    e.preventDefault();
    setBusy(true);setErr('');
    try {
      const res=await fetch('/api/saas/workspaces/invites',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email,role}),
      });
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Could not invite member.');
      setLastToken(body.inviteToken);
      setEmail('');
      pushToast({title:'Teammate invited',description:`Invite generated for ${body.email}.`,tone:'success'});
      await refresh();
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  async function handleAccept(e:FormEvent) {
    e.preventDefault();
    if(!acceptToken.trim())return;
    setBusy(true);setErr('');
    try {
      const res=await fetch('/api/saas/workspaces/invites/accept',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:acceptToken.trim()}),
      });
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Could not accept invite.');
      setAcceptToken('');
      pushToast({title:'Joined workspace',description:body.workspace?.name,tone:'success'});
      window.dispatchEvent(new CustomEvent('zyntek-workspace-switched',{detail:{workspaceId:body.workspace?.id}}));
      await refresh();
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  async function changeRole(userId:string,nextRole:WorkspaceRole) {
    setBusy(true);
    try {
      const res=await fetch(`/api/saas/workspaces/members/${userId}/role`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:nextRole}),
      });
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Role update failed.');
      await refresh();
      pushToast({title:'Role updated',tone:'success'});
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  async function revokeMember(userId:string) {
    setBusy(true);
    try {
      const res=await fetch(`/api/saas/workspaces/members/${userId}/revoke`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:'{}',
      });
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Could not revoke access.');
      await refresh();
      pushToast({title:'Access revoked',tone:'default'});
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  async function revokeInvite(inviteId:string) {
    setBusy(true);
    try {
      await fetch(`/api/saas/workspaces/invites/${inviteId}/revoke`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:'{}',
      });
      await refresh();
    } finally {setBusy(false);}
  }

  return <section className="grid gap-4">
    <div className="panel" style={{padding:20,display:'grid',gap:14}}>
      <div className="record-title">
        <div><h2>Team &amp; Permissions {data?.workspace?`· ${data.workspace.name}`:''} <InfoTip tipKey="seller.workspaceRoles"/></h2></div>
      </div>
      {err&&<p className="notice">{err}</p>}
      <form className="grid-form" onSubmit={sendInvite} style={{display:'grid',gridTemplateColumns:'1fr 200px auto',gap:10,alignItems:'end'}}>
        <label>Teammate email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="ops@brand.in" required/></label>
        <label>Role <InfoTip tipKey="seller.workspaceRoles"/><select value={role} onChange={e=>setRole(e.target.value as WorkspaceRole)}>
          {WORKSPACE_ROLES.map(r=><option key={r} value={r}>{WORKSPACE_ROLE_LABEL[r]}</option>)}
        </select></label>
        <button className="button small" type="submit" disabled={busy}><UserPlus size={15}/> Send invite</button>
      </form>
      {lastToken&&<div className="panel" style={{padding:12,display:'flex',justifyContent:'space-between',alignItems:'center',gap:10}}>
        <span style={{fontSize:'.85rem'}}>Invite token (copy &amp; share): <code className="tabular">{lastToken}</code></span>
        <button type="button" className="button secondary small" onClick={()=>{void navigator.clipboard.writeText(lastToken);pushToast({title:'Token copied',tone:'success'});}}><Copy size={13}/> Copy</button>
      </div>}
    </div>

    {data&&<div className="panel table-wrap">
      <h3>Active &amp; Revoked Members ({data.members.length})</h3>
      <table>
        <thead><tr><th>Member</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{data.members.map(m=><tr key={m.id}>
          <td><strong>{m.name}</strong><br/><small className="muted">{m.email}</small></td>
          <td>
            <select disabled={m.status!=='ACTIVE'||busy} value={m.role} onChange={e=>void changeRole(m.userId,e.target.value as WorkspaceRole)}>
              {WORKSPACE_ROLES.map(r=><option key={r} value={r}>{WORKSPACE_ROLE_LABEL[r]}</option>)}
            </select>
          </td>
          <td><span className={'status '+(m.status==='ACTIVE'?'positive':'')}>{m.status}</span></td>
          <td>{m.status==='ACTIVE'&&<button type="button" className="button secondary small" disabled={busy} onClick={()=>void revokeMember(m.userId)}><Trash2 size={13}/> Revoke</button>}</td>
        </tr>)}</tbody>
      </table>
    </div>}

    {data&&data.invites.length>0&&<div className="panel table-wrap">
      <h3>Invitations</h3>
      <table>
        <thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Expires</th><th>Action</th></tr></thead>
        <tbody>{data.invites.map(inv=><tr key={inv.id}>
          <td>{inv.email}</td>
          <td>{WORKSPACE_ROLE_LABEL[inv.role]}</td>
          <td><span className="status">{inv.status}</span></td>
          <td className="tabular">{inv.expiresAt.slice(0,10)}</td>
          <td>{inv.status==='PENDING'&&<button type="button" className="button secondary small" onClick={()=>void revokeInvite(inv.id)}>Revoke</button>}</td>
        </tr>)}</tbody>
      </table>
    </div>}

    <form className="panel" style={{padding:16,display:'flex',gap:10,alignItems:'end',flexWrap:'wrap'}} onSubmit={handleAccept}>
      <label style={{flex:1,minWidth:220}}>Accept an invitation token for another company<input value={acceptToken} onChange={e=>setAcceptToken(e.target.value)} placeholder="ZINV_..."/><FieldHint hintKey="inviteToken"/></label>
      <button className="button secondary small" type="submit" disabled={busy}><Users size={14}/> Join workspace</button>
    </form>
  </section>;
}

export function SellerReceiptsAndSelfServicePanel({
  bookings,
}:{
  bookings:Array<{key:string;warehouse:string;warehouseName:string;start:string;end:string;status:string;positionCodes:string[]}>;
}) {
  const [receipts,setReceipts]=useState<any[]>([]);
  const [qrMap,setQrMap]=useState<Record<string,string>>({});
  const [pickups,setPickups]=useState<any[]>([]);
  const [selectedBooking,setSelectedBooking]=useState(bookings[0]?.key??'');
  const [newEnd,setNewEnd]=useState('');
  const [extPreview,setExtPreview]=useState<any|null>(null);
  const [pickupSku,setPickupSku]=useState('');
  const [pickupPos,setPickupPos]=useState(bookings[0]?.positionCodes[0]??'');
  const [pickupQty,setPickupQty]=useState(1);
  const [pickupDate,setPickupDate]=useState(new Date().toISOString().slice(0,10));
  const [pickupTime,setPickupTime]=useState('11:00');
  const [msg,setMsg]=useState('');
  const [err,setErr]=useState('');

  async function load() {
    const [rRes,pRes]=await Promise.all([
      fetch('/api/saas/receipts',{cache:'no-store'}),
      fetch('/api/saas/pickups',{cache:'no-store'}),
    ]);
    if(rRes.ok) {
      const rData=await rRes.json();
      setReceipts(rData.receipts??[]);
      setQrMap(rData.qrByBooking??{});
    }
    if(pRes.ok) {
      const pData=await pRes.json();
      setPickups(pData.pickups??[]);
    }
  }
  useEffect(()=>{void load();},[]);

  async function fetchQr(bKey:string) {
    const res=await fetch(`/api/saas/bookings/${encodeURIComponent(bKey)}/qr`,{cache:'no-store'});
    if(res.ok) {
      const d=await res.json();
      setQrMap(prev=>({...prev,[bKey]:d.token}));
    }
  }

  async function previewExtension() {
    setErr('');setExtPreview(null);
    if(!selectedBooking||!newEnd)return;
    const res=await fetch(`/api/saas/bookings/${encodeURIComponent(selectedBooking)}/extend-preview?newEnd=${encodeURIComponent(newEnd)}`,{cache:'no-store'});
    const body=await res.json();
    if(!res.ok){setErr(body.error||'Extension check failed.');return;}
    setExtPreview(body);
  }

  async function confirmExtension() {
    setErr('');setMsg('');
    const res=await fetch(`/api/saas/bookings/${encodeURIComponent(selectedBooking)}/extend`,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({newEnd}),
    });
    const body=await res.json();
    if(!res.ok){setErr(body.error||'Could not extend booking.');return;}
    setExtPreview(null);
    setMsg(`Booking ${selectedBooking} extended to ${newEnd}. Additional charge: ${formatPaiseINR(body.additionalTotalPaise)}.`);
    pushToast({title:'Booking extended',description:`Extended until ${newEnd}`,tone:'success'});
  }

  async function submitPickup(e:FormEvent) {
    e.preventDefault();
    setErr('');setMsg('');
    const res=await fetch('/api/saas/pickups',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        bookingKey:selectedBooking,
        slotDate:pickupDate,
        slotTime:pickupTime,
        items:[{sku:pickupSku.trim(),position:pickupPos.trim(),quantity:Number(pickupQty)}],
      }),
    });
    const body=await res.json();
    if(!res.ok){setErr(body.error||'Could not schedule pickup.');return;}
    setMsg(`Pickup ${body.reference} scheduled for ${pickupDate} ${pickupTime} IST (awaiting warehouse handover).`);
    pushToast({title:'Pickup scheduled',description:body.reference,tone:'success'});
    await load();
  }

  async function respondReceipt(receiptId:string,action:'confirm_later_delivery'|'report_issue') {
    const note=window.prompt(action==='report_issue'?'Describe the discrepancy or issue':'Confirm follow-up delivery note');
    if(!note)return;
    const res=await fetch(`/api/saas/receipts/${receiptId}/respond`,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,note}),
    });
    if(res.ok){pushToast({title:'Response saved',tone:'success'});await load();}
  }

  return <section className="grid gap-4" style={{marginTop:16}}>
    {msg&&<p className="notice">{msg}</p>}
    {err&&<p className="notice">{err}</p>}

    <div className="panel" style={{padding:18,display:'grid',gap:12}}>
      <div className="record-title">
        <div><h3>Extend Storage &amp; Partial Pickups</h3></div>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:14}}>
        <div className="panel" style={{padding:16,display:'grid',gap:10}}>
          <strong><CalendarPlus size={15}/> Request Extra Storage Days <InfoTip tipKey="seller.extendStorage"/></strong>
          <label>Select Booking<select value={selectedBooking} onChange={e=>setSelectedBooking(e.target.value)}>
            {bookings.map(b=><option key={b.key} value={b.key}>{b.key} · {b.warehouseName} (ends {b.end})</option>)}
          </select></label>
          <div style={{display:'flex',gap:8,alignItems:'end'}}>
            <label style={{flex:1}}>New End Date<input type="date" value={newEnd} onChange={e=>setNewEnd(e.target.value)}/></label>
            <button type="button" className="button secondary small" onClick={()=>void previewExtension()}>Check price</button>
          </div>
          {selectedBooking&&<div style={{display:'flex',alignItems:'center',gap:8,fontSize:'.8rem'}}>
            <QrCode size={14}/>
            {qrMap[selectedBooking]
              ?<span>QR Ref: <code className="tabular">{qrMap[selectedBooking]}</code></span>
              :<button type="button" className="text-link" onClick={()=>void fetchQr(selectedBooking)}>Show check-in QR ref</button>}
          </div>}
          {extPreview&&<div className="panel" style={{padding:10,fontSize:'.86rem',display:'grid',gap:6}}>
            <span>Added {extPreview.addedDays} day(s) until {extPreview.newEnd}</span>
            <strong className="tabular">{formatPaiseINR(extPreview.additionalTotalPaise)}</strong>
            <button type="button" className="button small" onClick={()=>void confirmExtension()}>Confirm Extension</button>
          </div>}
        </div>

        <form className="panel" style={{padding:16,display:'grid',gap:10}} onSubmit={submitPickup}>
          <strong><PackageMinus size={15}/> Request Partial / Full Pickup <InfoTip tipKey="seller.partialPickup"/></strong>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
            <label>Product SKU<input value={pickupSku} onChange={e=>setPickupSku(e.target.value)} placeholder="SKU-104" required/></label>
            <label>Storage Bay<input value={pickupPos} onChange={e=>setPickupPos(e.target.value)} placeholder="e.g. A-01" required/></label>
            <label>Quantity<input type="number" min={1} value={pickupQty} onChange={e=>setPickupQty(Number(e.target.value))} required/></label>
            <label>Pickup Date<input type="date" value={pickupDate} onChange={e=>setPickupDate(e.target.value)} required/></label>
          </div>
          <div style={{display:'flex',gap:8,alignItems:'end'}}>
            <label style={{flex:1}}>Time Window (IST)<input value={pickupTime} onChange={e=>setPickupTime(e.target.value)} placeholder="11:00" required/></label>
            <button type="submit" className="button small">Schedule Pickup</button>
          </div>
        </form>
      </div>
    </div>

    {receipts.length>0&&<div className="panel table-wrap">
      <h3>Digital Goods Receipts <InfoTip tipKey="seller.goodsReceipts"/></h3>
      <table>
        <thead><tr><th>Receipt #</th><th>Booking</th><th>Qty (Rec/Exp/Dmg)</th><th>Location</th><th>Actions</th></tr></thead>
        <tbody>{receipts.map(r=><tr key={r.id}>
          <td className="tabular"><strong>{r.receiptNumber}</strong><br/><small className="muted">{r.createdAt?.slice(0,10)}</small></td>
          <td className="tabular">{r.bookingKey}</td>
          <td className="tabular">{r.receivedQty} / {r.expectedQty} {r.damagedQty>0?`(${r.damagedQty} dmg)`:''}</td>
          <td>{r.storageLocation}</td>
          <td style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            <button type="button" className="button secondary small" onClick={()=>void respondReceipt(r.id,'confirm_later_delivery')}>Confirm balance</button>
            <button type="button" className="button secondary small" onClick={()=>void respondReceipt(r.id,'report_issue')}>Report issue</button>
          </td>
        </tr>)}</tbody>
      </table>
    </div>}

    {pickups.length>0&&<div className="panel table-wrap">
      <h3>Pickup Requests</h3>
      <table>
        <thead><tr><th>Reference</th><th>Booking</th><th>Slot</th><th>Status</th></tr></thead>
        <tbody>{pickups.map(p=><tr key={p.id}>
          <td className="tabular"><strong>{p.reference}</strong></td>
          <td className="tabular">{p.bookingKey}</td>
          <td className="tabular">{p.slotDate} {p.slotTime} IST</td>
          <td><span className={'status '+(p.status==='CONFIRMED_HANDOVER'?'positive':'')}>{p.status}</span></td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}

export function SellerCsvImporterPanel() {
  const [csvText,setCsvText]=useState('');
  const [preview,setPreview]=useState<any|null>(null);
  const [expected,setExpected]=useState<any[]>([]);
  const [msg,setMsg]=useState('');
  const [err,setErr]=useState('');
  const [busy,setBusy]=useState(false);

  async function loadExpected() {
    const res=await fetch('/api/saas/inventory',{cache:'no-store'});
    if(res.ok){const d=await res.json();setExpected(d.expected??[]);}
  }
  useEffect(()=>{void loadExpected();},[]);

  async function runPreview() {
    setErr('');setMsg('');setBusy(true);
    try {
      const res=await fetch('/api/saas/inventory/csv-preview',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:'upload.csv',csvText}),
      });
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Preview failed.');
      setPreview(body);
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  async function commit() {
    setErr('');setMsg('');setBusy(true);
    try {
      const res=await fetch('/api/saas/inventory/csv-commit',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:'upload.csv',csvText}),
      });
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Import failed.');
      setMsg(body.message);
      pushToast({title:'CSV Import Summary',description:body.message,tone:'success'});
      await loadExpected();
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  return <div className="panel" style={{padding:18,display:'grid',gap:12,marginTop:16}}>
    <div className="record-title">
      <div><h3>CSV Inventory Importer <InfoTip tipKey="seller.expectedCsv"/></h3></div>
      <div style={{display:'flex',gap:8}}>
        <a className="button secondary small" href="/api/saas/inventory/template"><Download size={14}/> Template CSV</a>
        <a className="button secondary small" href="/api/saas/inventory/export"><Download size={14}/> Export Onsite CSV</a>
      </div>
    </div>
    <p className="muted" style={{fontSize:'.85rem'}}>Imported CSV rows create expected stock records. Physical onsite inventory only increases when warehouse staff confirm a goods receipt.</p>
    {msg&&<p className="notice">{msg}</p>}
    {err&&<p className="notice">{err}</p>}
    <label>Expected Stock CSV Rows
      <textarea rows={4} value={csvText} onChange={e=>setCsvText(e.target.value)} placeholder="warehouse,sku,title,unit,expected_qty&#10;ranchi-layout-preview,SKU-101,Cotton Shirt,cartons,10"/>
      <FieldHint hintKey="expectedCsv"/>
    </label>
    <div style={{display:'flex',gap:8}}>
      <button type="button" className="button secondary small" disabled={busy||!csvText.trim()} onClick={()=>void runPreview()}><FileSpreadsheet size={14}/> Validate &amp; Preview</button>
      {preview&&preview.validCount>0&&<button type="button" className="button small" disabled={busy} onClick={()=>void commit()}>Commit Expected Stock ({preview.validCount})</button>}
    </div>
    {preview&&<div className="table-wrap">
      <p style={{fontSize:'.85rem'}}>Valid: <strong>{preview.validCount}</strong> · Duplicates: <strong>{preview.duplicateCount}</strong> · Errors: <strong>{preview.errorCount}</strong></p>
      <table>
        <thead><tr><th>Row</th><th>Warehouse</th><th>SKU</th><th>Unit</th><th>Qty</th><th>Status</th></tr></thead>
        <tbody>{preview.rows.map((r:any)=><tr key={r.rowNumber}>
          <td className="tabular">{r.rowNumber}</td><td>{r.warehouse}</td><td>{r.sku}</td><td>{r.unit}</td><td className="tabular">{r.expectedQty}</td>
          <td>{r.status==='valid'?<span className="status positive">Valid</span>:<span className="status">{r.errors.join('; ')}</span>}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {expected.length>0&&<div className="table-wrap">
      <strong>Expected Stock ({expected.length} SKUs)</strong>
      <table>
        <thead><tr><th>Warehouse</th><th>SKU</th><th>Title</th><th>Expected</th></tr></thead>
        <tbody>{expected.map(e=><tr key={e.id}><td>{e.warehouse}</td><td>{e.sku}</td><td>{e.title}</td><td className="tabular">{e.expectedQty} {e.unit}</td></tr>)}</tbody>
      </table>
    </div>}
  </div>;
}

export function SellerCurrentChargesPanel() {
  const [charges,setCharges]=useState<any|null>(null);
  const [plans,setPlans]=useState<any[]>([]);
  const [err,setErr]=useState('');
  const [busy,setBusy]=useState(false);

  async function load() {
    setErr('');
    const [bRes,pRes]=await Promise.all([
      fetch('/api/saas/billing',{cache:'no-store'}),
      fetch('/api/saas/billing/plans',{cache:'no-store'}),
    ]);
    if(bRes.ok)setCharges(await bRes.json());
    if(pRes.ok){const pd=await pRes.json();setPlans(pd.plans??[]);}
  }
  useEffect(()=>{void load();},[]);

  async function generateStatement() {
    setBusy(true);setErr('');
    try {
      const res=await fetch('/api/saas/billing/invoices/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Could not generate invoice.');
      pushToast({title:'Monthly statement generated',description:body.invoice?.invoiceNumber,tone:'success'});
      await load();
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  async function selectPlan(code:string) {
    setBusy(true);setErr('');
    try {
      const res=await fetch('/api/saas/billing/subscribe',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({planCode:code}),
      });
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Could not switch plan.');
      pushToast({title:'Subscription updated',description:body.plan?.name,tone:'success'});
      await load();
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  async function payInvoiceSandbox(invoiceId:string) {
    setBusy(true);setErr('');
    try {
      const oRes=await fetch(`/api/saas/billing/invoices/${invoiceId}/pay-order`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      const order=await oRes.json();
      if(!oRes.ok)throw new Error(order.error||'Payment order failed.');
      if(order.sandbox) {
        const vRes=await fetch(`/api/saas/billing/invoices/${invoiceId}/verify`,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            invoiceId,
            razorpay_order_id:order.orderId,
            razorpay_payment_id:order.sandboxPaymentId,
            razorpay_signature:order.sandboxSignature,
          }),
        });
        if(!vRes.ok)throw new Error('Payment verification failed.');
        pushToast({title:'Invoice paid',description:order.invoiceNumber,tone:'success'});
        await load();
      } else {
        setErr('Complete Razorpay popup checkout in live mode.');
      }
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  if(!charges)return null;

  return <section className="grid gap-4" style={{marginBottom:18}}>
    {err&&<p className="notice">{err}</p>}
    <div className="panel" style={{padding:18,display:'grid',gap:12}}>
      <div className="record-title">
        <div><small className="card-meta-inline tabular-nums">Period {charges.periodKey}</small><h2>Current Charges &amp; Statement</h2></div>
        <button type="button" className="button small" disabled={busy} onClick={()=>void generateStatement()}><ReceiptText size={14}/> Finalise Statement</button>
      </div>
      <AnimatedCardGrid variant="portal" disableParallax className="metric-cards">
        <AnimatedCard variant="portal" interactive disableParallax className="panel"><span className="kpi-label-inline">Subscription <InfoTip label="Monthly SaaS Subscription" what="Fixed monthly workspace plan fee including bundled pallet-day allowance." why="Reported clearly alongside variable storage and handling charges."/></span><strong className="tabular">{formatPaiseINR(charges.subscriptionPaise)}</strong></AnimatedCard>
        <AnimatedCard variant="portal" interactive disableParallax className="panel"><span className="kpi-label-inline">Warehouse Usage <InfoTip tipKey="seller.billingBasis"/></span><strong className="tabular">{formatPaiseINR(charges.usagePaise)}</strong></AnimatedCard>
        <AnimatedCard variant="portal" interactive disableParallax className="panel"><span className="kpi-label-inline">Prepaid Credits <InfoTip tipKey="seller.prepaidCredit"/></span><strong className="tabular">-{formatPaiseINR(charges.prepaidCreditPaise)}</strong></AnimatedCard>
        <AnimatedCard variant="portal" interactive disableParallax className="panel"><span className="kpi-label-inline">Estimated Due <InfoTip label="Estimated Open Balance" what="Subscription + Warehouse Usage minus Prepaid Credits for the current open period." why="Shows the exact amount that will convert into an invoice when the billing period closes."/></span><strong className="tabular">{formatPaiseINR(charges.balanceDuePaise)}</strong></AnimatedCard>
      </AnimatedCardGrid>
      {plans.length>0&&<div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
        <span className="muted" style={{fontSize:'.85rem'}}>Active Plan: <strong>{charges.plan?.name??'None'}</strong></span>
        {plans.map(p=><button key={p.code} type="button" className="button secondary small" disabled={busy||charges.plan?.code===p.code} onClick={()=>void selectPlan(p.code)}>
          {p.name} ({formatPaiseINR(p.pricePaise)}/mo)
        </button>)}
      </div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Description</th><th>Basis <InfoTip tipKey="seller.billingBasis"/></th><th>Qty × Unit</th><th>Dates</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>{charges.lines.length?charges.lines.map((l:any,idx:number)=><tr key={idx}>
            <td>{l.description}{l.bookingKey?<><br/><small className="muted">{l.bookingKey}</small></>:null}</td>
            <td><span className="status">{l.billingBasis}</span></td>
            <td className="tabular">{l.quantity} · {l.unit}</td>
            <td className="tabular">{l.dates}</td>
            <td className="tabular">{formatPaiseINR(l.unitRatePaise)}</td>
            <td className="tabular"><strong>{formatPaiseINR(l.amountPaise)}</strong></td>
          </tr>):<tr><td colSpan={6} className="muted">No billable charges recorded yet in {charges.periodKey}.</td></tr>}</tbody>
        </table>
      </div>
    </div>

    {charges.invoices?.length>0&&<div className="panel table-wrap">
      <h3>Monthly Invoices</h3>
      <table>
        <thead><tr><th>Invoice #</th><th>Period</th><th>Subscription</th><th>Usage</th><th>Credit</th><th>Balance Due</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{charges.invoices.map((inv:any)=><tr key={inv.id}>
          <td className="tabular"><strong>{inv.invoiceNumber}</strong></td>
          <td className="tabular">{inv.periodKey}</td>
          <td className="tabular">{formatPaiseINR(inv.subscriptionPaise)}</td>
          <td className="tabular">{formatPaiseINR(inv.usagePaise)}</td>
          <td className="tabular">{formatPaiseINR(inv.prepaidCreditPaise)}</td>
          <td className="tabular"><strong>{formatPaiseINR(inv.balanceDuePaise)}</strong></td>
          <td><span className={'status '+(inv.status==='PAID'?'positive':'')}>{inv.status}</span></td>
          <td>{inv.balanceDuePaise>0&&<button type="button" className="button small" disabled={busy} onClick={()=>void payInvoiceSandbox(inv.id)}>Pay balance</button>}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}

export function SellerNotificationsAndIntegrationsPanel() {
  const [prefs,setPrefs]=useState<any|null>(null);
  const [deliveries,setDeliveries]=useState<any[]>([]);
  const [apiKeys,setApiKeys]=useState<any[]>([]);
  const [webhooks,setWebhooks]=useState<any[]>([]);
  const [hookDeliveries,setHookDeliveries]=useState<any[]>([]);
  const [newKeyName,setNewKeyName]=useState('');
  const [createdKeySecret,setCreatedKeySecret]=useState('');
  const [hookUrl,setHookUrl]=useState('');
  const [createdHookSecret,setCreatedHookSecret]=useState('');
  const [busy,setBusy]=useState(false);

  async function load() {
    const [nRes,iRes]=await Promise.all([
      fetch('/api/saas/notifications',{cache:'no-store'}),
      fetch('/api/saas/integrations',{cache:'no-store'}),
    ]);
    if(nRes.ok){const n=await nRes.json();setPrefs(n.preferences);setDeliveries(n.deliveries??[]);}
    if(iRes.ok){const i=await iRes.json();setApiKeys(i.apiKeys??[]);setWebhooks(i.webhooks??[]);setHookDeliveries(i.deliveries??[]);}
  }
  useEffect(()=>{void load();},[]);

  async function savePrefs() {
    if(!prefs)return;
    setBusy(true);
    try {
      const res=await fetch('/api/saas/notifications/preferences',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(prefs),
      });
      if(res.ok)pushToast({title:'Notification preferences saved',tone:'success'});
    } finally {setBusy(false);}
  }

  async function createApiKey(e:FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res=await fetch('/api/saas/integrations/api-keys',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name:newKeyName,scopes:[...API_KEY_SCOPES]}),
      });
      const body=await res.json();
      if(res.ok){setCreatedKeySecret(body.secretKey);setNewKeyName('');await load();}
    } finally {setBusy(false);}
  }

  async function createWebhook(e:FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res=await fetch('/api/saas/integrations/webhooks',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({url:hookUrl,events:[...WEBHOOK_EVENTS]}),
      });
      const body=await res.json();
      if(res.ok){setCreatedHookSecret(body.secret);setHookUrl('');await load();}
    } finally {setBusy(false);}
  }

  const eventLabel:Record<string,string>={
    goods_received:'Goods received',
    discrepancy_opened:'Discrepancy alert',
    booking_expiring:'Lease expiring soon',
    pickup_confirmed:'Pickup handed over',
    invoice_issued:'Invoice issued',
  };

  return <section className="grid gap-4">
    {prefs&&<div className="panel" style={{padding:20,display:'grid',gap:12}}>
      <div className="record-title"><div><h2 className="inline-title"><Bell size={18}/> Notification Preferences</h2></div>
        <button type="button" className="button small" disabled={busy} onClick={()=>void savePrefs()}>Save Preferences</button>
      </div>
      <div style={{display:'flex',gap:16,flexWrap:'wrap'}}>
        <label className="inline-label"><input type="checkbox" checked={prefs.inApp} onChange={e=>setPrefs({...prefs,inApp:e.target.checked})}/> In-app inbox</label>
        <label className="inline-label"><input type="checkbox" checked={prefs.emailEnabled} onChange={e=>setPrefs({...prefs,emailEnabled:e.target.checked})}/> Email notifications</label>
        <label className="inline-label"><input type="checkbox" checked={prefs.whatsappEnabled} onChange={e=>setPrefs({...prefs,whatsappEnabled:e.target.checked})}/> WhatsApp alerts (opt-in)</label>
      </div>
      <div style={{display:'flex',gap:14,flexWrap:'wrap'}}>
        {NOTIFICATION_EVENTS.map(ev=><label key={ev} className="inline-label">
          <input type="checkbox" checked={prefs.events?.[ev]??true} onChange={e=>setPrefs({...prefs,events:{...prefs.events,[ev]:e.target.checked}})}/>
          {eventLabel[ev]??ev.replaceAll('_',' ')}
        </label>)}
      </div>
    </div>}

    {deliveries.length>0&&<div className="panel table-wrap">
      <h3>Notification Delivery Log</h3>
      <table>
        <thead><tr><th>Event</th><th>Channel</th><th>Message</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{deliveries.map(d=><tr key={d.id}>
          <td>{d.title}</td><td>{d.channel}</td><td><Link className="text-link" href={d.actionHref}>{d.message}</Link></td>
          <td><span className={'status '+(d.status==='DELIVERED'?'positive':'')}>{d.status}</span>{d.lastError&&<small style={{display:'block'}}>{d.lastError}</small>}</td>
          <td>{d.status==='FAILED'&&<button type="button" className="button secondary small" onClick={async()=>{await fetch(`/api/saas/notifications/${d.id}/retry`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await load();}}><RefreshCw size={12}/> Retry</button>}</td>
        </tr>)}</tbody>
      </table>
    </div>}

    <details className="ops-more-details">
      <summary>Developer Integrations (Optional) <span>API Keys &amp; Outbound Webhooks for ERP sync</span></summary>
      <div style={{display:'grid',gap:12}}>
        <div><h3><KeyRound size={15}/> Workspace API Keys &amp; <Webhook size={15}/> Signed Webhooks <InfoTip tipKey="seller.webhooks"/></h3></div>
        <form style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'start'}} onSubmit={createApiKey}>
          <label style={{flex:'1 1 240px'}}>API Key Label<input value={newKeyName} onChange={e=>setNewKeyName(e.target.value)} placeholder="ERP Sync Key" required/><FieldHint hintKey="apiKeyName"/></label>
          <button className="button small" type="submit" disabled={busy} style={{marginTop:22}}>Create API Key</button>
        </form>
        {createdKeySecret&&<p className="notice">Copy secret key now (shown once): <code>{createdKeySecret}</code></p>}
        {apiKeys.length>0&&<div className="table-wrap"><table>
          <thead><tr><th>Name</th><th>Prefix</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{apiKeys.map(k=><tr key={k.id}>
            <td>{k.name}</td><td><code>{k.keyPrefix}…</code></td><td>{k.revokedAt?'Revoked':'Active'}</td>
            <td>{!k.revokedAt&&<button type="button" className="button secondary small" onClick={async()=>{await fetch(`/api/saas/integrations/api-keys/${k.id}/revoke`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await load();}}>Revoke</button>}</td>
          </tr>)}</tbody>
        </table></div>}

        <form style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'start'}} onSubmit={createWebhook}>
          <label style={{flex:'1 1 260px'}}>Webhook Destination URL<input type="url" value={hookUrl} onChange={e=>setHookUrl(e.target.value)} placeholder="https://erp.brand.in/hooks/zyntek" required/><FieldHint hintKey="webhookUrl"/></label>
          <button className="button small" type="submit" disabled={busy} style={{marginTop:22}}>Add Webhook</button>
        </form>
        {createdHookSecret&&<p className="notice">Webhook HMAC signing secret: <code>{createdHookSecret}</code></p>}
        {hookDeliveries.length>0&&<div className="table-wrap"><table>
          <thead><tr><th>Event ID</th><th>Event</th><th>Status</th><th>Attempts</th></tr></thead>
          <tbody>{hookDeliveries.map(d=><tr key={d.id}>
            <td><code>{d.eventId}</code></td><td>{d.eventType}</td><td>{d.status}{d.httpStatus?` (${d.httpStatus})`:''}</td><td className="tabular">{d.attempts}</td>
          </tr>)}</tbody>
        </table></div>}
      </div>
    </details>
  </section>;
}
