import {OperationsOverview,OperationsShell} from './operations';
import {ControlCenter} from './control-center';
import {getControlCenterData} from '@/lib/control-center';
import {getOverview} from '@/lib/overview';
import {MediaAdmin,RecordGallery} from './media-admin';
import {EmptyState,ImageFrame,ScrollReveal} from './cinematic';
import {publicMedia,resolvedVisual} from '@/lib/media';
import {visuals} from '@/lib/visuals';
import Link from 'next/link';
import {CalendarDays,ChartNoAxesColumn,LayoutGrid,Package,Users,WalletCards,Settings,LogIn,ArrowUpRight,Store} from 'lucide-react';
import {notFound} from 'next/navigation';
import {allowed,roles} from '@/lib/auth';
import {areas,editable} from '@/lib/admin-config';
import {analytics} from '@/lib/admin';
import {db,get,list,type Row} from '@/lib/db';
import {amountINR,currentRate} from '@/lib/commerce';
import {AdminEditor,AdminTable,Archive,BookingOps,MilestoneForm,ProductCsv,RefundForm,TeamForm} from './dashboard-client';
import {BookingCalendar,DockTimelineBoard} from './booking-calendar';
import {AccountInventoryPortal} from './account-inventory';
import {CustomerPortal} from './customer-portal';
import {SellerPortal} from './seller-portal';
import {AdminVerificationCenter} from './admin-verification';
import {AdminUsersView} from './admin-users';
import {AdminPlansAndRatesView,AdminSaasAnalyticsView} from './admin-saas';
import {DailyOpsInboxView} from './ops-inbox';
import {ReceivingDesk} from './receiving-desk';
import {GatePassCard} from './gate-pass';
import {GateVerificationPanel} from './warehouse-ops';
import {buildBookingGatePass} from '@/lib/gate-pass';
import {listAsns,listDispatchRequests,listDockAppointments} from '@/lib/logistics';
import {getLogisticsOverview} from '@/lib/marketplace-sync';
import {getAdminVerificationsData,getCustomerPortalData,getSellerHubData,listSegmentedUsers} from '@/lib/portals';
import {CustomerDetailView,CustomersAndLeadsDashboard} from './crm-admin';
import {getCustomerDetail,getPopupSettings,listCustomersAndLeads} from '@/lib/crm';
import {iso} from '@/lib/space-shared';
import {PrintReceipt,ProfileForm,RetryPayment,SignOut,Upload} from './interactive';
type Identity={id:string;name:string;email:string;role:string;activeWorkspaceId?:string|null};
type Query=Record<string,string|undefined>;
const names=[['','Overview'],['orders','My Orders & Payments'],['services','Service Requests'],['support','Support Tickets'],['profile','Profile & Addresses'],['bookings','Warehouse bookings'],['payments','Payments and receipts'],['inventory','Inventory & Inbound'],['documents','Documents'],['chat','Assistant history'],['milestones','Completed work'],['notifications','Notifications']];
const privateSections:Record<string,string[]>={bookings:['booking'],orders:['order'],payments:['payment'],services:['lead'],support:['lead','ticket'],documents:['document'],chat:['conversation'],milestones:['milestone'],notifications:['notification']};
function StatusLabel({value}:{value?:string}) {
  return value?<span data-status={value} className={'status '+(['active','paid','confirmed','captured','published','completed'].includes(value)?'positive':'')}>{value.replaceAll('_',' ')}</span>:null;
}
function DateText({value}:{value:string}) {
  return <time dateTime={value}>{new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value))} IST</time>;
}
const kindTitles:Record<string,string>={booking:'Booking',order:'Order',payment:'Payment',lead:'Enquiry',ticket:'Support request',notification:'Notification',document:'Document',conversation:'Assistant conversation',milestone:'Completed work'};
export function Denied({admin=false}:{admin?:boolean}) {
  return <main className="shell section" id="main"><h1>{admin?'Admin sign in required':'Sign in to view your account'}</h1><p>Continue with an authorised account to view this page.</p><Link className="button" href={'/login?next='+encodeURIComponent(admin?'/admin':'/account')}><LogIn size={17}/> Sign in</Link></main>;
}
export function BookingRecord({row,staff=false,confirmationPage=false}:{row:Row;staff?:boolean;confirmationPage?:boolean}) {
  const history=row.history??[];
  return <article className="panel record"><div className="record-title"><div><span className="kicker">{row.key}</span><h3>{row.facilityName??'Warehouse booking'}</h3></div><StatusLabel value={row.status}/></div>
    <div className="metric-row"><div><strong>{row.quantity}</strong><span>Reserved</span></div><div><strong>{row.received??0}</strong><span>Received</span></div><div><strong>{row.balance??0}</strong><span>In storage</span></div></div>
    <dl className="facts"><div><dt>Storage</dt><dd>{row.start} to {row.end}</dd></div>{row.positionCodes?.length>0&&<div><dt>Positions</dt><dd>{row.positionCodes.join(', ')}</dd></div>}<div><dt>Receiving appointment</dt><dd>{row.appointmentDate} · {row.time} IST</dd></div>
    <div><dt>Goods</dt><dd>{row.description}</dd></div>{row.receivingAddress&&<div><dt>Receiving address</dt><dd>{row.receivingAddress}</dd></div>}{row.arrival&&<div><dt>Arrival instructions</dt><dd>{row.arrival}</dd></div>}
    <div><dt>Quoted total</dt><dd>{amountINR(row.total)}</dd></div>{row.paidAt&&<div><dt>Paid</dt><dd>{amountINR(row.amount)} · {row.receipt}</dd></div>}{row.razorpayPaymentId&&<div><dt>Payment ID</dt><dd>{row.razorpayPaymentId}</dd></div>}
    {row.paidAt&&row.total>row.amount&&<div><dt>Balance due</dt><dd>{amountINR(row.total-row.amount)}</dd></div>}{staff&&<div><dt>Business details</dt><dd>{[row.company,row.gst,row.phone].filter(Boolean).join(' · ')}</dd></div>}</dl>
    {row.note&&<p className="notice">{row.note}</p>}
    {!!history.length&&<details><summary>Booking history</summary><ul className="history">{history.map((event:Row,index:number)=><li key={index}><strong>{event.type}{event.quantity?' · '+event.quantity:''}</strong> <DateText value={event.at}/>{event.note&&<p>{event.note}</p>}{event.location&&<p>Storage location: {event.location}</p>}</li>)}</ul></details>}
    {!staff&&!confirmationPage&&row.receipt&&row.receivingAddress&&<div className="actions"><Link className="text-link" href={row.mapped?'/warehouse-booking/confirmation/'+row.key:'/account/bookings?confirmation='+row.key}>Open booking confirmation <ArrowUpRight size={15}/></Link><a className="text-link" href={'/api/download/invoice/'+row.receipt}>Download GST invoice <ArrowUpRight size={15}/></a></div>}
    {!staff&&row.mapped&&row.status==='payment_started'&&row.spaceHold&&<Link className="button secondary small" href={'/warehouse-booking/checkout?hold='+row.spaceHold}>Continue payment</Link>}
    {!staff&&row.status==='pending'&&row.providerOrder&&Date.parse(row.expiresAt)>Date.now()&&<RetryPayment reference={row.key}/>}
  </article>;
}
function AccountRecord({row}:{row:Row}) {
  if(row.kind==='booking')return <BookingRecord row={row}/>;
  return <article className="panel record"><div className="record-title"><div><span className="kicker">{kindTitles[row.kind]??row.kind}</span><h3>{row.title??row.receipt??row.key}</h3></div><StatusLabel value={row.status}/></div>
    <p><DateText value={row.createdAt}/></p>{row.message&&<p>{row.message}</p>}{row.description&&<p>{row.description}</p>}{row.reply&&<p>Support reply: {row.reply}</p>}
    {row.kind==='milestone'&&<p>{row.quantity} {row.unit} · {row.performedOn}{row.notes?' · '+row.notes:''}</p>}{row.kind==='document'&&<a className="text-link" href={row.url}>Download document</a>}
    {row.kind==='order'&&<><ul>{row.items?.map((item:Row,index:number)=><li key={index}>{item.title} × {item.quantity} · {amountINR(item.unitPrice)} each</li>)}</ul>{row.receipt&&<p>Receipt {row.receipt}</p>}</>}
    {row.kind==='payment'&&<><p>Reference {row.reference} · {amountINR(row.amount)}</p>{row.refunded>0&&<p>Refunded {amountINR(row.refunded)}</p>}
      <Link className="text-link" href={'/account/payments?receipt='+encodeURIComponent(row.receipt)}>Open printable receipt</Link><details><summary>Receipt breakdown</summary>{row.invoice?.lines?.map((line:Row,index:number)=><p key={index}>{line.label} · {amountINR(line.amount)}</p>)}<p>GST / tax: {amountINR(row.invoice?.tax)} · Total: {amountINR(row.invoice?.total)}</p></details></>}
    {row.kind==='conversation'&&<details><summary>Conversation messages</summary>{row.messages?.map((event:Row,i:number)=><div key={i}><p><strong>You:</strong> {event.message}</p><p><strong>Assistant:</strong> {event.answer}</p></div>)}</details>}
    {row.status==='pending'&&row.kind==='order'&&row.providerOrder&&Date.parse(row.expiresAt)>Date.now()&&<RetryPayment reference={row.key}/>}</article>;
}
export async function SellerPortalPage({current,section,brand}:{current:Identity;section:string;brand:string}) {
  const valid=['','verification','warehouses','inventory','inbound','billing','team','settings'];
  if(!valid.includes(section))notFound();
  const data=await getSellerHubData(current.id,current.activeWorkspaceId);
  return <SellerPortal initial={data} section={section} brand={brand}/>;
}
export async function Account({current,section,receipt,confirmation,upgrade,brand='ZYNTEK'}:{current:Identity;section:string;receipt?:string;confirmation?:string;upgrade?:string;brand?:string}) {
  if(section&&!names.some(([key])=>key===section))notFound();
  if(section==='inventory') {
    const [portalData,overview,asns,dispatches,docks]=await Promise.all([
      getCustomerPortalData(current.id),
      getLogisticsOverview({ownerId:current.id}),
      listAsns({ownerId:current.id}),
      listDispatchRequests({ownerId:current.id}),
      listDockAppointments({ownerId:current.id}),
    ]);
    return <CustomerPortal initial={portalData} section="bookings" brand={brand}>
      <AccountInventoryPortal initial={{...overview,asns,dispatches,docks}}/>
    </CustomerPortal>;
  }
  const portalData=await getCustomerPortalData(current.id);
  if(section==='bookings'&&confirmation) {
    const booking=portalData.bookings.find(row=>row.key===confirmation&&row.receipt&&row.receivingAddress);
    if(!booking)notFound();
    return <CustomerPortal initial={portalData} section="bookings" brand={brand}><ScrollReveal className="receipt-sheet panel"><span className="kicker">Warehouse confirmation</span>
      <h1>{booking.status==='cancelled'?'Booking cancelled':'Your booking is confirmed'}</h1><BookingRecord row={booking} confirmationPage/>
      {booking.gatePass&&<div style={{marginTop:14}}><GatePassCard pass={booking.gatePass} compact/></div>}
      <div className="actions"><a className="button" href={'/api/download/booking/'+booking.key}>Download confirmation</a><PrintReceipt/><Link className="text-link" href="/account/bookings">All bookings</Link></div>
    </ScrollReveal></CustomerPortal>;
  }
  if(section==='payments'&&receipt) {
    const payment=portalData.payments.find(row=>row.receipt===receipt);
    if(!payment)notFound();
    const invoice=payment.invoice??{};
    return <CustomerPortal initial={portalData} section="orders" brand={brand}><article className="panel receipt-sheet">
      <span className="kicker">{invoice.merchant??'ZYNTEK'}</span><h1>Payment receipt</h1><p>{invoice.merchantAddress}</p>
      {invoice.merchantGST&&<p>Supplier GSTIN: {invoice.merchantGST}</p>}<p>{invoice.customer}{invoice.customerGST&&' · GSTIN '+invoice.customerGST}</p>
      <dl className="facts"><div><dt>Receipt</dt><dd>{payment.receipt}</dd></div><div><dt>Booking or order</dt><dd>{payment.reference}</dd></div>
      <div><dt>Paid on</dt><dd><DateText value={payment.paidAt}/></dd></div>{invoice.lines?.map((line:Row,index:number)=><div key={index}><dt>{line.label}</dt><dd>{amountINR(line.amount)}</dd></div>)}
      <div><dt>Discount</dt><dd>{amountINR(invoice.discount)}</dd></div>{invoice.shipping!=null&&<div><dt>Shipping</dt><dd>{amountINR(invoice.shipping)}</dd></div>}
      <div><dt>Tax</dt><dd>{amountINR(invoice.tax)}</dd></div><div><dt>Order total</dt><dd>{amountINR(invoice.total)}</dd></div>
      <div><dt>Amount paid</dt><dd><strong>{amountINR(payment.amount)}</strong></dd></div>{payment.refunded>0&&<div><dt>Refunded</dt><dd>{amountINR(payment.refunded)}</dd></div>}</dl>
      <div className="actions"><a className="button" href={'/api/download/payment/'+payment.receipt}>Download receipt</a><PrintReceipt/><Link className="text-link" href="/account/orders">All orders &amp; receipts</Link></div></article></CustomerPortal>;
  }
  if(['','orders','services','support','profile','bookings'].includes(section)) {
    return <CustomerPortal initial={portalData} section={section} brand={brand} upgradeOpen={upgrade==='seller'}/>;
  }
  const groups=privateSections[section]??['booking','order','payment','notification','milestone'];
  const rows=(await Promise.all(groups.map(kind=>list(kind,db,current.id)))).flat().toSorted((a,b)=>b.createdAt.localeCompare(a.createdAt));
  return <CustomerPortal initial={portalData} section="" brand={brand}>
    {section==='documents'&&<div className="panel"><Upload privateFile label="Upload a supporting document"/></div>}
    {!rows.length?<EmptyState title="There are no records here yet" description="Your records will appear here once created." image={visuals.hero} action={<Link className="text-link" href="/products">Explore products</Link>}/>:
      <div className="record-list">{rows.map(row=><AccountRecord key={row.kind+row.key} row={row}/>)}</div>}
  </CustomerPortal>;
}
function Bars({title,items,currency=false}:{title:string;items:[string,number][];currency?:boolean}) {
  const maximum=Math.max(1,...items.map(item=>item[1]));
  return <article className="panel chart"><h3>{title}</h3>{items.length&&items.some(([,value])=>value>0)?items.map(([label,value])=><div className="bar-row" key={label}><div><span>{label}</span><strong>{currency?amountINR(value):value.toLocaleString('en-IN')}</strong></div><progress value={value} max={maximum} aria-label={label}/></div>):<p className="muted">No activity in this period.</p>}</article>;
}
async function Analytics({query}:{query:Query}) {
  const report=await analytics(query.start,query.end);
  const {counts}=report;
  const base=[['Visitors',counts.visitors],['Sessions',counts.sessions],['Returning visitors',counts.returning],['Page views',counts.pageViews],['Anonymous visitors',counts.anonymousVisitors],['Registered visitors',counts.registeredVisitors],['Leads',counts.leads],['Quote requests',counts.quotes],['Bookings',counts.bookings],['Verified payments',counts.payments],['Physical check-ins',counts.checkins],['Orders',counts.orders],['Repeat customers',counts.repeatCustomers],['Upcoming arrivals',counts.arrivals],['Product searches',counts.productSearches],['Abandoned bookings',counts.abandonedBookings],['Assistant conversations',counts.chats],['Support tickets',counts.tickets],['Gross received',amountINR(counts.revenue)],['Refunded',amountINR(counts.refunds)],['Average payment',amountINR(counts.averageOrder)]];
  const conversion=counts.bookings?Math.round(counts.confirmed/counts.bookings*100)+'%':'—';
  return <><form className="filter-bar"><label>From<input type="date" name="start" defaultValue={query.start}/></label><label>Through<input type="date" name="end" defaultValue={query.end}/></label><button className="button secondary">Apply dates</button><Link className="button secondary" href={'/api/admin/analytics?'+new URLSearchParams({format:'csv',start:query.start??'',end:query.end??''})}>Export CSV</Link></form>
    <div className="metric-cards">{[...base,['Booking conversion',conversion]].map(([label,value])=><article key={label} className="panel"><span>{label}</span><strong>{value}</strong></article>)}</div>
    <p className="muted">Booking conversion uses confirmed paid bookings divided by booking records in the selected period. Website activity includes consenting browsers only.</p>
    <div className="chart-grid"><Bars title="Warehouse funnel" items={['Availability searches','Quotes','Checkout holds','Captured payments','Physical check-ins'].map((label,index)=>[label,report.funnel[index]])}/>
      <Bars title="Page views by day" items={report.visitorsByDay}/><Bars title="Leads by day" items={report.leadsByDay}/><Bars title="Bookings by day" items={report.bookingsByDay}/><Bars title="Gross payments by day" items={report.revenueByDay} currency/><Bars title="Customer activity by status" items={report.customerStatus}/><Bars title="Recorded work delivered" items={report.delivered}/><Bars title="Top pages" items={report.topPages}/><Bars title="Top services" items={report.topServices}/><Bars title="Top products" items={report.topProducts}/><Bars title="Traffic sources" items={report.acquisition}/><Bars title="Devices" items={report.devices}/>
      <Bars title="Goods currently onsite" items={report.capacity.map(row=>[row.title+' · capacity '+row.capacity,row.onsite])}/></div>
    <section className="panel"><h3>Source records</h3>{report.records.length?<ul>{report.records.slice(0,40).map(row=><li key={row.kind+row.key}><Link className="text-link" href={row.kind==='milestone'?'/admin/customers?record='+encodeURIComponent(row.ownerId??''):'/admin/'+({booking:'bookings',order:'orders',payment:'payments',lead:'leads'}[row.kind]??'overview')+'?record='+encodeURIComponent(row.key)}>{row.key} · {row.status}</Link></li>)}</ul>:<p>No records in this period.</p>}</section></>;
}
function AdminRows({rows,area,kind,archivable,query}:{rows:Row[];area:string;kind?:string;archivable?:boolean;query:Query}) {
  return <AdminTable rows={rows} area={area} kind={kind??area} archivable={!!archivable} initialQuery={query.q} initialStatus={query.status}/>;
}
export async function Dashboard({current,area,query,brand}:{current:Identity;area:string;query:Query;brand:string}) {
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
  else if(area==='verifications')content=<AdminVerificationCenter initial={await getAdminVerificationsData()} canFinance={await allowed(current.role,'payment')}/>;
  else if(area==='users')content=<AdminUsersView initialUsers={await listSegmentedUsers()} canEditRoles={await allowed(current.role,'team')}/>;
  else if(area==='control-center')content=<ControlCenter initial={await getControlCenterData(current.role)} initialTab={query.tab}/>;
  else if(area==='analytics')content=<Analytics query={query}/>;
  else if(area==='media')content=<MediaAdmin role={current.role} initialKey={query.asset}/>;
  else if(kind==='team')content=<TeamForm roles={[...Object.keys(roles),'seller','customer']}/>;
  else if(kind==='customer') {
    const output=await db.user.findMany({select:{id:true,name:true,email:true,role:true,createdAt:true},orderBy:{createdAt:'desc'}});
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
      content=<CustomersAndLeadsDashboard data={crmData} settings={await allowed(current.role,'settings')?popupSettings:null} users={output.map(u=>({...u,createdAt:u.createdAt.toISOString()}))} initialTab={query.tab}/>;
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
        {row.gallery?.[0]&&<img src={row.gallery[0]} alt={row.title}/>}<span className="kicker">{row.category||'Catalogue preview'}</span>
        <h2>{row.title}</h2><p>{row.description}</p><p>{row.priceType==='quote'?'Request a quote':amountINR(Number(currentRate(row))*100)}</p>
        <p>SKU {row.sku} · Stock {row.stock}</p><Link className="button secondary" href={'/admin/products?record='+row.key}>Edit product</Link></article>}
      {editor&&query.mode!=='preview'&&<AdminEditor key={query.mode??row?.key??area} kind={kind} row={query.mode==='copy'&&row?{...row,key:undefined,published:false,title:row.title+' copy'}:row??undefined} area={area} facilities={facilities}/>}
      {row&&editor&&query.mode!=='preview'&&query.mode!=='copy'&&['product','service','warehouse'].includes(kind)&&await allowed(current.role,'media')&&<RecordGallery row={row}/>}
      {row&&create&&query.mode!=='copy'&&<Archive kind={kind} reference={row.key} area={area}/>}
      {!singleton&&!row&&query.mode!=='new'&&<AdminRows rows={rows} area={area} kind={kind} archivable={create} query={query}/>}
    </>;
  }
  const noticeCount=accessible.some(([id])=>id==='notifications')?(await list('notification')).filter(row=>row.status==='pending'&&!row.emailSentAt&&!row.whatsappSentAt).length:0;
  return <OperationsShell entries={accessible} area={area} title={title} brand={brand} account={current.name} noticeCount={noticeCount}>{content}</OperationsShell>;
}
