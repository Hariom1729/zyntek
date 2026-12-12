import Link from 'next/link';
import {notFound} from 'next/navigation';
import {ArrowLeft,ArrowUpRight,Bell,Box,CalendarDays,Grid3X3,Package,Warehouse} from 'lucide-react';
import {allowed,roles} from '@/lib/auth';
import {active,db,list,type Row} from '@/lib/db';
import {areas} from '@/lib/admin-config';
import {publicMedia,resolvedVisual} from '@/lib/media';
import {adminLiveHolds,adminWarehousePricing,availability,mappedAvailability,spaceBlocks,spaceEditor,warehouseRecord} from '@/lib/warehouse-spaces';
import {daysBetween,indiaDate,inr,iso,asDate,rangeSchema,type Layout} from '@/lib/space-shared';
import {visuals} from '@/lib/visuals';
import {AnimatedChart,OperationsShell,PremiumMetricCard} from './operations';
import {BookingRecord,Denied} from './portal-shared-ui';
import {EmptyState} from './cinematic';
import {FloorAreas} from './warehouse-map';
import {AvailabilityOps,BookingSpaceActions,AsnReceivingOps,GateVerificationPanel,AdminChannelSyncPanel} from './warehouse-ops';
import {DockTimelineBoard} from './booking-calendar';
import {listAsns,listDockAppointments} from '@/lib/logistics';
import {getLogisticsOverview} from '@/lib/marketplace-sync';
import {LayoutBuilder} from './layout-builder';
import {WarehousePricingManager} from './warehouse-pricing';
import {InfoTip} from './dashboard-clarity';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';

type Identity={id:string;name:string;email:string;role:string};
type Query=Record<string,string|undefined>;
const next=(days=1)=>iso(new Date(asDate(indiaDate()).getTime()+days*86400_000));
const todayValue=()=>indiaDate();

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
    <AnimatedCardGrid variant="portal" disableParallax className="metric-cards">{metrics.map(([label,value,sub,tipKey])=><AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card" key={label}><span className="kpi-label-inline">{label} <InfoTip tipKey={tipKey}/></span><strong>{value}</strong><small className="muted">{sub}</small></AnimatedCard>)}</AnimatedCardGrid>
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
  const accessRole=roles[current.role as keyof typeof roles];
  if(!accessRole?.includes('warehouse')&&!eligible.some(([item])=>item==='warehouses'))return <Denied admin/>;
  let title='Warehouse layout editor',content:React.ReactNode;
  if(layoutsRoot) {
    const records=await list('warehouse');
    content=<section className="panel form"><h2>Warehouse layouts</h2><Link href="/admin/warehouses?mode=new" className="button secondary">Create warehouse</Link>
      {!records.length?<p>Create a warehouse to draw its floor plan and publish positions.</p>:records.map(row=><div className="warehouse-layout-row" key={row.key}><strong>{row.title}</strong><Link className="text-link" href={'/admin/warehouses/'+row.key+'/layout'}>Open layout editor <ArrowUpRight size={16}/></Link></div>)}</section>;
  }else{
    if(!id)notFound();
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
