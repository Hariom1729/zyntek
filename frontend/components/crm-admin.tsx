'use client';
import {useMemo,useState} from 'react';
import Link from 'next/link';
import {ArrowLeft,CheckCircle2,Download,Mail,MessageSquare,Phone,Plus,Settings,Trash2,UserCheck,Users} from 'lucide-react';
import {crmServices,leadStatuses,leadStatusLabel,popupFieldLabels,popupFieldList,requiredPopupFields,type LeadStatus,type PopupField,type PopupSettings} from '@shared/crm-constants';
import type {CrmDetailData,CrmOverviewData} from '@shared/contracts';
import {inr} from '@shared/space-utils';
import {sanitizeCsvCell} from '@shared/csv-safe';
import {safeNavigationHref} from '@shared/url-safety';
import {post,Status,useJob} from './interactive';
import {AnimatedCounter} from './cinematic';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {InfoTip} from './dashboard-clarity';

// CrmOverviewData & CrmDetailData imported from @shared/contracts above

const statusTone=(s:string)=>{
  if(s==='converted'||s==='qualified')return 'positive';
  if(s==='not_interested'||s==='closed')return 'muted';
  return '';
};
const isoIndiaDay=(iso:string)=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date(iso));
const fmtDate=(iso?:string|Date|null)=>iso?new Date(iso).toLocaleDateString('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'}):'—';
const fmtDateTime=(iso?:string|Date|null)=>iso?new Date(iso).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST':'—';

export function PopupSettingsPanel({initial}:{initial:PopupSettings}) {
  const [form,setForm]=useState<PopupSettings>(initial);
  const [pagesText,setPagesText]=useState(initial.displayPages.join('\n'));
  const job=useJob();

  function toggleField(listKey:'enabledFields'|'requiredFields',field:PopupField) {
    setForm(prev=>{
      const current=prev[listKey];
      const next=current.includes(field)?current.filter(f=>f!==field):[...current,field];
      return {...prev,[listKey]:next};
    });
  }

  async function save(e:React.FormEvent) {
    e.preventDefault();
    const displayPages=pagesText.split('\n').map(s=>s.trim()).filter(Boolean);
    await job.run(async()=>{
      await post('crm/settings',{...form,displayPages});
      return 'Popup & CRM settings saved.';
    });
  }

  return <form className="panel form" onSubmit={save}>
    <div className="space-date-heading">
      <div><h2>Customer popup &amp; CRM settings</h2><p>Control popup timing, form fields, target pages, notifications and follow-up reminders.</p></div>
      <button type="submit" className="button" disabled={job.busy}>{job.busy?'Saving…':'Save settings'}</button>
    </div>
    <Status job={job}/>
    <div className="split">
      <label className="inline-label"><input type="checkbox" checked={form.enabled} onChange={e=>setForm(f=>({...f,enabled:e.target.checked}))}/> Enable customer lead popup</label>
      <label>Popup delay (seconds)<input type="number" min="5" max="8" value={form.delaySeconds} onChange={e=>setForm(f=>({...f,delaySeconds:Number(e.target.value)}))}/></label>
    </div>
    <label>Popup title<input value={form.title} onChange={e=>setForm(f=>({...f,title:e.target.value}))} required maxLength={160}/></label>
    <label>Popup description<textarea rows={2} value={form.description} onChange={e=>setForm(f=>({...f,description:e.target.value}))} required maxLength={400}/></label>
    <label>Success message<textarea rows={2} value={form.successMessage} onChange={e=>setForm(f=>({...f,successMessage:e.target.value}))} required maxLength={400}/></label>

    <div className="split">
      <label>Admin notification email<input type="email" value={form.adminNotificationEmail} onChange={e=>setForm(f=>({...f,adminNotificationEmail:e.target.value}))} placeholder="Defaults to website email"/></label>
      <label>WhatsApp notification number<input value={form.whatsappNotificationNumber} onChange={e=>setForm(f=>({...f,whatsappNotificationNumber:e.target.value}))} placeholder="e.g. 919876543210"/></label>
      <div className="split">
        <label className="inline-label"><input type="checkbox" checked={form.followUpReminderEnabled} onChange={e=>setForm(f=>({...f,followUpReminderEnabled:e.target.checked}))}/> Auto follow-up</label>
        <label>Reminder days<input type="number" min="1" max="90" value={form.followUpReminderDays} onChange={e=>setForm(f=>({...f,followUpReminderDays:Number(e.target.value)}))}/></label>
      </div>
    </div>

    <label>Display pages (one path prefix per line; excluded automatically on checkout, map, login, register, admin)<textarea rows={5} value={pagesText} onChange={e=>setPagesText(e.target.value)}/></label>

    <fieldset><legend>Visible form fields</legend>
      <div className="crm-checkbox-grid">{popupFieldList.map(field=><label key={field} className="inline-label"><input type="checkbox" disabled={requiredPopupFields.includes(field)} checked={form.enabledFields.includes(field)} onChange={()=>toggleField('enabledFields',field)}/>{popupFieldLabels[field]}</label>)}</div>
    </fieldset>

    <fieldset><legend>Required form fields</legend>
      <div className="crm-checkbox-grid">{popupFieldList.map(field=><label key={field} className="inline-label"><input type="checkbox" disabled={requiredPopupFields.includes(field)} checked={form.requiredFields.includes(field)} onChange={()=>toggleField('requiredFields',field)}/>{popupFieldLabels[field]}</label>)}</div>
    </fieldset>
  </form>;
}

export function CustomersAndLeadsDashboard({data,settings,users,initialTab='leads'}:{data:CrmOverviewData;settings:PopupSettings|null;users:{id:string;name:string;email:string;role:string;createdAt:string}[];initialTab?:string}) {
  const [tab,setTab]=useState<'leads'|'users'|'settings'>(initialTab==='settings'&&settings?'settings':initialTab==='users'?'users':'leads');
  const [search,setSearch]=useState('');
  const [statusFilter,setStatusFilter]=useState('');
  const [serviceFilter,setServiceFilter]=useState('');
  const [cityFilter,setCityFilter]=useState('');
  const [fromDate,setFromDate]=useState('');
  const [toDate,setToDate]=useState('');
  const [showArchived,setShowArchived]=useState(false);
  const [sortBy,setSortBy]=useState<'newest'|'oldest'|'name'|'status'|'last_contact'>('newest');
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<string[]>([]);
  const [bulkStatus,setBulkStatus]=useState<LeadStatus>('contacted');
  const [bulkStaff,setBulkStaff]=useState('');
  const job=useJob();

  const cities=useMemo(()=>[...new Set(data.rows.map(r=>r.city).filter(Boolean))].sort(),[data.rows]);

  const filtered=useMemo(()=>data.rows.filter(r=>{
    if(!showArchived&&r.archived)return false;
    const q=search.trim().toLowerCase();
    if(q&&![r.name,r.company,r.email,r.phone,r.city,r.gst,r.leadReference].join(' ').toLowerCase().includes(q))return false;
    if(statusFilter&&r.leadStatus!==statusFilter)return false;
    if(serviceFilter&&r.service!==serviceFilter)return false;
    if(cityFilter&&r.city!==cityFilter)return false;
    const day=isoIndiaDay(r.submissionDate);
    if(fromDate&&day<fromDate)return false;
    if(toDate&&day>toDate)return false;
    return true;
  }).toSorted((a,b)=>{
    if(sortBy==='oldest')return a.submissionDate.localeCompare(b.submissionDate);
    if(sortBy==='name')return a.name.localeCompare(b.name);
    if(sortBy==='status')return a.leadStatus.localeCompare(b.leadStatus);
    if(sortBy==='last_contact')return (b.lastContactDate||'').localeCompare(a.lastContactDate||'');
    return b.submissionDate.localeCompare(a.submissionDate);
  }),[data.rows,showArchived,search,statusFilter,serviceFilter,cityFilter,fromDate,toDate,sortBy]);

  const size=15,totalPages=Math.max(1,Math.ceil(filtered.length/size));
  const safePage=Math.min(page,totalPages);
  const visible=filtered.slice((safePage-1)*size,safePage*size);
  const allVisibleSelected=visible.length>0&&visible.every(r=>selected.includes(r.id));

  function exportCsv() {
    const headers=['id','name','company','email','phone','city','service','leadStatus','assignedTo','submissionDate','lastContactDate'];
    const target=selected.length?filtered.filter(r=>selected.includes(r.id)):filtered;
    const csv=[headers.join(','),...target.map(r=>headers.map(h=>sanitizeCsvCell((r as Record<string,unknown>)[h])).join(','))].join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'})),link=document.createElement('a');
    link.href=url;link.download='customers-and-leads.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),500);
  }

  async function runBulk(action:'status'|'assign'|'archive') {
    if(!selected.length)return;
    if(action==='archive'&&!window.confirm(`Archive ${selected.length} selected record(s)?`))return;
    await job.run(async()=>{
      await post('crm/bulk',{ids:selected,action,status:action==='status'?bulkStatus:undefined,assignedTo:action==='assign'?bulkStaff:undefined});
      location.reload();
    });
  }

  const m=data.metrics;
  return <div className="warehouse-admin-page">
    <div className="ops-tabs" role="tablist" aria-label="CRM sections">
      <button type="button" role="tab" aria-selected={tab==='leads'} onClick={()=>setTab('leads')}><Users size={14} style={{display:'inline',marginRight:5}}/>Customers and Leads</button>
      <button type="button" role="tab" aria-selected={tab==='users'} onClick={()=>setTab('users')}><UserCheck size={14} style={{display:'inline',marginRight:5}}/>Registered Accounts ({users.length})</button>
      {settings&&<button type="button" role="tab" aria-selected={tab==='settings'} onClick={()=>setTab('settings')}><Settings size={14} style={{display:'inline',marginRight:5}}/>Popup &amp; CRM Settings</button>}
    </div>

    {tab==='settings'&&settings?<PopupSettingsPanel initial={settings}/>:
    tab==='users'?<section className="panel admin-list">
      <h3>Registered website accounts</h3>
      <div className="table-wrap"><table><thead><tr><th>Account</th><th>Email</th><th>Role</th><th>Joined</th><th><span className="sr-only">Open</span></th></tr></thead><tbody>
        {users.map(u=><tr key={u.id}><td><strong>{u.name}</strong></td><td>{u.email}</td><td><span className="status">{u.role}</span></td><td>{fmtDate(u.createdAt)}</td><td><Link className="text-link" href={'/admin/customers?user='+encodeURIComponent(u.id)}>Timeline</Link></td></tr>)}
      </tbody></table></div>
    </section>:<>
      <AnimatedCardGrid variant="portal" disableParallax className="metric-cards crm-metric-cards">
        {([
          ['Total customers',m.totalCustomers,'All lead and converted customer profiles in CRM.'],
          ['New leads',m.newLeads,'Fresh inquiries awaiting first sales outreach.'],
          ['Contacted leads',m.contactedLeads,'Leads reached via phone, email, or WhatsApp.'],
          ['Qualified leads',m.qualifiedLeads,'Prospects with confirmed storage or marketplace scope.'],
          ['Converted customers',m.convertedCustomers,'Leads promoted to active paying customers.'],
          ['Follow-ups due',m.followUpsDue,'Profiles whose scheduled follow-up date is today or overdue.'],
        ] as const).map(([label,value,what])=><AnimatedCard key={label} variant="portal" interactive disableParallax className="panel ops-kpi-card"><span className="kpi-label-inline">{label} <InfoTip label={label} what={what} why="Filter by this stage below to prioritize sales outreach."/></span><strong><AnimatedCounter value={value}/></strong></AnimatedCard>)}
      </AnimatedCardGrid>

      {m.mostRequestedServices.length>0&&<section className="panel" style={{padding:'14px 18px'}}>
        <div style={{display:'flex',flexWrap:'wrap',gap:'8px 16px',alignItems:'center',justifyContent:'space-between'}}>
          <strong className="card-meta-inline">Most requested services</strong>
          <div style={{display:'flex',flexWrap:'wrap',gap:8}}>{m.mostRequestedServices.map(([svc,cnt])=><span key={svc} className="status">{svc}: {cnt}</span>)}</div>
        </div>
      </section>}

      <section className="panel admin-list crm-records" aria-label="Customer leads">
        <div className="filter-bar crm-lead-filters">
          <label>Search<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Name, company, email, phone, city"/></label>
          <label>Lead status<select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(1);}}><option value="">All statuses</option>{leadStatuses.map(s=><option key={s} value={s}>{leadStatusLabel[s]}</option>)}</select></label>
          <label>Service<select value={serviceFilter} onChange={e=>{setServiceFilter(e.target.value);setPage(1);}}><option value="">All services</option>{crmServices.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
          <label>City<select value={cityFilter} onChange={e=>{setCityFilter(e.target.value);setPage(1);}}><option value="">All cities</option>{cities.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
          <label>From<input type="date" value={fromDate} onChange={e=>{setFromDate(e.target.value);setPage(1);}}/></label>
          <label>Through<input type="date" value={toDate} onChange={e=>{setToDate(e.target.value);setPage(1);}}/></label>
          <label>Sort<select value={sortBy} onChange={e=>setSortBy(e.target.value as typeof sortBy)}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name A–Z</option><option value="status">Lead status</option><option value="last_contact">Last contact</option></select></label>
          <label className="inline-label"><input type="checkbox" checked={showArchived} onChange={e=>{setShowArchived(e.target.checked);setPage(1);}}/> Archived</label>
          <button type="button" className="button secondary small" onClick={exportCsv}><Download size={14}/> Export CSV</button>
        </div>

        {selected.length>0&&<div className="table-toolbar crm-bulk-toolbar">
          <strong>{selected.length} selected</strong>
          <div className="actions">
            <select aria-label="Bulk status" value={bulkStatus} onChange={e=>setBulkStatus(e.target.value as LeadStatus)} style={{width:'auto'}}>{leadStatuses.map(s=><option key={s} value={s}>{leadStatusLabel[s]}</option>)}</select>
            <button type="button" className="button secondary small" disabled={job.busy} onClick={()=>runBulk('status')}>Update status</button>
            <select aria-label="Bulk assign staff" value={bulkStaff} onChange={e=>setBulkStaff(e.target.value)} style={{width:'auto'}}><option value="">Assign staff…</option>{data.staff.map(st=><option key={st.id} value={st.email}>{st.name} ({st.email})</option>)}</select>
            <button type="button" className="button secondary small" disabled={job.busy||!bulkStaff} onClick={()=>runBulk('assign')}>Assign</button>
            <button type="button" className="button secondary small" disabled={job.busy} onClick={()=>runBulk('archive')}>Archive</button>
            <button type="button" className="text-link" onClick={()=>setSelected([])}>Clear</button>
          </div>
        </div>}
        <Status job={job}/>

        {job.busy&&<p className="ops-table-busy" role="status">Updating customer leads…</p>}
        {!filtered.length?<div className="empty crm-empty">
          <Users size={24} aria-hidden="true"/><p>No customer leads match your filters.</p>
        </div>:<>
          <div className="table-wrap" aria-busy={job.busy}><table><thead><tr>
            <th style={{width:32}}><input type="checkbox" aria-label="Select all visible" checked={allVisibleSelected} onChange={e=>setSelected(prev=>e.target.checked?[...new Set([...prev,...visible.map(r=>r.id)])]:prev.filter(id=>!visible.some(r=>r.id===id)))}/></th>
            <th>Customer name</th><th>Company</th><th>Email</th><th>Phone</th><th>City</th><th>Service required</th><th>Lead status</th><th>Assigned admin</th><th>Submitted</th><th>Last contact</th><th>Action</th>
          </tr></thead><tbody>
            {visible.map(row=><tr key={row.id}>
              <td><input type="checkbox" aria-label={'Select '+row.name} checked={selected.includes(row.id)} onChange={e=>setSelected(prev=>e.target.checked?[...prev,row.id]:prev.filter(x=>x!==row.id))}/></td>
              <td><strong>{row.name}</strong>{row.leadReference&&<small>{row.leadReference}</small>}</td>
              <td>{row.company||'—'}</td>
              <td>{row.email}</td>
              <td>{row.phone}</td>
              <td>{row.city||'—'}</td>
              <td>{row.service||'—'}</td>
              <td><span data-status={row.leadStatus} className={'status '+statusTone(row.leadStatus)}>{leadStatusLabel[row.leadStatus]??row.leadStatus}</span></td>
              <td>{row.assignedTo||'Unassigned'}</td>
              <td>{fmtDate(row.submissionDate)}</td>
              <td>{fmtDate(row.lastContactDate)}</td>
              <td><Link className="button secondary small" href={'/admin/customers?record='+encodeURIComponent(row.id)}>View</Link></td>
            </tr>)}
          </tbody></table></div>
          <div className="pagination">
            <span>{filtered.length} record(s) · page {safePage} of {totalPages}</span>
            {safePage>1&&<button type="button" className="text-link" onClick={()=>setPage(p=>p-1)}>Previous</button>}
            {safePage<totalPages&&<button type="button" className="text-link" onClick={()=>setPage(p=>p+1)}>Next</button>}
          </div>
        </>}
      </section>
    </>}
  </div>;
}

export function CustomerDetailView({detail,staff,canDelete}:{detail:CrmDetailData;staff:{id:string;name:string;email:string;role:string}[];canDelete:boolean}) {
  const {customer,bookings,orders,payments,conversations,documents}=detail;
  const [status,setStatus]=useState<LeadStatus>(customer.leadStatus as LeadStatus);
  const [assignedTo,setAssignedTo]=useState(customer.assignedTo??'');
  const [followUp,setFollowUp]=useState(customer.followUpAt?new Date(customer.followUpAt).toISOString().slice(0,10):'');
  const [noteText,setNoteText]=useState('');
  const [contactKind,setContactKind]=useState<'call'|'email'|'whatsapp'|'note'>('note');
  const job=useJob();

  const primaryAddress=customer.addresses[0];
  const latestInterest=customer.interests[0];
  const latestLead=customer.leads[0];
  const phoneNumber=(value:string)=>{
    const digits=value.replace(/\D/g,'');
    return digits.length===10?'91'+digits:digits;
  };
  const waDigits=phoneNumber(customer.whatsapp||customer.phone);

  async function mutate(payload:Record<string,unknown>) {
    await job.run(async()=>{
      await post('crm/customers/'+customer.id,payload);
      location.reload();
    });
  }

  return <div className="warehouse-admin-page">
    <div className="actions"><Link href="/admin/customers" className="text-link"><ArrowLeft size={16}/> Back to Customers and Leads</Link></div>

    <section className="panel">
      <div className="space-date-heading" style={{flexWrap:'wrap'}}>
        <div>
          <small className="card-meta-inline">{customer.customerType==='customer'?'Converted customer':'Lead profile'} · {latestLead?.reference??customer.id.slice(0,8)}</small>
          <h2>{customer.name}{customer.company?` — ${customer.company}`:''}</h2>
          <p>{customer.email} · {customer.phone}{customer.whatsapp?` · WhatsApp: ${customer.whatsapp}`:''}</p>
        </div>
        <div className="actions">
          <a className="button secondary small" href={'tel:+'+phoneNumber(customer.phone)} onClick={()=>void post('crm/customers/'+customer.id,{action:'contact',contactKind:'call',note:'Initiated phone call to '+customer.phone}).catch(()=>{})}><Phone size={14}/> Call</a>
          <a className="button secondary small" href={'mailto:'+customer.email} onClick={()=>void post('crm/customers/'+customer.id,{action:'contact',contactKind:'email',note:'Opened email to '+customer.email}).catch(()=>{})}><Mail size={14}/> Email</a>
          {waDigits&&<a className="button secondary small" target="_blank" rel="noreferrer" href={'https://wa.me/'+waDigits} onClick={()=>void post('crm/customers/'+customer.id,{action:'contact',contactKind:'whatsapp',note:'Opened WhatsApp chat'}).catch(()=>{})}><MessageSquare size={14}/> WhatsApp</a>}
          {customer.customerType!=='customer'&&<button type="button" className="button small" disabled={job.busy} onClick={()=>mutate({action:'convert'})}><CheckCircle2 size={14}/> Convert to customer</button>}
          <button type="button" className="button secondary small" disabled={job.busy} onClick={()=>mutate({action:customer.archived?'restore':'archive'})}>{customer.archived?'Restore':'Archive'}</button>
          {canDelete&&<button type="button" className="button secondary small" disabled={job.busy} onClick={()=>{if(window.confirm('Permanently delete this customer and all associated leads and notes?'))void job.run(async()=>{await post('crm/customers/'+customer.id,{action:'delete'});location.assign('/admin/customers');});}}><Trash2 size={14}/> Delete</button>}
        </div>
      </div>
      <Status job={job}/>
    </section>

    <div className="chart-grid">
      <section className="panel form">
        <h3>Lead management &amp; assignment</h3>
        <div className="split">
          <label>Lead status<select value={status} onChange={e=>setStatus(e.target.value as LeadStatus)}>{leadStatuses.map(s=><option key={s} value={s}>{leadStatusLabel[s]}</option>)}</select></label>
          <button type="button" className="button secondary small" style={{alignSelf:'end'}} disabled={job.busy} onClick={()=>mutate({action:'status',status})}>Save status</button>
          <label>Assigned team member<select value={assignedTo} onChange={e=>setAssignedTo(e.target.value)}><option value="">Unassigned</option>{staff.map(s=><option key={s.id} value={s.email}>{s.name} ({s.email})</option>)}</select></label>
          <button type="button" className="button secondary small" style={{alignSelf:'end'}} disabled={job.busy} onClick={()=>mutate({action:'assign',assignedTo})}>Assign</button>
          <label>Follow-up date<input type="date" value={followUp} onChange={e=>setFollowUp(e.target.value)}/></label>
          <button type="button" className="button secondary small" style={{alignSelf:'end'}} disabled={job.busy} onClick={()=>mutate({action:'follow_up',followUpAt:followUp||undefined})}>Set follow-up</button>
        </div>
        <dl className="facts">
          <div><dt>Submitted</dt><dd>{fmtDateTime(customer.createdAt)}</dd></div>
          <div><dt>Last contacted</dt><dd>{fmtDateTime(customer.lastContactAt)}</dd></div>
          <div><dt>Follow-up due</dt><dd>{fmtDate(customer.followUpAt)}</dd></div>
        </dl>
      </section>

      <section className="panel">
        <h3>Company, address &amp; GST details</h3>
        <dl className="facts">
          <div><dt>Company</dt><dd>{customer.company||'—'}</dd></div>
          <div><dt>GSTIN</dt><dd>{customer.gst||'—'}</dd></div>
          <div><dt>Address</dt><dd>{primaryAddress?.address||'—'}</dd></div>
          <div><dt>City / State / Pin</dt><dd>{primaryAddress?`${primaryAddress.city}, ${primaryAddress.state} ${primaryAddress.pincode}`:'—'}</dd></div>
          <div><dt>Service interest</dt><dd>{latestInterest?.service||latestLead?.service||'—'}</dd></div>
          <div><dt>Product category</dt><dd>{latestInterest?.productCategory||latestLead?.productCategory||'—'}</dd></div>
          <div><dt>SKUs / Monthly orders</dt><dd>{latestInterest?.skuCount??latestLead?.skuCount??'—'} SKUs · {latestInterest?.monthlyOrders??latestLead?.monthlyOrders??'—'} / mo</dd></div>
          <div><dt>Warehouse capacity</dt><dd>{latestInterest?.warehouseCapacity||latestLead?.warehouseCapacity||'—'}</dd></div>
          <div><dt>Preferred warehouse</dt><dd>{latestLead?.warehouseLocation||'—'}</dd></div>
          <div><dt>Preferred language</dt><dd>{latestLead?.language||'—'}</dd></div>
          <div><dt>Source / Page</dt><dd>{latestLead?.trafficSource||'Direct'} · {latestLead?.pageUrl||'/'}</dd></div>
          {(latestLead?.utmSource||latestLead?.utmCampaign||latestLead?.utmMedium||latestLead?.utmTerm||latestLead?.utmContent)&&<div><dt>UTM</dt><dd>{[latestLead.utmSource,latestLead.utmMedium,latestLead.utmCampaign,latestLead.utmTerm,latestLead.utmContent].filter(Boolean).join(' / ')}</dd></div>}
        </dl>
        {latestLead?.message&&<p className="notice" style={{marginTop:10}}>{latestLead.message}</p>}
      </section>
    </div>

    <div className="chart-grid">
      <section className="panel form">
        <h3>Admin notes &amp; contact log <InfoTip tipKey="admin.crm.notes"/></h3>
        <div className="split">
          <label>Entry type<select value={contactKind} onChange={e=>setContactKind(e.target.value as typeof contactKind)}><option value="note">Internal note</option><option value="call">Phone call logged</option><option value="email">Email sent</option><option value="whatsapp">WhatsApp message</option></select></label>
          <label>Note / summary<input value={noteText} onChange={e=>setNoteText(e.target.value)} placeholder="Summary of call, quote sent, or next steps"/></label>
        </div>
        <button type="button" className="button small" disabled={job.busy||!noteText.trim()} onClick={()=>mutate({action:contactKind==='note'?'note':'contact',contactKind,note:noteText})}><Plus size={14}/> Save log entry</button>
        {customer.notes.length?<ul className="history">{customer.notes.map(n=><li key={n.id}><strong>{n.kind.toUpperCase()}</strong> · {n.authorEmail} · <small>{fmtDateTime(n.createdAt)}</small><p>{n.text}</p></li>)}</ul>:<p className="muted">No notes or contacts logged yet.</p>}
      </section>

      <section className="panel">
        <h3>Customer activity timeline <InfoTip label="Customer Activity Timeline" what="Chronological log of inquiries, bookings, contact events, and conversions." why="Gives any staff member full context before calling or emailing the client."/></h3>
        {customer.activities.length?<ol className="ops-activity crm-activity">{customer.activities.map(act=><li key={act.id}><span className="activity-dot"/><div><strong>{act.event.replaceAll('_',' ')}</strong><small>{act.pageUrl||act.actorEmail||''}</small></div><time>{fmtDateTime(act.createdAt)}</time></li>)}</ol>:<p className="muted">No activity tracked yet.</p>}
      </section>
    </div>

    <div className="chart-grid">
      <section className="panel">
        <h3>Bookings, orders &amp; payments</h3>
        <p className="muted">Linked records when customer registered or checked out with this email:</p>
        <dl className="facts">
          <div><dt>Warehouse bookings</dt><dd>{bookings.length}</dd></div>
          <div><dt>Product orders</dt><dd>{orders.length}</dd></div>
          <div><dt>Payments</dt><dd>{payments.length}</dd></div>
          <div><dt>Uploaded documents</dt><dd>{documents.length}</dd></div>
        </dl>
        {bookings.slice(0,5).map(b=><p key={b.key}><Link className="text-link" href={b.mapped?`/admin/warehouses/${b.facility}/bookings?record=${b.key}`:`/admin/bookings?record=${b.key}`}>{b.key} · {b.facilityName} · {b.status}</Link></p>)}
        {payments.slice(0,5).map(p=><p key={p.key}><Link className="text-link" href={`/admin/payments?record=${p.key}`}>{p.receipt} · {inr(p.amount)} · {p.status}</Link></p>)}
        {orders.slice(0,5).map(o=><p key={o.key}><Link className="text-link" href={`/admin/orders?record=${o.key}`}>{o.key} · {inr(o.total)} · {o.status}</Link></p>)}
        {documents.slice(0,5).map(d=><p key={d.key}><a className="text-link" href={safeNavigationHref(d.url,'#',{allowHttp:false,allowMailTel:false})} rel="noopener noreferrer">{d.title}</a></p>)}
      </section>

      <section className="panel">
        <h3>Consent &amp; chat history</h3>
        {customer.consents.slice(0,3).map(c=><p key={c.id} className="muted">Privacy: {c.privacyAccepted?'Accepted':'No'} · Contact consent: {c.marketingConsent?'Yes':'No'} · {fmtDateTime(c.createdAt)}</p>)}
        {conversations.length?conversations.slice(0,3).map(conv=><details key={conv.key} style={{marginTop:8}}><summary>Chat {conv.key}</summary>{(conv.messages??[]).map((m:{message:string;answer:string},i:number)=><div key={i}><p><strong>Visitor:</strong> {m.message}</p><p><strong>Assistant:</strong> {m.answer}</p></div>)}</details>):<p className="muted">No chat transcripts linked.</p>}
      </section>
    </div>
  </div>;
}
