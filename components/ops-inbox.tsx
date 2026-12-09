'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight,CheckCircle2,Clock3,Filter,PackageCheck,UserCheck} from 'lucide-react';
import {OPS_TASK_CATEGORIES,OPS_TASK_STATUSES} from '@/lib/saas-shared';
import {pushToast} from './toast-provider';
import {InfoTip} from './dashboard-clarity';

export function DailyOpsInboxView() {
  const [tasks,setTasks]=useState<any[]>([]);
  const [pickups,setPickups]=useState<any[]>([]);
  const [facility,setFacility]=useState('');
  const [status,setStatus]=useState('');
  const [category,setCategory]=useState('');
  const [busy,setBusy]=useState(false);

  async function load() {
    const params=new URLSearchParams();
    if(facility)params.set('facility',facility);
    if(status)params.set('status',status);
    if(category)params.set('category',category);
    const res=await fetch('/api/saas/inbox?'+params.toString(),{cache:'no-store'});
    if(res.ok) {
      const data=await res.json();
      setTasks(data.tasks??[]);
      setPickups(data.pickups??[]);
    }
  }
  useEffect(()=>{void load();},[facility,status,category]);

  async function act(taskId:string,action:'assign'|'acknowledge'|'resolve') {
    setBusy(true);
    try {
      const resolutionNote=action==='resolve'?window.prompt('Enter resolution note','Verified & completed')??'Verified':undefined;
      const res=await fetch(`/api/saas/inbox/tasks/${taskId}`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,resolutionNote}),
      });
      if(res.ok){pushToast({title:`Task ${action}d`,tone:'success'});await load();}
    } finally {setBusy(false);}
  }

  async function confirmHandover(pickupId:string) {
    setBusy(true);
    try {
      const res=await fetch(`/api/saas/pickups/${pickupId}/handover`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:'{}',
      });
      if(res.ok){pushToast({title:'Pickup handover confirmed',tone:'success'});await load();}
    } finally {setBusy(false);}
  }

  return <section className="grid gap-4">
    <div className="panel" style={{padding:18,display:'grid',gap:12}}>
      <div className="record-title">
        <div><span className="kicker">Warehouse Staff Triage</span><h2>What Needs Attention Today <InfoTip tipKey="admin.inbox.actions"/></h2></div>
      </div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}>
        <Filter size={15}/>
        <input value={facility} onChange={e=>setFacility(e.target.value)} placeholder="Filter facility key"/>
        <select value={category} onChange={e=>setCategory(e.target.value)}>
          <option value="">All categories</option>
          {OPS_TASK_CATEGORIES.map(c=><option key={c} value={c}>{c.replaceAll('_',' ')}</option>)}
        </select>
        <select value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {OPS_TASK_STATUSES.map(s=><option key={s} value={s}>{s}</option>)}
        </select>
      </div>
    </div>

    <div className="panel table-wrap">
      <table>
        <thead><tr><th>Facility &amp; Ref</th><th>Issue</th><th>Owner</th><th>Due</th><th>Status</th><th>Actions <InfoTip tipKey="admin.inbox.actions"/></th></tr></thead>
        <tbody>{tasks.length?tasks.map(t=><tr key={t.id}>
          <td><strong>{t.facility}</strong><br/><small className="muted tabular">{t.bookingKey||t.invoiceId||'General'}</small></td>
          <td><strong>{t.title}</strong><br/><small className="muted">{t.issue}</small></td>
          <td>{t.ownerEmail||'Unassigned'}</td>
          <td className="tabular">{t.dueAt?.slice(0,10)}</td>
          <td><span className={'status '+(t.status==='RESOLVED'?'positive':'')}>{t.status}</span></td>
          <td style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            <Link className="button secondary small" href={t.nextActionHref}>{t.nextActionLabel} <ArrowUpRight size={12}/></Link>
            {t.status!=='RESOLVED'&&<>
              <button type="button" className="button secondary small" disabled={busy} onClick={()=>void act(t.id,'assign')}><UserCheck size={12}/> Assign me</button>
              <button type="button" className="button secondary small" disabled={busy} onClick={()=>void act(t.id,'acknowledge')}><Clock3 size={12}/> Ack</button>
              <button type="button" className="button small" disabled={busy} onClick={()=>void act(t.id,'resolve')}><CheckCircle2 size={12}/> Resolve</button>
            </>}
          </td>
        </tr>):<tr><td colSpan={6} className="muted">No tasks match your current filters.</td></tr>}</tbody>
      </table>
    </div>

    {pickups.filter(p=>p.status==='SCHEDULED').length>0&&<div className="panel table-wrap">
      <h3>Scheduled Pickup Handovers <InfoTip tipKey="seller.partialPickup"/></h3>
      <table>
        <thead><tr><th>Reference</th><th>Warehouse</th><th>Booking</th><th>Slot</th><th>Action</th></tr></thead>
        <tbody>{pickups.filter(p=>p.status==='SCHEDULED').map(p=><tr key={p.id}>
          <td className="tabular"><strong>{p.reference}</strong></td>
          <td>{p.warehouse}</td>
          <td className="tabular">{p.bookingKey}</td>
          <td className="tabular">{p.slotDate} {p.slotTime} IST</td>
          <td><button type="button" className="button small" disabled={busy} onClick={()=>void confirmHandover(p.id)}><PackageCheck size={13}/> Confirm Handover</button></td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
