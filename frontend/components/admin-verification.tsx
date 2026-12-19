'use client';
import {useMemo,useState} from 'react';
import {m} from 'framer-motion';
import {CheckCircle2,FileCheck2,QrCode,ShieldAlert,ShieldCheck,Truck,Wallet,XCircle} from 'lucide-react';
import {SELLER_STATUS_LABEL,type SellerProfileDto} from '@shared/portal-shared';
import type {AsnRecord} from '@shared/logistics-shared';
import {money,post} from './interactive';
import {AsnReceivingOps,GateVerificationPanel} from './warehouse-ops';
import {FieldHint,InfoTip} from './dashboard-clarity';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {safeNavigationHref} from '@shared/url-safety';

type AdminSellerRow=SellerProfileDto&{
  userName:string;
  userEmail:string;
  userRole:string;
  userCreatedAt:string;
};

type PendingRecord={
  kind:'booking'|'order';
  key:string;
  status:string;
  customer:string;
  amount:number;
  facility:string;
  createdAt:string;
};

type AdminPaymentRow={
  key:string;
  receipt:string;
  reference:string;
  amount:number;
  status:string;
  paidAt:string;
  razorpayPaymentId:string;
  customer:string;
};

export type AdminVerificationsInitial={
  sellerProfiles:AdminSellerRow[];
  asns:AsnRecord[];
  warehouses:Array<{key:string;title:string}>;
  payments:AdminPaymentRow[];
  pendingRecords:PendingRecord[];
};

export function AdminVerificationCenter({
  initial,
  canFinance,
}:{
  initial:AdminVerificationsInitial;
  canFinance:boolean;
}) {
  const [tab,setTab]=useState<'kyc'|'asn'|'gate'|'payments'>('kyc');
  const [sellers,setSellers]=useState<AdminSellerRow[]>(initial.sellerProfiles);
  const [pending,setPending]=useState<PendingRecord[]>(initial.pendingRecords);
  const [notesByUser,setNotesByUser]=useState<Record<string,string>>({});
  const [reconcileTarget,setReconcileTarget]=useState<PendingRecord|null>(null);
  const [reconcileStatus,setReconcileStatus]=useState<'confirmed'|'paid'|'cancelled'>('confirmed');
  const [reconcilePaymentRef,setReconcilePaymentRef]=useState('');
  const [reconcileNote,setReconcileNote]=useState('');
  const [busy,setBusy]=useState('');
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');

  const asnsByWarehouse=useMemo(()=>{
    const map=new Map<string,AsnRecord[]>();
    for(const a of initial.asns){
      const arr=map.get(a.warehouse)??[];
      arr.push(a);
      map.set(a.warehouse,arr);
    }
    return map;
  },[initial.asns]);

  async function handleSellerAction(userId:string,action:'APPROVE'|'REJECT'|'SUSPEND') {
    const notes=(notesByUser[userId]??'').trim();
    if((action==='REJECT'||action==='SUSPEND')&&!notes){
      setError('Enter review notes explaining why changes are requested or the seller is suspended.');
      return;
    }
    setBusy(userId);setError('');setNotice('');
    try{
      const updated=await post(`admin/verifications/seller/${encodeURIComponent(userId)}`,{action,notes:notes||undefined}) as SellerProfileDto;
      setSellers(cur=>cur.map(s=>s.userId===userId?{...s,...updated}:s));
      setNotice(`Seller KYC updated to ${SELLER_STATUS_LABEL[updated.verificationStatus]}.`);
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy('');
    }
  }

  async function submitReconcile(e:React.FormEvent) {
    e.preventDefault();
    if(!reconcileTarget)return;
    setBusy(reconcileTarget.key);setError('');setNotice('');
    try{
      await post('admin/verifications/reconcile',{
        kind:reconcileTarget.kind,
        key:reconcileTarget.key,
        status:reconcileStatus,
        paymentRef:reconcilePaymentRef||undefined,
        note:reconcileNote,
      });
      setPending(cur=>cur.filter(r=>r.key!==reconcileTarget.key));
      setNotice(`${reconcileTarget.key} reconciled to "${reconcileStatus}" and logged in audit trail.`);
      setReconcileTarget(null);setReconcileNote('');setReconcilePaymentRef('');
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy('');
    }
  }

  const pendingKycCount=sellers.filter(s=>s.verificationStatus==='PENDING_REVIEW').length;

  return <div className="portal-grid">
    <AnimatedCardGrid variant="portal" disableParallax className="metric-cards">
      <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Pending KYC Reviews <InfoTip tipKey="admin.verif.kycCheck"/></span><strong>{pendingKycCount}</strong><small className="muted">{sellers.filter(s=>s.verificationStatus==='VERIFIED').length} verified sellers</small></AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Inbound ASNs <InfoTip tipKey="seller.kpi.pendingAsns"/></span><strong>{initial.asns.filter(a=>a.status!=='RECEIVED').length}</strong><small className="muted">{initial.asns.length} total shipments</small></AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">Pending Reconciliation <InfoTip tipKey="admin.verif.reconcile"/></span><strong>{pending.length}</strong><small className="muted">{initial.payments.length} captured payments</small></AnimatedCard>
    </AnimatedCardGrid>

    <div className="seller-ops-tabs" role="tablist" aria-label="Admin verification workflows">
      {([['kyc','Seller KYC Queue ('+sellers.length+')',FileCheck2],['asn','Warehouse ASNs & Stock ('+initial.asns.length+')',Truck],['gate','QR Gate Pass Verification',QrCode],['payments','Order & Payment Verification',Wallet]] as const).map(([id,label,Icon])=>{
        const active=tab===id;
        return <button key={id} type="button" role="tab" aria-selected={active} className={'glide-tab'+(active?' is-active':'')} onClick={()=>setTab(id)}>
          {active&&<m.span layoutId="admin-verif-pill" className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
          <span className="glide-label"><Icon size={15}/> {label}</span>
        </button>;
      })}
    </div>

    {notice&&<p className="notice" role="status"><CheckCircle2 size={15}/> {notice}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}

    {tab==='kyc'&&<div className="portal-grid">
      {!sellers.length?<section className="panel" style={{padding:20}}><p className="muted">No seller KYC applications submitted yet.</p></section>:
      sellers.map(s=><article key={s.id} className="panel record">
        <div className="record-title">
          <div>
            <small className="card-meta-inline">{s.userEmail} · {s.businessType}</small>
            <h3>{s.businessName}</h3>
          </div>
          <span className={'status '+(s.verificationStatus==='VERIFIED'?'positive':'')}>
            {s.verificationStatus==='VERIFIED'?<ShieldCheck size={13}/>:<ShieldAlert size={13}/>} {SELLER_STATUS_LABEL[s.verificationStatus]}
          </span>
        </div>
        <dl className="facts">
          <div><dt>Account Holder</dt><dd>{s.userName}</dd></div>
          <div><dt>GSTIN</dt><dd>{s.gstin||'Not provided'}</dd></div>
          <div><dt>PAN</dt><dd>{s.panMasked||'Not provided'}</dd></div>
          <div><dt>City / Hub</dt><dd>{s.warehouseCity||'Any hub'}</dd></div>
          <div><dt>Marketplaces</dt><dd>{s.marketplaces.length?s.marketplaces.join(', '):'None listed'}</dd></div>
          <div><dt>Submitted Docs</dt><dd>{s.documents.length?s.documents.map(d=><a key={d.key} className="text-link" href={safeNavigationHref(d.url,'#',{allowHttp:false,allowMailTel:false})} rel="noopener noreferrer" style={{marginRight:8}}>{d.name}</a>):'No attachments'}</dd></div>
        </dl>
        {s.registeredAddress&&<p className="muted">Address: {s.registeredAddress}</p>}
        {s.verificationNotes&&<p className="notice">Current Note: {s.verificationNotes}</p>}
        <div className="kyc-review-controls">
          <input placeholder="Review notes (required for Reject or Suspend)" value={notesByUser[s.userId]??''}
            onChange={e=>setNotesByUser(cur=>({...cur,[s.userId]:e.target.value}))}/>
          <div className="actions">
            <button type="button" className="button small" disabled={busy===s.userId} onClick={()=>void handleSellerAction(s.userId,'APPROVE')}>
              <CheckCircle2 size={14}/> Approve (Verified)
            </button>
            <button type="button" className="button small secondary" disabled={busy===s.userId} onClick={()=>void handleSellerAction(s.userId,'REJECT')}>
              <XCircle size={14}/> Request Changes
            </button>
            <button type="button" className="button small secondary" disabled={busy===s.userId} onClick={()=>void handleSellerAction(s.userId,'SUSPEND')}>
              Suspend
            </button>
            <InfoTip tipKey="admin.verif.kycCheck"/>
          </div>
        </div>
      </article>)}
    </div>}

    {tab==='asn'&&<div className="portal-grid">
      {initial.warehouses.map(wh=><div key={wh.key} className="portal-grid" style={{gap:8}}>
        <div className="dash-title" style={{marginBottom:0}}><h2>{wh.title}</h2></div>
        <AsnReceivingOps warehouse={wh.key} initialAsns={asnsByWarehouse.get(wh.key)??[]}/>
      </div>)}
    </div>}

    {tab==='gate'&&<GateVerificationPanel/>}

    {tab==='payments'&&<div className="portal-grid">
      <section className="panel">
        <h3>Pending / Resolution Bookings &amp; Orders ({pending.length})</h3>
        {!pending.length?<p className="muted">No pending or resolution records awaiting manual verification.</p>:
        <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Type</th><th>Customer</th><th>Facility / Scope</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{pending.map(r=><tr key={r.key}>
            <td><strong>{r.key}</strong></td>
            <td>{r.kind}</td>
            <td>{r.customer}</td>
            <td>{r.facility}</td>
            <td className="tabular-cell">{money(r.amount)}</td>
            <td><span className="status">{r.status.replaceAll('_',' ')}</span></td>
            <td>{canFinance?<button type="button" className="button small secondary" onClick={()=>{
              setReconcileTarget(r);
              setReconcileStatus(r.kind==='booking'?'confirmed':'paid');
            }}>Reconcile</button>:<span className="muted">Finance access required</span>}</td>
          </tr>)}</tbody>
        </table></div>}
      </section>

      {reconcileTarget&&<form className="panel form" onSubmit={submitReconcile}>
        <div className="ops-modal-head"><h3>Manual Payment Reconciliation · {reconcileTarget.key} <InfoTip tipKey="admin.verif.reconcile"/></h3>
          <button type="button" className="button small secondary" onClick={()=>setReconcileTarget(null)}>Cancel</button></div>
        <div className="calc-grid">
          <label>Target Status<select value={reconcileStatus} onChange={e=>setReconcileStatus(e.target.value as 'confirmed'|'paid'|'cancelled')}>
            <option value="confirmed">confirmed (Booking)</option>
            <option value="paid">paid (Order)</option>
            <option value="cancelled">cancelled</option>
          </select></label>
          <label>Razorpay Payment ID (optional)<input value={reconcilePaymentRef} onChange={e=>setReconcilePaymentRef(e.target.value)} placeholder="pay_..."/><FieldHint hintKey="razorpayPaymentId"/></label>
        </div>
        <label>Mandatory Audit Reason<input required minLength={3} value={reconcileNote} onChange={e=>setReconcileNote(e.target.value)} placeholder="e.g. Verified UTR / Razorpay dashboard capture"/><FieldHint hintKey="reconcileReason"/></label>
        <button type="submit" className="button small" disabled={busy===reconcileTarget.key}>Confirm &amp; Log Audit</button>
      </form>}

      <section className="panel">
        <h3>Recent Captured Razorpay Payments</h3>
        <div className="table-wrap"><table><thead><tr><th>Receipt</th><th>Booking / Order</th><th>Customer</th><th>Razorpay ID</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>{initial.payments.map(p=><tr key={p.key}>
            <td><strong>{p.receipt}</strong><br/><small className="muted">{p.paidAt.slice(0,10)}</small></td>
            <td>{p.reference}</td>
            <td>{p.customer}</td>
            <td><code>{p.razorpayPaymentId}</code></td>
            <td className="tabular-cell">{money(p.amount)}</td>
            <td><span className="status positive">{p.status}</span></td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </div>}
  </div>;
}
