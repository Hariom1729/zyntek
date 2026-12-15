'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {CheckCircle2,ClipboardCheck,Edit3,QrCode,Search,ShieldCheck} from 'lucide-react';
import {pushToast} from './toast-provider';
import {FieldHint,InfoTip} from './dashboard-clarity';

export function ReceivingDesk({initialRef=''}:{initialRef?:string}) {
  const [refInput,setRefInput]=useState(initialRef);
  const [loaded,setLoaded]=useState<any|null>(null);
  const [receivedQty,setReceivedQty]=useState(0);
  const [damagedQty,setDamagedQty]=useState(0);
  const [storageLocation,setStorageLocation]=useState('');
  const [discrepancyNote,setDiscrepancyNote]=useState('');
  const [idempotencyKey,setIdempotencyKey]=useState('');
  const [busy,setBusy]=useState(false);
  const [err,setErr]=useState('');
  const [resultMsg,setResultMsg]=useState('');

  // Correction state
  const [correctingId,setCorrectingId]=useState('');
  const [corrQty,setCorrQty]=useState(0);
  const [corrDmg,setCorrDmg]=useState(0);
  const [corrReason,setCorrReason]=useState('');

  async function lookup(queryRef:string) {
    if(!queryRef.trim())return;
    setErr('');setResultMsg('');setBusy(true);
    try {
      const res=await fetch(`/api/saas/receiving/lookup?ref=${encodeURIComponent(queryRef.trim())}`,{cache:'no-store'});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'Could not find booking.');
      setLoaded(data);
      setReceivedQty(Math.max(1,data.booking.remainingExpected||0));
      setDamagedQty(0);
      setStorageLocation(data.booking.positionCodes?.[0]??'GENERAL');
      setDiscrepancyNote('');
      setIdempotencyKey(`rcpt_${data.booking.key}_${Date.now()}_${Math.random().toString(36).slice(2,8)}`);
    } catch(ex) {
      setLoaded(null);
      setErr((ex as Error).message);
    } finally {setBusy(false);}
  }

  useEffect(()=>{if(initialRef)void lookup(initialRef);},[initialRef]);

  async function confirmReceipt(e:FormEvent) {
    e.preventDefault();
    if(!loaded||busy)return;
    setBusy(true);setErr('');setResultMsg('');
    try {
      const res=await fetch('/api/saas/receiving/confirm',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          refOrQr:loaded.qrToken||loaded.booking.key,
          idempotencyKey,
          receivedQty:Number(receivedQty),
          damagedQty:Number(damagedQty),
          storageLocation:storageLocation.trim(),
          discrepancyNote:discrepancyNote.trim()||undefined,
        }),
      });
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'Receipt confirmation failed.');
      const msg=data.idempotentReplay
        ?`Already recorded (${data.receipt.receiptNumber}). Duplicate submission ignored safely.`
        :`Receipt ${data.receipt.receiptNumber} confirmed (${data.receipt.receivedQty} received).`;
      setResultMsg(msg);
      pushToast({title:'Goods receipt confirmed',description:msg,tone:'success'});
      await lookup(loaded.booking.key);
    } catch(ex) {
      setErr((ex as Error).message);
    } finally {setBusy(false);}
  }

  async function submitCorrection(e:FormEvent) {
    e.preventDefault();
    if(!correctingId||!corrReason.trim()||busy)return;
    setBusy(true);setErr('');
    try {
      const res=await fetch(`/api/saas/receiving/receipts/${correctingId}/correct`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({receivedQty:Number(corrQty),damagedQty:Number(corrDmg),reason:corrReason.trim()}),
      });
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'Correction failed.');
      setCorrectingId('');setCorrReason('');
      pushToast({title:'Receipt corrected',description:'Correction audit trail saved.',tone:'success'});
      if(loaded)await lookup(loaded.booking.key);
    } catch(ex) {setErr((ex as Error).message);} finally {setBusy(false);}
  }

  return <section className="grid gap-4">
    <div className="panel" style={{padding:18,display:'grid',gap:12}}>
      <div>
        <small className="card-meta-inline">Step 1 · Find Booking (QR Token or Reference)</small>
        <h2>Warehouse Door Check-In <InfoTip tipKey="seller.goodsReceipts"/></h2>
      </div>
      <form style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'start'}} onSubmit={e=>{e.preventDefault();void lookup(refInput);}}>
        <label style={{flex:1,minWidth:220}}>QR Pass Token or Booking Reference
          <input value={refInput} onChange={e=>setRefInput(e.target.value)} placeholder="Scan QR (ZQR-...) or enter ZB-..." required/>
          <FieldHint hintKey="qrLookup"/>
        </label>
        <button className="button" type="submit" disabled={busy} style={{marginTop:22}}><Search size={16}/> Find Booking</button>
      </form>
      {err&&<p className="notice">{err}</p>}
      {resultMsg&&<p className="notice"><CheckCircle2 size={15}/> {resultMsg}</p>}
    </div>

    {loaded&&<>
      <div className="panel" style={{padding:18,display:'grid',gap:12}}>
        <div className="record-title">
          <div>
            <small className="card-meta-inline">{loaded.booking.facilityName} · QR: <code>{loaded.qrToken}</code></small>
            <h3>{loaded.booking.key} · {loaded.booking.company}</h3>
            <p className="muted">{loaded.booking.description} · Positions: {loaded.booking.positionCodes.join(', ')}</p>
          </div>
          <span className="status positive">{loaded.booking.status}</span>
        </div>
        <div className="metric-cards">
          <article className="panel"><span>Expected</span><strong className="tabular">{loaded.booking.expectedQty}</strong></article>
          <article className="panel"><span>Received So Far</span><strong className="tabular">{loaded.booking.totalReceived}</strong></article>
          <article className="panel"><span>Remaining</span><strong className="tabular">{loaded.booking.remainingExpected}</strong></article>
          <article className="panel"><span>Damaged</span><strong className="tabular">{loaded.booking.totalDamaged}</strong></article>
        </div>
      </div>

      <form className="panel" style={{padding:18,display:'grid',gap:12}} onSubmit={confirmReceipt}>
        <div>
          <small className="card-meta-inline">Step 2 &amp; 3 · Enter Quantity &amp; Confirm Digital Receipt</small>
          <h3><ClipboardCheck size={17}/> Record Delivery</h3>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}>
          <label>Quantity received now<input type="number" min={1} max={1000000} value={receivedQty} onChange={e=>setReceivedQty(Number(e.target.value))} required/><FieldHint what="Counted units arriving on this truck." why="Supports split deliveries—remaining units can be received tomorrow."/></label>
          <label>Damaged units<input type="number" min={0} max={1000000} value={damagedQty} onChange={e=>setDamagedQty(Number(e.target.value))}/><FieldHint what="Units arriving crushed, wet, or unsellable." why="Excluded from sellable stock and flagged in Daily Ops Inbox."/></label>
          <label>Storage location / bay<input value={storageLocation} onChange={e=>setStorageLocation(e.target.value)} required/><FieldHint hintKey="storageLocation"/></label>
        </div>
        <label>Discrepancy or condition notes (optional)<input value={discrepancyNote} onChange={e=>setDiscrepancyNote(e.target.value)} placeholder="e.g. 8 of 10 cartons arrived; 2 expected tomorrow"/><FieldHint hintKey="discrepancyNote"/></label>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
          <span className="muted" style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:'.8rem'}}><ShieldCheck size={14}/> Protected against accidental double-taps <InfoTip tipKey="admin.receiving.idempotency"/></span>
          <button type="submit" className="button" disabled={busy}><ShieldCheck size={16}/> Confirm Receipt</button>
        </div>
      </form>

      {loaded.receipts?.length>0&&<div className="panel table-wrap">
        <h3>Receipts History ({loaded.receipts.length})</h3>
        <table>
          <thead><tr><th>Receipt #</th><th>Received</th><th>Damaged</th><th>Location</th><th>Recorded By</th><th>Action</th></tr></thead>
          <tbody>{loaded.receipts.map((r:any)=><tr key={r.id}>
            <td className="tabular"><strong>{r.receiptNumber}</strong><br/><small className="muted">{r.createdAt?.slice(0,16).replace('T',' ')}</small></td>
            <td className="tabular">{r.receivedQty}</td>
            <td className="tabular">{r.damagedQty}</td>
            <td>{r.storageLocation}</td>
            <td>{r.staffEmail}</td>
            <td><button type="button" className="button secondary small" onClick={()=>{setCorrectingId(r.id);setCorrQty(r.receivedQty);setCorrDmg(r.damagedQty);}}><Edit3 size={12}/> Correct</button></td>
          </tr>)}</tbody>
        </table>
      </div>}

      {correctingId&&<form className="panel" style={{padding:16,display:'grid',gap:10}} onSubmit={submitCorrection}>
        <h4>Correct Receipt (Audited)</h4>
        <div style={{display:'grid',gridTemplateColumns:'140px 140px 1fr auto',gap:8,alignItems:'end'}}>
          <label>Received<input type="number" min={0} value={corrQty} onChange={e=>setCorrQty(Number(e.target.value))} required/></label>
          <label>Damaged<input type="number" min={0} value={corrDmg} onChange={e=>setCorrDmg(Number(e.target.value))} required/></label>
          <label>Reason<input value={corrReason} onChange={e=>setCorrReason(e.target.value)} placeholder="Recount correction reason" required/></label>
          <button className="button small" type="submit" disabled={busy}>Save Correction</button>
        </div>
      </form>}

      {loaded.corrections?.length>0&&<div className="panel table-wrap">
        <h4>Correction Audit History</h4>
        <table>
          <thead><tr><th>Staff</th><th>Reason</th><th>Timestamp</th></tr></thead>
          <tbody>{loaded.corrections.map((c:any)=><tr key={c.id}>
            <td>{c.staffEmail}</td><td>{c.reason}</td><td className="tabular">{c.createdAt?.slice(0,16).replace('T',' ')}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </>}
  </section>;
}
