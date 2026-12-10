import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {ArrowLeft,ArrowUpRight,Bell,Box,CalendarDays,Clock3,Grid3X3,MapPin,Package,Users,Warehouse} from 'lucide-react';
import {allowed,Problem,roles} from '@/lib/auth';
import {active,db,get,list,type Row} from '@/lib/db';
import {paymentMode} from '@/lib/commerce';
import {getRazorpayConfig} from '@/lib/razorpay-server';
import {areas} from '@/lib/admin-config';
import {publicMedia,resolvedVisual} from '@/lib/media';
import {adminLiveHolds,adminWarehousePricing,availability,mappedAvailability,mappedFacilities,mappedWarehouse,presentHold,publicSpaceLayout,spaceBlocks,spaceEditor,warehouseRecord} from '@/lib/warehouse-spaces';
import {daysBetween,indiaDate,inr,iso,asDate,rangeSchema,typeLabel,type Layout} from '@/lib/space-shared';
import {visuals} from '@/lib/visuals';
import {AnimatedChart,OperationsShell,PremiumMetricCard} from './operations';
import {PageIntro} from './public';
import {BookingRecord,Denied} from './dashboard';
import {EmptyState,ImageFrame} from './cinematic';
import {AnimatedCard,AnimatedCardBadge} from './animated-card';
import {CurtainImage,SpotlightCard,SpotlightCardGroup} from './motion-primitives';
import {BookingJourneyStepper,FloorAreas,FloorCanvas,SpaceMapPicker,StorageLocationPreview} from './warehouse-map';
import {SpaceCheckout,WarehouseCancel} from './space-checkout';
import {AvailabilityOps,BookingSpaceActions,AsnReceivingOps,GateVerificationPanel,AdminChannelSyncPanel} from './warehouse-ops';
import {DockTimelineBoard} from './booking-calendar';
import {GatePassCard} from './gate-pass';
import {buildBookingGatePass} from '@/lib/gate-pass';
import {listAsns,listDockAppointments} from '@/lib/logistics';
import {getLogisticsOverview} from '@/lib/marketplace-sync';
import {LayoutBuilder} from './layout-builder';
import {WarehousePricingManager} from './warehouse-pricing';
import {SpaceCalculator} from './space-calculator';
import {LiveCapacityBar} from './live-capacity-bar';
import {HubNetworkMap} from './hub-network-map';
import {FacilityTour} from './facility-tour';
import {SpaceUnitSwitcher} from './unit-context';
import {FacilityCapacityUnitBadge} from './warehouse-unit-readout';
import {InfoTip} from './dashboard-clarity';

type Identity={id:string;name:string;email:string;role:string};
type Query=Record<string,string|undefined>;
type Mapped=Awaited<ReturnType<typeof mappedFacilities>>[number];
const next=(days=1)=>iso(new Date(asDate(indiaDate()).getTime()+days*86400_000));
function bookingHref(warehouse:string,query:Query={}) {
  const fields=Object.entries(query).filter(([key,value])=>['start','end','quantity','type'].includes(key)&&value) as [string,string][];
  return '/warehouse-booking/'+warehouse+'/map'+(fields.length?'?'+new URLSearchParams(fields):'');
}
export async function WarehouseDirectory({facilities,booking=false,query={}}:{facilities:Mapped[];booking?:boolean;query?:Query}) {
  const [assets,posGroups]=await Promise.all([
    publicMedia(),
    db.storagePosition.groupBy({by:['warehouse'],_count:true}),
  ]);
  const posCountMap=new Map<string,number>(posGroups.map(g=>[g.warehouse,g._count]));
  return <><PageIntro label="Warehouse network" title={booking?'Book warehouse space':'Warehouses'}
    description="Choose a facility, check dates and see exactly which positions are available before you book."/>
    <section className="shell section">
      <div style={{marginBottom:22,display:'flex',justifyContent:'flex-end'}}><SpaceUnitSwitcher compact layoutId="dir-unit-pill"/></div>
      {!booking&&<div style={{marginBottom:42}}><HubNetworkMap facilities={facilities.map(({key,title})=>({key,title,mapped:true}))}/></div>}
      {booking&&<div style={{marginBottom:20}}><BookingJourneyStepper currentStep={1}/></div>}
      {booking&&facilities.length>0&&<div style={{marginBottom:24}}><SpaceCalculator facilities={facilities.map(f=>({key:f.key,title:f.title}))}/></div>}
      {facilities.length?<SpotlightCardGroup className="warehouse-directory">{facilities.map(facility=>{
        const bayCount=posCountMap.get(facility.key)??55;
        return <SpotlightCard className="service-card image-card warehouse-facility-card" key={facility.key}>
        <div className="directory-photo">
          <CurtainImage aspectRatio="16 / 10" overlay={<AnimatedCardBadge className="image-card-icon" aria-hidden="true"><Warehouse size={17}/></AnimatedCardBadge>}>
            <ImageFrame image={assets.get(facility.media)??visuals.hero} sizes="(max-width: 650px) 100vw, 400px"/>
          </CurtainImage>
        </div>
        <div className="image-card-body"><h3>{facility.title}</h3>{facility.preview&&<p className="warehouse-preview-label">Local interactive preview. No real storage or payment.</p>}<p className="service-card-desc">{facility.description??'Check storage options on the published floor plan.'}</p>
          {facility.openingHours&&<p className="muted">Hours: {facility.openingHours} IST</p>}
          <FacilityCapacityUnitBadge positionCount={bayCount} totalSqFt={bayCount*16}/>
          <LiveCapacityBar warehouse={facility.key} compact/>
          <div className="actions card-actions"><Link className="button small" href={bookingHref(facility.key,query)}>Select warehouse &amp; map <ArrowUpRight size={15}/></Link>
            {!booking&&<Link className="text-link animated-link cta-learn-more" href={'/warehouses/'+facility.key}><span>Facility details</span> <ArrowUpRight size={15}/></Link>}</div></div></SpotlightCard>;
      })}</SpotlightCardGroup>:
        <EmptyState title="No warehouse layouts are open yet" description="Send your storage requirements and the team can follow up." image={visuals.hero} action={<Link className="button secondary" href="/warehouse-booking?legacy=1">Book or send a storage enquiry</Link>}/>}
      {!booking&&<div style={{marginTop:48}}><FacilityTour facilities={facilities.map(f=>({key:f.key,title:f.title}))}/></div>}
      {booking&&<Link className="text-link" href="/warehouse-booking?legacy=1">Request another warehouse or custom storage <ArrowUpRight size={16}/></Link>}
    </section></>;
}
export async function WarehousePublic({path,query,current}:{path:string[];query:Query;current:Identity|null}) {
  const [,id,view]=path;
  if(path[0]==='warehouses') {
    if(view)notFound();
    if(!id)return <WarehouseDirectory facilities={await mappedFacilities()}/>;
    const {facility,design}=await mappedWarehouse(id);
    const assets=await publicMedia();
    const image=assets.get(facility.galleryMedia?.[0])??(design.background?assets.get(design.background):undefined)??visuals.hero;
    return <><PageIntro label="Warehouse network" title={facility.title} description={facility.description}/><section className="shell section two-col warehouse-detail-public">
      <div className="directory-photo"><CurtainImage aspectRatio="16 / 10" immediate><ImageFrame image={image} sizes="(max-width: 700px) 100vw, 45vw"/></CurtainImage></div>
      <AnimatedCard as="div" disableParallax className="panel form"><AnimatedCardBadge className="service-icon"><Warehouse size={21}/></AnimatedCardBadge><h2>Warehouse information</h2>
        {facility.previewOnly&&<p className="warehouse-preview-label">Illustrative floor plan. No real storage or payment is offered.</p>}
        <p>{facility.restrictions||'Ask the warehouse team about permitted items.'}</p>
        {facility.openingHours&&<p>Receiving hours: {facility.openingHours} IST</p>}{facility.contact&&<p>Warehouse contact: {facility.contact}</p>}
        <p>{design.units.filter(unit=>unit.state==='open').length} bookable positions on the floor plan.</p>
        <FacilityCapacityUnitBadge positionCount={design.units.length} totalSqFt={design.units.reduce((sum,u)=>sum+(u.width*u.length),0)}/>
        <Link href={bookingHref(id)} className="button">Check dates and positions <ArrowUpRight size={16}/></Link>
      </AnimatedCard></section><section className="shell section"><FacilityTour facilities={[{key:id,title:facility.title}]}/></section></>;
  }
  if(!id)return <WarehouseDirectory facilities={await mappedFacilities()} query={query} booking/>;
  if(id==='checkout'&&!view) {
    if(!query.hold)redirect('/warehouse-booking');
    if(!current)redirect('/login?next='+encodeURIComponent('/warehouse-booking/checkout?hold='+query.hold));
    if(!/^[0-9a-f-]{36}$/i.test(query.hold))notFound();
    const hold=await db.warehouseSpaceHold.findFirst({where:{id:query.hold,ownerId:current.id}});
    if(!hold)notFound();
    if(hold.state==='confirmed'&&hold.bookingKey)redirect('/warehouse-booking/confirmation/'+hold.bookingKey);
    if(!['held','payment_started'].includes(hold.state)||hold.expiresAt<=new Date())return <><PageIntro title="Your position hold has ended"/><section className="shell section"><EmptyState title="Select your positions again" image={visuals.hero} action={<Link className="button" href={bookingHref(hold.warehouse,{start:iso(hold.start),end:iso(hold.end)})}>Return to map</Link>}/></section></>;
    const [{facility,design},liveAvail]=await Promise.all([
      mappedWarehouse(hold.warehouse),
      mappedAvailability(hold.warehouse,iso(hold.start),iso(hold.end)).catch(()=>null),
    ]);
    const docsEnabled=!!process.env.S3_BUCKET||process.env.NODE_ENV!=='production'||/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.APP_URL??'');
    return <><PageIntro label="Warehouse booking" title="Review and pay"/><section className="shell section space-page-body">
      <SpaceCheckout hold={presentHold(hold) as Parameters<typeof SpaceCheckout>[0]['hold']} place={{key:facility.key,title:facility.title,addons:facility.addons??[],
        restrictions:facility.restrictions,terms:facility.terms,depositPercent:facility.depositPercent}}
        ready={paymentMode().ready} sandboxAllowed={getRazorpayConfig().sandboxAllowed} preview={facility.previewOnly===true} documents={docsEnabled} name={current.name} email={current.email}
        layout={design} occupancy={liveAvail?.snapshot.occupancy}/>
    </section></>;
  }
  if(id==='confirmation'&&view) {
    if(!current)redirect('/login?next='+encodeURIComponent('/warehouse-booking/confirmation/'+view));
    const booking=await get('booking',view);
    if(!booking?.mapped||booking.ownerId!==current.id)notFound();
    const confirmed=['confirmed','rescheduled','active','completed'].includes(booking.status);
    const [mappedInfo,liveAvail]=await Promise.all([
      mappedWarehouse(booking.facility).catch(()=>null),
      mappedAvailability(booking.facility,booking.start,booking.end).catch(()=>null),
    ]);
    return <><PageIntro label="Warehouse booking" title={confirmed?'Booking confirmed':'Warehouse booking status'} description={confirmed?'Keep the confirmation handy for your receiving appointment.':booking.note}/><section className="shell section">
      <div style={{marginBottom:20}}><BookingJourneyStepper currentStep={10}/></div>
      <AnimatedCard as="div" interactive={false} disableParallax className="receipt-sheet panel"><div className="record-title"><div><span className="kicker">{booking.key}</span><h2>{booking.name} · {booking.facilityName}</h2></div>
        <span data-status={confirmed?'paid':booking.status} className={'status '+(confirmed?'positive':'')}>{confirmed?'Paid':booking.status.replaceAll('_',' ')}</span></div>
        {booking.razorpayPaymentId&&<p className="muted" style={{fontVariantNumeric:'tabular-nums'}}>Razorpay Payment ID: <strong>{booking.razorpayPaymentId}</strong>{booking.receipt?' · Receipt '+booking.receipt:''}</p>}
        <BookingRecord row={booking} confirmationPage/>
        {mappedInfo&&!!booking.positionCodes?.length&&<StorageLocationPreview warehouse={booking.facility} title={booking.facilityName} layout={mappedInfo.design}
          selectedCodes={booking.positionCodes} occupancy={liveAvail?.snapshot.occupancy} dates={{start:booking.start,end:booking.end}}/>}
        {confirmed&&(()=>{const gp=buildBookingGatePass(booking);return <div style={{marginTop:18}}><GatePassCard pass={{...gp.payload,token:gp.token}}/></div>;})()}
        <div className="actions">
          {confirmed&&booking.receipt&&<><a href={'/api/download/booking/'+booking.key} className="button">Download confirmation</a><a className="button secondary" href={'/api/download/invoice/'+booking.receipt}>Download commercial invoice</a></>}
          <Link href="/account/bookings" className="text-link">Your bookings <ArrowUpRight size={16}/></Link>
        </div>{confirmed&&booking.facilityContact&&<p>Warehouse contact: {booking.facilityContact}</p>}
        {confirmed&&booking.received===undefined&&booking.status!=='completed'&&<WarehouseCancel warehouse={booking.facility} reference={booking.key}/>}
      </AnimatedCard>
    </section></>;
  }
  if(view!=='map')notFound();
  const [data,activeHold]=await Promise.all([publicSpaceLayout(id),current?db.warehouseSpaceHold.findFirst({where:{warehouse:id,ownerId:current.id,
    state:{in:['held','payment_started']},expiresAt:{gt:new Date()}}}):null]);
  if(activeHold?.state==='payment_started'&&activeHold.bookingKey)redirect('/warehouse-booking/checkout?hold='+activeHold.id);
  return <><PageIntro title="Choose your warehouse positions" description={data.warehouse.title}/><section className="shell section space-page-body">
    {data.warehouse.preview&&<p className="warehouse-preview-label">Local interactive preview. Holds work here, but no real storage or payment is offered.</p>}
    {!current&&<p className="muted space-map-intro">Browse availability without an account. Sign in when you’re ready to hold a position.</p>}
    <SpaceMapPicker warehouse={id} title={data.warehouse.title} layout={data.layout} version={data.version} assets={{background:data.background,images:data.images}}
      initial={activeHold?presentHold(activeHold) as Parameters<typeof SpaceMapPicker>[0]['initial']:null} signedIn={!!current} query={query}/>
  </section></>;
}
const operationalLinks=(warehouse:string)=>[
  ['', 'Overview'],['layout','Layout editor'],['availability','Availability'],['bookings','Bookings and stock'],['logistics','ASNs, Docks & Gate'],['pricing','Position pricing'],
].map(([path,label])=>[label,'/admin/warehouses/'+warehouse+(path?'/'+path:'')]);
function WarehouseTabs({warehouse,view}:{warehouse:string;view:string}) {
  return <nav aria-label="Warehouse operations" className="warehouse-tabs">{operationalLinks(warehouse).map(([label,href])=><Link key={href} aria-current={href.endsWith('/'+(view||warehouse))?'page':undefined} href={href}>{label}</Link>)}</nav>;
}
async function WarehouseOverview({facility,layout,states,capacity,finance,bookkeeping,background}:{facility:Row;layout:Layout;states:Record<string,string>;capacity:ReturnType<Awaited<ReturnType<typeof mappedAvailability>>['capacity']>;finance:boolean;bookkeeping:boolean;background?:{src:string;alt:string}}) {
  const id=facility.key,today=indiaDate();
  const [holds,all,media,payments,inventory,audits,users,profiles]=await Promise.all([
    db.warehouseSpaceHold.findMany({where:{warehouse:id}}),
    bookkeeping?list('booking'):[],
    publicMedia(),
    finance&&bookkeeping?list('payment'):[],
    bookkeeping?db.warehouseInventory.findMany({where:{warehouse:id},orderBy:{updatedAt:'desc'},take:8}):[],
    list('audit'),
    db.user.findMany({select:{id:true,name:true,email:true}}),
    list('profile'),
  ]);
  const bookings=all.filter(row=>row.mapped&&row.facility===id);
  const counts={capacity:capacity.usable,used:capacity.occupied,available:capacity.available,
    maintenance:Object.values(states).filter(state=>state==='maintenance').length,occupancy:capacity.percentage==null?'Unavailable':Math.round(capacity.percentage)+'%'};
  const activeHolds=holds.filter(row=>['held','payment_started'].includes(row.state)&&row.expiresAt>new Date());
  const confirmed=bookings.filter(row=>row.paidAt&&['confirmed','rescheduled','active','completed'].includes(row.status));
  const dates=[...Array(14)].map((_,index)=>next(index-13));
  const lastPayments=payments.filter(payment=>bookings.some(row=>row.key===payment.reference));
  const revenue=lastPayments.reduce((sum,row)=>sum+row.amount-(row.refunded??0),0);
  const image=media.get(facility.galleryMedia?.[0])??visuals.hero;
  const typeSummary=Object.entries(confirmed.reduce<Record<string,number>>((result,row)=>{
    const payment=lastPayments.find(p=>p.reference===row.key);
    const types=new Set<string>((row.quoteUnits??[]).map((unit:Row)=>unit.type));
    const value=payment?payment.amount-(payment.refunded??0):0;
    for(const type of types)result[type]=(result[type]??0)+Math.round(value/types.size);
    return result;
  },{})).sort((a,b)=>b[1]-a[1]);
  const zones=Object.entries(confirmed.flatMap(row=>row.quoteUnits??[]).reduce<Record<string,number>>((result,unit:Row)=>{
    const zone=unit.zone||'Unzoned';result[zone]=(result[zone]??0)+1;return result;
  },{})).sort((a,b)=>b[1]-a[1]);
  const customerIds=[...new Set(confirmed.map(row=>row.ownerId).filter(Boolean))] as string[];
  const userMap=new Map(users.map(u=>[u.id,u]));
  const customerList=customerIds.slice(0,8).map(uid=>{
    const u=userMap.get(uid);
    const prof=profiles.find(p=>p.ownerId===uid);
    return {id:uid,name:u?.name??'Customer',avatar:resolvedVisual(media,prof?.avatarMedia)?.src};
  });
  const recentActivity=audits.filter(row=>row.reference===id||bookings.some(b=>b.key===row.booking)).slice(0,6);
  const previewScale=Math.min(1,310/Math.max(1,layout.width));
  const metrics=[
    ['Occupancy today',counts.occupancy,`${counts.used} of ${counts.capacity} occupied`,'admin.kpi.occupancy'],
    ['Available today',counts.available,`${counts.maintenance} under maintenance`,'admin.wh.states'],
    ['Confirmed bookings',confirmed.length,`${activeHolds.length} live hold(s)`,'admin.kpi.bookings'],
    ['Net revenue',finance?inr(revenue):'—',`${customerIds.length} active customer(s)`,'admin.kpi.netRevenue'],
  ] as const;
  return <div className="warehouse-admin-page">
    <div className="metric-cards">{metrics.map(([label,value,sub,tipKey])=><article className="panel ops-kpi-card" key={label}><span className="kicker kpi-label-inline">{label} <InfoTip tipKey={tipKey}/></span><strong>{value}</strong><small className="muted">{sub}</small></article>)}</div>
    <div className="chart-grid">
      <PremiumMetricCard title="Live warehouse map preview" icon={<Grid3X3 size={18}/>} tipKey="admin.wh.states">
        <div className="mini-map-preview" style={{height:Math.round(layout.height*previewScale)+4,overflowX:'auto',overflowY:'hidden',position:'relative',borderRadius:10,border:'1px solid var(--ops-border,var(--layer-edge))',background:'var(--layer-canvas)'}}>
          <div style={{width:layout.width,height:layout.height,transform:'scale('+previewScale+')',transformOrigin:'top left',position:'relative'}}>
            {background&&<img className="floor-plan-image" src={background.src} alt={background.alt}/>}
            <FloorAreas layout={layout}/>
            {layout.units.map(u=><div key={u.code} className={'floor-unit state-'+(states[u.code]??'unavailable')} style={{left:u.x,top:u.y,width:u.w,height:u.h,fontSize:9}}>{u.code}</div>)}
          </div>
        </div>
        <Link className="text-link" href={'/admin/warehouses/'+id+'/availability'}>Manage availability &amp; blocks <ArrowUpRight size={16}/></Link>
      </PremiumMetricCard>
      <PremiumMetricCard title="Occupancy trend" icon={<Warehouse size={18}/>}>
        <AnimatedChart label="Confirmed positions" data={dates.map(date=>({date,value:confirmed.filter(row=>row.start<=date&&row.end>date).reduce((sum,row)=>sum+row.positionCodes.length,0)}))}/>
      </PremiumMetricCard>
      <PremiumMetricCard title="Revenue by storage type" icon={<Box size={18}/>}>
        {typeSummary.length?<dl className="space-review-list">{typeSummary.map(([type,amount])=><div key={type}><dt>{type}</dt><dd>{inr(amount)}</dd></div>)}</dl>:<p className="muted">No captured revenue.</p>}
        {zones.length>0&&<><hr style={{border:0,borderTop:'1px solid var(--ops-border)'}}/><dl className="space-review-list">{zones.slice(0,4).map(([zone,count])=><div key={zone}><dt>{zone}</dt><dd>{count} positions</dd></div>)}</dl></>}
      </PremiumMetricCard>
      <PremiumMetricCard title="Upcoming bookings &amp; holds" icon={<CalendarDays size={18}/>}>
        {confirmed.filter(row=>row.end>=today).sort((a,b)=>(a.start).localeCompare(b.start)).slice(0,4).map(row=><Link key={row.key} className="text-link" href={'/admin/warehouses/'+id+'/bookings?record='+row.key}>{row.start} &rarr; {row.end} · {row.company} ({row.positionCodes.join(', ')})</Link>)}
        {!confirmed.some(row=>row.end>=today)&&<p className="muted">No active or upcoming bookings.</p>}
        {activeHolds.length>0&&<p className="muted">{activeHolds.length} active hold(s) expiring soon.</p>}
      </PremiumMetricCard>
      <PremiumMetricCard title="Stored inventory &amp; customers" icon={<Package size={18}/>}>
        {customerList.length>0&&<div className="customer-avatars">{customerList.map(c=><span key={c.id} title={c.name} className="ops-avatar" aria-label={c.name}>{c.avatar?<img src={c.avatar} alt={c.name}/>:c.name.slice(0,2).toUpperCase()}</span>)}</div>}
        {inventory.length?<ul className="ops-activity">{inventory.slice(0,4).map(item=>{const img=item.media?media.get(item.media):undefined;const avail=item.received+item.returned-item.dispatched-item.damaged;return <li key={item.id}>{img&&<img src={img.src} alt={img.alt} style={{width:32,height:32,borderRadius:6,objectFit:'cover'}}/>}<div><a href={'/admin/warehouses/'+id+'/bookings?record='+item.bookingKey}>{item.title}</a><small>{item.sku} · {item.position} · {avail} avail</small></div></li>;})}</ul>:<p className="muted">No inventory recorded yet.</p>}
      </PremiumMetricCard>
      <PremiumMetricCard title="Recent activity" icon={<Bell size={18}/>}>
        {recentActivity.length?<ol className="ops-activity">{recentActivity.map(item=><li key={item.key}><span className="activity-dot booking"/><div><strong>{item.action}</strong><small>{item.actor} · {item.booking??item.reference}</small></div></li>)}</ol>:<p className="muted">No recent warehouse changes.</p>}
      </PremiumMetricCard>
    </div>
  </div>;
}
export async function WarehouseAdmin({path,query,current,brand}:{path:string[];query:Query;current:Identity|null;brand:string}) {
  if(!current||!await allowed(current.role,'warehouse'))return <Denied admin/>;
  if(path.length>4)notFound();
  const layoutsRoot=path[1]==='warehouse-layout-editor',id=layoutsRoot?undefined:path[2],view=path[3]??'';
  const eligible=(await Promise.all(areas.map(async item=>!item[2]||await allowed(current.role,item[2])?item:null))).filter(item=>item!==null);
  let content:React.ReactNode,title='Warehouse layout editor';
  if(!id) {
    const records=(await list('warehouse')).filter(row=>!row.archived);
    content=<section className="panel form"><h2>Warehouse layouts</h2><Link href="/admin/warehouses?mode=new" className="button secondary">Create warehouse</Link>
      {!records.length?<p>Create a warehouse to draw its floor plan and publish positions.</p>:records.map(row=><div className="warehouse-layout-row" key={row.key}><strong>{row.title}</strong><Link className="text-link" href={'/admin/warehouses/'+row.key+'/layout'}>Open layout editor <ArrowUpRight size={16}/></Link></div>)}</section>;
  }else{
    const facility=await warehouseRecord(id),permission=await allowed(current.role,'media');
    title=facility.title;
    if(view==='layout'){
      const initial=await spaceEditor(id,permission);
      content=<LayoutBuilder warehouse={id} initial={initial}/>;
    }else if(view==='pricing'){
      const pricingData=await adminWarehousePricing(id);
      content=<WarehousePricingManager warehouse={id} initial={pricingData}/>;
    }else {
      const editor=await spaceEditor(id,permission);
      const layout=editor.published;
      const range=rangeSchema.safeParse({start:query.start,end:query.end});
      const {start,end}=range.success&&daysBetween(range.data.start,range.data.end)<=366?range.data:{start:indiaDate(),end:next()};
      if(!layout)content=<EmptyState title="Publish your first floor plan" description="Add the warehouse’s zones and storage positions, then set prices and publish the layout." image={visuals.hero}
        action={<Link className="button" href={'/admin/warehouses/'+id+'/layout'}>Open layout editor</Link>}/>;
      else if(view==='availability'){
        const [snapshot,blocks,liveHolds,allBookings]=await Promise.all([availability(id,start,end,db,true),spaceBlocks(id),adminLiveHolds(id),list('booking')]);
        const overlapping=allBookings.filter(b=>b.mapped&&b.facility===id&&b.start<end&&b.end>start&&!['cancelled','expired','payment_failed','refunded'].includes(b.status));
        content=<AvailabilityOps warehouse={id} layout={layout} start={start} end={end} states={snapshot.states} version={snapshot.version} blocks={blocks}
          holds={liveHolds} bookings={overlapping} background={editor.media.find(row=>row.key===layout.background)?.visual}/>;
      }else if(view==='bookings'){
        if(!await allowed(current.role,'booking'))return <Denied admin/>;
        const rows=(await list('booking')).filter(row=>row.mapped&&row.facility===id);
        const chosen=query.record?rows.find(row=>row.key===query.record):undefined;
        if(chosen){
          const [inventory,slots,notes]=await Promise.all([db.warehouseInventory.findMany({where:{bookingKey:chosen.key},orderBy:{updatedAt:'desc'}}),list('slot'),list('warehouse-internal-note')]);
          const assets=await publicMedia();
          content=<div className="warehouse-admin-page"><Link href={'/admin/warehouses/'+id+'/bookings'} className="text-link"><ArrowLeft size={16}/> All warehouse bookings</Link>
            <BookingRecord row={chosen} staff/><BookingSpaceActions warehouse={id} booking={chosen} layout={layout}
              inventory={inventory.map(row=>({...row,image:row.media?assets.get(row.media):undefined}))}
              slots={slots.filter(row=>row.facility===id&&active(row)).map(({key,date,time})=>({key,date,time}))}
              media={editor.media.filter(row=>row.published).map(({key,title})=>({key,title}))}/>
            <section className="panel"><h3>Internal notes</h3>{notes.filter(row=>row.warehouse===id&&row.reference===chosen.key).map(row=><p key={row.key}>{row.text} · {row.actor}</p>)}</section></div>;
        }else content=<section className="panel"><h2>Warehouse bookings</h2>{!rows.length?<p>No bookings have been made for this warehouse.</p>:
          <div className="table-wrap"><table><thead><tr><th>Booking</th><th>Customer</th><th>Positions</th><th>Receiving</th><th>Status</th></tr></thead><tbody>
            {rows.map(row=><tr key={row.key}><td><Link className="text-link" href={'/admin/warehouses/'+id+'/bookings?record='+row.key}>{row.key}</Link></td><td>{row.company}</td>
            <td>{row.positionCodes.join(', ')}</td><td>{row.appointmentDate} · {row.time} IST</td><td>{row.status.replaceAll('_',' ')}</td></tr>)}</tbody></table></div>}</section>;
      }else if(view==='logistics'){
        const [overview,asns,docks]=await Promise.all([
          getLogisticsOverview({warehouse:id}),
          listAsns({warehouse:id}),
          listDockAppointments({warehouse:id}),
        ]);
        content=<div className="warehouse-admin-page">
          <AsnReceivingOps warehouse={id} initialAsns={asns}/>
          <DockTimelineBoard warehouses={[{key:id,title:facility.title}]} initialDocks={docks} defaultWarehouse={id}/>
          <div className="two-col">
            <GateVerificationPanel/>
            <AdminChannelSyncPanel warehouse={id} restockAlerts={overview.restockAlerts} capacityAlerts={overview.capacityAlerts}/>
          </div>
        </div>;
      }else if(view)notFound();
      else {
        const snapshot=await mappedAvailability(id,todayValue(),next(),db,true);
        content=<WarehouseOverview facility={facility} layout={layout} states={snapshot.snapshot.states} capacity={snapshot.capacity()} finance={await allowed(current.role,'payment')} bookkeeping={await allowed(current.role,'booking')}
          background={editor.media.find(row=>row.key===layout.background)?.visual}/>;
      }
    }
    content=<><WarehouseTabs warehouse={id} view={view}/>{content}</>;
  }
  const whGuideId=!id?'admin.warehouse-layout-editor':`admin.wh.${view||'overview'}`;
  return <OperationsShell entries={eligible} area={layoutsRoot?'warehouse-layout-editor':'warehouses'} guideId={whGuideId} title={title} brand={brand} account={current.name} noticeCount={0}>{content}</OperationsShell>;
}
const todayValue=()=>indiaDate();
