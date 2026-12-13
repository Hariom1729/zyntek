import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';
import {allowed,roles} from '@/lib/auth';
import {areas,editable} from '@/lib/admin-config';
import {analytics} from '@/lib/admin';
import {db,get,list,type Row} from '@/lib/db';
import {amountINR,currentRate} from '@/lib/commerce';
import {getControlCenterData} from '@/lib/control-center';
import {isMediaAsset,mediaVisual} from '@/lib/media';
import {getOverview} from '@/lib/overview';
import {listDockAppointments} from '@/lib/logistics';
import {getAdminVerificationsData,listSegmentedUsers} from '@/lib/portals';
import {getCustomerDetail,getPopupSettings,listCustomersAndLeads} from '@/lib/crm';
import {decryptUserPhone} from '@/lib/pii';
import {iso} from '@/lib/space-shared';
import {OperationsOverview,OperationsShell} from './operations';
import {ControlCenter} from './control-center';
import {MediaAdmin,RecordGallery} from './media-admin';
import {AdminEditor,AdminTable,Archive,BookingOps,MilestoneForm,ProductCsv,RefundForm,TeamForm} from './dashboard-client';
import {BookingCalendar,DockTimelineBoard} from './booking-calendar';
import {AdminVerificationCenter} from './admin-verification';
import {AdminUsersView} from './admin-users';
import {AdminPlansAndRatesView,AdminSaasAnalyticsView} from './admin-saas';
import {AdminAuditLogsPanel} from './admin-audit-logs';
import {AdminSystemOps} from './admin-system-ops';
import {AccountSecurityCard} from './account-security';
import {DailyOpsInboxView} from './ops-inbox';
import {ReceivingDesk} from './receiving-desk';
import {GateVerificationPanel} from './warehouse-ops';
import {CustomerDetailView,CustomersAndLeadsDashboard} from './crm-admin';
import {AccountRecord,BookingRecord,Denied,type PortalIdentity,type PortalQuery} from './portal-shared-ui';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';

function Bars({title,items,currency=false}:{title:string;items:[string,number][];currency?:boolean}) {
  const maximum=Math.max(1,...items.map(item=>item[1]));
  return <article className="panel chart"><h3>{title}</h3>{items.length&&items.some(([,value])=>value>0)?items.map(([label,value])=><div className="bar-row" key={label}><div><span>{label}</span><strong>{currency?amountINR(value):value.toLocaleString('en-IN')}</strong></div><progress value={value} max={maximum} aria-label={label}/></div>):<p className="muted">No activity in this period.</p>}</article>;
}

async function Analytics({query}:{query:PortalQuery}) {
  const report=await analytics(query.start,query.end);
  const {counts}=report;
  const base=[['Visitors',counts.visitors],['Sessions',counts.sessions],['Returning visitors',counts.returning],['Page views',counts.pageViews],['Anonymous visitors',counts.anonymousVisitors],['Registered visitors',counts.registeredVisitors],['Leads',counts.leads],['Quote requests',counts.quotes],['Bookings',counts.bookings],['Verified payments',counts.payments],['Physical check-ins',counts.checkins],['Orders',counts.orders],['Repeat customers',counts.repeatCustomers],['Upcoming arrivals',counts.arrivals],['Product searches',counts.productSearches],['Abandoned bookings',counts.abandonedBookings],['Assistant conversations',counts.chats],['Support tickets',counts.tickets],['Gross received',amountINR(counts.revenue)],['Refunded',amountINR(counts.refunds)],['Average payment',amountINR(counts.averageOrder)]];
  const conversion=counts.bookings?Math.round(counts.confirmed/counts.bookings*100)+'%':'—';
  return <><form className="filter-bar"><label>From<input type="date" name="start" defaultValue={query.start}/></label><label>Through<input type="date" name="end" defaultValue={query.end}/></label><button className="button secondary">Apply dates</button><Link className="button secondary" href={'/api/admin/analytics?'+new URLSearchParams({format:'csv',start:query.start??'',end:query.end??''})}>Export CSV</Link></form>
    <AnimatedCardGrid variant="portal" disableParallax className="metric-cards">{[...base,['Booking conversion',conversion]].map(([label,value])=><AnimatedCard key={label} variant="portal" interactive disableParallax className="panel"><span>{label}</span><strong>{value}</strong></AnimatedCard>)}</AnimatedCardGrid>
    <p className="muted">Booking conversion uses confirmed paid bookings divided by booking records in the selected period. Website activity includes consenting browsers only.</p>
    <div className="chart-grid"><Bars title="Warehouse funnel" items={['Availability searches','Quotes','Checkout holds','Captured payments','Physical check-ins'].map((label,index)=>[label,report.funnel[index]])}/>
      <Bars title="Page views by day" items={report.visitorsByDay}/><Bars title="Leads by day" items={report.leadsByDay}/><Bars title="Bookings by day" items={report.bookingsByDay}/><Bars title="Gross payments by day" items={report.revenueByDay} currency/><Bars title="Customer activity by status" items={report.customerStatus}/><Bars title="Recorded work delivered" items={report.delivered}/><Bars title="Top pages" items={report.topPages}/><Bars title="Top services" items={report.topServices}/><Bars title="Top products" items={report.topProducts}/><Bars title="Traffic sources" items={report.acquisition}/><Bars title="Devices" items={report.devices}/>
      <Bars title="Goods currently onsite" items={report.capacity.map(row=>[row.title+' · capacity '+row.capacity,row.onsite])}/></div>
    <section className="panel"><h3>Source records</h3>{report.records.length?<ul>{report.records.slice(0,40).map(row=><li key={row.kind+row.key}><Link className="text-link" href={row.kind==='milestone'?'/admin/customers?record='+encodeURIComponent(row.ownerId??''):'/admin/'+({booking:'bookings',order:'orders',payment:'payments',lead:'leads'}[row.kind]??'overview')+'?record='+encodeURIComponent(row.key)}>{row.key} · {row.status}</Link></li>)}</ul>:<p>No records in this period.</p>}</section></>;
}

function AdminRows({rows,area,kind,archivable,query}:{rows:Row[];area:string;kind?:string;archivable?:boolean;query:PortalQuery}) {
  return <AdminTable rows={rows} area={area} kind={kind??area} archivable={!!archivable} initialQuery={query.q} initialStatus={query.status}/>;
}

export async function Dashboard({current,area,query,brand}:{current:PortalIdentity;area:string;query:PortalQuery;brand:string}) {
  const accessible=(await Promise.all(areas.map(async item=>!item[2]||await allowed(current.role,item[2])?item:null))).filter(item=>item!==null);
  const selected=accessible.find(([id])=>id===area);
  if(!selected)return <Denied admin/>;
  const [,title,kind]=selected;
  let content:React.ReactNode;
  if(area==='overview')content=<OperationsOverview data={await getOverview(current.role,query)} exportLink={accessible.some(([id])=>id==='analytics')}/>;
  else if(area==='inbox')content=<DailyOpsInboxView/>;
  else if(area==='receiving')content=<ReceivingDesk initialRef={query.ref}/>;
  else if(area==='plans')content=<AdminPlansAndRatesView/>;
  else if(area==='saas-analytics')content=<AdminSaasAnalyticsView/>;
  else if(area==='audit-logs'&&!query.record)content=<AdminAuditLogsPanel/>;
  else if(area==='system')content=<div style={{display:'grid',gap:20}}><AdminSystemOps/><AccountSecurityCard email={current.email}/></div>;
  else if(area==='verifications')content=<AdminVerificationCenter initial={await getAdminVerificationsData()} canFinance={await allowed(current.role,'payment')}/>;
  else if(area==='users')content=<AdminUsersView initialUsers={await listSegmentedUsers()} canEditRoles={await allowed(current.role,'team')}/>;
  else if(area==='control-center')content=<ControlCenter initial={await getControlCenterData(current.role)} initialTab={query.tab}/>;
  else if(area==='analytics')content=<Analytics query={query}/>;
  else if(area==='media')content=<MediaAdmin role={current.role} initialKey={query.asset}/>;
  else if(kind==='team')content=<TeamForm roles={[...Object.keys(roles),'seller','customer']}/>;
  else if(kind==='customer') {
    const output=await db.user.findMany({select:{id:true,name:true,email:true,phone:true,role:true,createdAt:true},orderBy:{createdAt:'desc'}});
    const crmRecord=query.record?await db.crmCustomer.findUnique({where:{id:query.record},select:{id:true}}):null;
    const selectedUser=output.find(account=>account.id===(query.user||query.record));
    if(crmRecord) {
      const [detail,crmData]=await Promise.all([getCustomerDetail(crmRecord.id),listCustomersAndLeads()]);
      content=<CustomerDetailView detail={detail} staff={crmData.staff} canDelete={['super-admin','operations-manager'].includes(current.role)}/>;
    } else if(selectedUser) {
      const scopes=(await Promise.all(['lead','booking','order','payment','ticket'].map(async scope=>await allowed(current.role,scope)?scope:null))).filter((scope):scope is string=>scope!==null);
      const timeline=(await Promise.all([...scopes,'milestone'].map(scope=>list(scope,db,selectedUser.id)))).flat().toSorted((a,b)=>b.createdAt.localeCompare(a.createdAt));
      content=<><Link className="text-link" href="/admin/customers?tab=users">All customers &amp; accounts</Link><h2>{selectedUser.name}</h2><p>{selectedUser.email}</p><MilestoneForm customer={selectedUser.id} services={await list('service')}/><div className="record-list">{timeline.map(row=><AccountRecord key={row.key} row={row}/>)}</div></>;
    } else {
      const [crmData,popupSettings]=await Promise.all([listCustomersAndLeads(),getPopupSettings()]);
      content=<CustomersAndLeadsDashboard data={crmData} settings={await allowed(current.role,'settings')?popupSettings:null} users={output.map(u=>({...u,email:u.email??decryptUserPhone(u)??'',createdAt:u.createdAt.toISOString()}))} initialTab={query.tab}/>;
    }
  } else {
    const source=area==='transcripts'?'conversation':area==='refunds'?'refund':kind;
    const facilities=['warehouse','slot'].includes(kind)?await list('warehouse'):[];
    const rows:Row[]=kind==='role'?Object.entries(roles).filter(([key])=>key!=='super-admin').map(([key,permissions])=>({key,permissions,kind:'role',ownerId:null,createdAt:'',updatedAt:'',status:'active'})):await list(source);
    const singleton=['settings','chatbot'].includes(kind)&&area!=='transcripts';
    const row=query.record?(await get(source,query.record)??rows.find(record=>record.key===query.record)):singleton?rows[0]:undefined;
    const managed=!!editable[kind]&&area!=='transcripts';
    const editor=managed&&(!!row||singleton||query.mode==='new'||query.mode==='copy'&&!!query.record);
    const create=managed&&!singleton&&!['lead','ticket','order','role'].includes(kind);
    const preview=row&&({service:'/services/',product:'/products/',blog:'/blog/'}[kind]);
    const calendarData=area==='calendar'&&!row&&query.mode!=='new'?await Promise.all([
      allowed(current.role,'booking').then(ok=>ok?list('booking'):[]),
      db.storageAllocation.findMany({where:{kind:{in:['maintenance','reserved']}}}),
      listDockAppointments(),
    ]):null;
    const adminMediaOptions=kind==='product'&&editor?(await list('media'))
      .filter(asset=>!asset.archived&&isMediaAsset(asset))
      .map(asset=>({
        key:asset.key,
        title:String(asset.title??'Image'),
        alt:String(asset.alt??asset.title??'Image'),
        src:mediaVisual(asset,true).src,
        folder:String(asset.folder??''),
      })):[];
    content=<>
      {query.saved&&<p className="form-success" role="status">Changes saved.</p>}
      <div className="actions admin-actions">{create&&<Link className="button" href={'/admin/'+area+'?mode=new'}>Create {kind}</Link>}
        {row&&!singleton&&<Link className="button secondary" href={'/admin/'+area}>Back to list</Link>}
        {preview&&row?.published&&<Link className="button secondary" href={preview+row.key}>View public page</Link>}
        {row&&kind==='product'&&<><Link className="button secondary" href={'/admin/products?record='+row.key+'&mode=preview'}>Preview</Link><Link className="button secondary" href={'/admin/products?record='+row.key+'&mode=copy'}>Duplicate</Link></>}
      </div>
      {kind==='warehouse'&&<div className="actions"><Link className="button secondary" href="/admin/warehouse-layout-editor">Warehouse layout editor</Link>{row&&<><Link className="button secondary" href={'/admin/warehouses/'+row.key}>Warehouse operations <ArrowUpRight size={16}/></Link><Link className="button secondary" href={'/admin/warehouses/'+row.key+'/pricing'}>Pricing engine <ArrowUpRight size={16}/></Link></>}</div>}
      {calendarData&&<><BookingCalendar warehouses={facilities.filter(f=>!f.archived).map(f=>({key:f.key,title:f.title}))}
        bookings={calendarData[0].map(b=>({key:b.key,facility:b.facility,facilityName:b.facilityName??b.facility,company:b.company??'Customer',start:b.start,end:b.end,appointmentDate:b.appointmentDate,time:b.time,status:b.status,positionCodes:b.positionCodes}))}
        slots={rows.filter(s=>!s.archived).map(s=>({key:s.key,facility:s.facility,date:s.date,time:s.time,capacity:s.capacity,published:s.published}))}
        blocks={Object.values(calendarData[1].reduce<Record<string,{key:string;warehouse:string;start:string;end:string;kind:string;positions:string[];note?:string}>>((acc,row)=>{
          const k=row.blockKey??row.id;
          if(!acc[k])acc[k]={key:k,warehouse:row.warehouse,start:iso(row.start),end:iso(row.end),kind:row.kind,positions:[row.position],note:row.note??undefined};
          else acc[k].positions.push(row.position);
          return acc;
        },{}))}/>
        <DockTimelineBoard warehouses={facilities.filter(f=>!f.archived).map(f=>({key:f.key,title:f.title}))} initialDocks={calendarData[2]}/>
        <GateVerificationPanel/></>}
      {area==='notifications'&&!row&&<div className="actions"><Link className="button secondary" href="/admin/system">Open System Health &amp; Outbox <ArrowUpRight size={16}/></Link></div>}
      {area==='products'&&!editor&&<ProductCsv products={rows}/>}
      {kind==='booking'&&row&&<div className="two-col"><BookingRecord row={row} staff/>{row.mapped?<Link className="button secondary" href={'/admin/warehouses/'+row.facility+'/bookings?record='+row.key}>Manage mapped booking <ArrowUpRight size={16}/></Link>:<BookingOps reference={row.key} slots={(await list('slot')).filter(s=>s.facility===row.facility)}/>}</div>}
      {kind==='payment'&&row&&area!=='refunds'&&<div className="two-col"><AccountRecord row={row}/><RefundForm payment={row}/></div>}
      {row&&['order','lead','ticket','notification','conversation','document'].includes(row.kind)&&<AccountRecord row={row}/>}
      {row&&['media','audit','refund'].includes(row.kind)&&<section className="panel form">
        <h3>{row.kind==='audit'?'Activity Change Record':row.kind==='refund'?'Refund Record':'Media Record'} · {row.key}</h3>
        <dl className="facts">
          {Object.entries(row).filter(([,v])=>v!=null&&typeof v!=='object').map(([k,v])=><div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}
        </dl>
        <details><summary>Technical record details</summary><pre className="raw-record">{JSON.stringify(row,null,2)}</pre></details>
      </section>}
      {kind==='role'&&<p className="muted">Enter one permission per line. Available scopes: warehouse, slot, booking, order, customer, analytics, lead, coupon, service, product, category, faq, testimonial, blog, legal, media, settings, seo, ticket, chatbot, payment, audit, notification.</p>}
      {query.mode==='preview'&&row&&kind==='product'&&<article className="panel prose">
        {row.gallery?.[0]&&<img src={row.gallery[0]} alt={row.title}/>}{row.category&&<small className="card-meta-inline">{row.category}</small>}
        <h2>{row.title}</h2><p>{row.description}</p><p>{row.priceType==='quote'?'Request a quote':amountINR(Number(currentRate(row))*100)}</p>
        <p>SKU {row.sku} · Stock {row.stock}</p><Link className="button secondary" href={'/admin/products?record='+row.key}>Edit product</Link></article>}
      {editor&&query.mode!=='preview'&&<AdminEditor key={query.mode??row?.key??area} kind={kind} row={query.mode==='copy'&&row?{...row,key:undefined,published:false,title:row.title+' copy'}:row??undefined} area={area} facilities={facilities} mediaOptions={adminMediaOptions}/>}
      {row&&editor&&query.mode!=='preview'&&query.mode!=='copy'&&['product','service','warehouse'].includes(kind)&&await allowed(current.role,'media')&&<RecordGallery row={row}/>}
      {row&&create&&query.mode!=='copy'&&<Archive kind={kind} reference={row.key} area={area}/>}
      {!singleton&&!row&&query.mode!=='new'&&<AdminRows rows={rows} area={area} kind={kind} archivable={create} query={query}/>}
    </>;
  }
  const noticeCount=accessible.some(([id])=>id==='notifications')?(await list('notification')).filter(row=>row.status==='pending'&&!row.emailSentAt&&!row.whatsappSentAt).length:0;
  return <OperationsShell entries={accessible} area={area} title={title} brand={brand} account={current.name} noticeCount={noticeCount}>{content}</OperationsShell>;
}
