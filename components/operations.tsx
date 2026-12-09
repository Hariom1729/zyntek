'use client';
import {useEffect,useId,useState,type ReactNode} from 'react';
import {Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {motion,useReducedMotion} from 'framer-motion';
import {ArrowDownRight,ArrowUpRight,BarChart3,Bell,CalendarDays,ChevronDown,ClipboardCheck,Command,FileCheck2,Inbox,Layers,LayoutGrid,Menu,MessageCircle,Package,PanelLeftClose,QrCode,Search,SlidersHorizontal,UserCog,Users,Wallet,Warehouse,X} from 'lucide-react';
import {AnimatedCounter,ImageFrame,ScrollReveal} from './cinematic';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {RollingNumber} from './motion-primitives';
import type {Visual} from '@/lib/visuals';
import type {getOverview} from '@/lib/overview';
import {money,SignOut} from './interactive';
import {ThemeToggle,useThemeMode} from './theme-toggle';
import {ADMIN_SIDEBAR_SUBLABELS} from '@/lib/dashboard-help';
import {HelpModeToggle,InfoTip,PageGuideCard,SectionHeader} from './dashboard-clarity';
type Overview=Awaited<ReturnType<typeof getOverview>>;
const icons={overview:LayoutGrid,inbox:Inbox,receiving:QrCode,verifications:FileCheck2,'control-center':SlidersHorizontal,analytics:BarChart3,'saas-analytics':BarChart3,plans:Layers,customers:Users,users:UserCog,products:Package,bookings:CalendarDays,payments:Wallet,warehouses:Warehouse};
const primaryGroups=[
  ['Daily Work',['overview','inbox','receiving','verifications']],
  ['Operations',['warehouses','calendar','customers','control-center']],
  ['Team & Revenue',['users','saas-analytics']],
] as const;
const secondaryGroups=[
  ['Bookings & Billing',['bookings','orders','payments','refunds','plans']],
  ['Catalogue & Site',['services','products','categories','coupons','media','testimonials','faqs','blog','content','seo','settings']],
  ['Support, AI & Audit',['support','leads','notifications','chatbot','transcripts','analytics','warehouse-layout-editor','team','roles','audit-logs']],
] as const;
const plainNavLabel:Record<string,string>={
  overview:'Home',
  inbox:"Today's Tasks",
  receiving:'Door Check-In',
  verifications:'Approvals',
  'control-center':'Edit Site & Prices',
  calendar:'Schedule & Docks',
  customers:'Customers & Leads',
  users:'Users & Staff',
  'saas-analytics':'Revenue & Plans',
};
const secondaryIds=new Set<string>(secondaryGroups.flatMap(([,ids])=>[...ids]));
export function OperationsShell({entries,area,title,brand,account,noticeCount,guideId,children}:{entries:string[][];area:string;title:string;brand:string;account:string;noticeCount:number;guideId?:string;children:ReactNode}) {
  const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false),[search,setSearch]=useState(''),[searchOpen,setSearchOpen]=useState(false);
  const {theme}=useThemeMode();
  const dark=theme==='dark';
  useEffect(()=>{setCollapsed(localStorage.getItem('zyntekAdminCollapsed')==='1');},[]);
  useEffect(()=>{
    if(!mobile)return;
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setMobile(false);};
    window.addEventListener('keydown',close);
    return ()=>window.removeEventListener('keydown',close);
  },[mobile]);
  const href=(id:string)=>id==='overview'?'/admin':'/admin/'+id;
  const results=entries.filter(([,label])=>label.toLowerCase().includes(search.trim().toLowerCase())).slice(0,8);
  const initials=account.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
  const resolvedGuideId=guideId??('admin.'+area);
  return <main id="main" className={'ops-shell'+(collapsed?' ops-collapsed':'')+(dark?' ops-dark':'')}>
    <a href="#admin-content" className="skip">Skip to dashboard content</a>
    {mobile&&<button aria-label="Close sidebar" className="ops-backdrop" onClick={()=>setMobile(false)}/>}
    <aside className={'ops-sidebar'+(mobile?' mobile-open':'')}><div className="ops-brand"><a href="/admin"><span className="brand-mark"><Command size={19}/></span><span>{brand}</span></a>
      <button type="button" className="icon-btn ops-collapse" title={collapsed?'Expand sidebar':'Collapse sidebar'} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={()=>{localStorage.setItem('zyntekAdminCollapsed',collapsed?'0':'1');setCollapsed(!collapsed);}}><PanelLeftClose size={17}/></button>
      <button type="button" className="icon-btn ops-mobile-close" aria-label="Close sidebar" onClick={()=>setMobile(false)}><X size={18}/></button></div>
      <nav aria-label="Admin navigation">{primaryGroups.map(([label,ids])=>{
        const items=entries.filter(([id])=>(ids as readonly string[]).includes(id));
        return items.length?<div className="ops-nav-group" key={label}><span>{label}</span>{items.map(([id,text])=>{const Icon=icons[id as keyof typeof icons]??ChevronDown;const friendly=plainNavLabel[id]??text;const sub=ADMIN_SIDEBAR_SUBLABELS[id];return <a key={id} href={href(id)} aria-current={id===area?'page':undefined} aria-label={friendly} title={sub?`${friendly} — ${sub}`:friendly} onClick={()=>setMobile(false)}><Icon size={17}/><span>{friendly}</span></a>;})}</div>:null;
      })}
      {entries.some(([id])=>secondaryIds.has(id))&&<details className="ops-nav-more" open={secondaryIds.has(area)}>
        <summary><span>More tools &amp; records</span><ChevronDown size={14}/></summary>
        {secondaryGroups.map(([label,ids])=>{
          const items=entries.filter(([id])=>(ids as readonly string[]).includes(id));
          return items.length?<div className="ops-nav-group" key={label} style={{marginTop:10}}><span>{label}</span>{items.map(([id,text])=>{const Icon=icons[id as keyof typeof icons]??ChevronDown;const sub=ADMIN_SIDEBAR_SUBLABELS[id];return <a key={id} href={href(id)} aria-current={id===area?'page':undefined} aria-label={text} title={sub?`${text} — ${sub}`:text} onClick={()=>setMobile(false)}><Icon size={17}/><span>{text}</span></a>;})}</div>:null;
        })}
      </details>}
      </nav><div className="ops-sidebar-footer"><a href="/">View website <ArrowUpRight size={15}/></a></div>
    </aside>
    <div className="ops-main">
      <header className="ops-topbar"><button type="button" className="icon-btn ops-menu" aria-label="Open admin sidebar" aria-expanded={mobile} onClick={()=>setMobile(true)}><Menu size={19}/></button>
        <div className="ops-search"><Search size={17}/><input aria-label="Search admin sections" value={search} placeholder="Search workspace…" onFocus={()=>setSearchOpen(true)} onChange={e=>{setSearch(e.target.value);setSearchOpen(true);}}
          onKeyDown={e=>{if(e.key==='Escape'){setSearchOpen(false);e.currentTarget.blur();}if(e.key==='Enter'&&results[0])location.href=href(results[0][0]);}}/>
          {searchOpen&&search.trim()&&<div className="ops-search-results">{results.length?results.map(([id,label])=><a key={id} href={href(id)}>{label}<ArrowUpRight size={14}/></a>):<p>No matching sections.</p>}<button className="button secondary small" type="button" onClick={()=>setSearchOpen(false)}>Close search</button></div>}
        </div><div className="ops-top-actions">{entries.some(([id])=>id==='notifications')&&<a className="icon-btn ops-notice" href="/admin/notifications" aria-label={noticeCount+' queued notifications'}><Bell size={18}/>{noticeCount>0&&<i/>}</a>}
        <HelpModeToggle/>
        <ThemeToggle/>
        <details className="ops-profile"><summary><span className="ops-avatar">{initials}</span><span>{account}</span><ChevronDown size={14}/></summary><div className="ops-profile-menu"><a href="/account/profile">Your profile</a><SignOut/></div></details>
        </div>
      </header>
      <div className="ops-content dashboard-content" id="admin-content" tabIndex={-1}>
        <div className="ops-crumb"><a href="/admin">Workspace</a><span>/</span><span>{title}</span></div>
        <SectionHeader guideId={resolvedGuideId} kicker={`${brand} operations`} title={title}/>
        <PageGuideCard guideId={resolvedGuideId}/>
        {children}
      </div>
    </div>
  </main>;
}
const moneyNumber=(value:number)=>money(value);
const compact=(value:number)=>new Intl.NumberFormat('en-IN',{notation:'compact'}).format(value);
function shortDate(day:string) {return new Intl.DateTimeFormat('en-IN',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));}
export function AnimatedChart({data,currency=false,label,compactOnly=false}:{data:{date:string;value:number}[];currency?:boolean;label:string;compactOnly?:boolean}) {
  const id=useId().replaceAll(':','');
  const reduce=useReducedMotion();
  const hasData=data.some(point=>point.value!==0);
  if(!hasData)return <div className={'chart-empty'+(compactOnly?' compact':'')}><BarChart3 size={compactOnly?16:22} aria-hidden="true"/><span>No activity in this period.</span></div>;
  const value=(amount:number)=>currency?money(amount):amount.toLocaleString('en-IN');
  return <div className={'analytic-chart'+(compactOnly?' compact':'')} role="img" aria-label={label+': '+data.filter(row=>row.value!==0).map(row=>shortDate(row.date)+' '+value(row.value)).slice(-15).join(', ')}>
    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
      <AreaChart data={data} margin={{top:9,bottom:0,left:compactOnly?0:8,right:8}}>
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--ops-chart-fill)" stopOpacity={.25}/><stop offset="100%" stopColor="var(--ops-chart-fill)" stopOpacity={0}/></linearGradient></defs>
        {!compactOnly&&<><CartesianGrid vertical={false} stroke="var(--ops-border,#e8e7f0)" strokeDasharray="3 5"/>
          <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} tick={{fill:'var(--ops-quiet,#626279)',fontSize:10}} minTickGap={20}/>
          <YAxis width={29} tickFormatter={compact} tickLine={false} axisLine={false} tick={{fill:'var(--ops-quiet,#626279)',fontSize:10}}/></>}
        <Tooltip labelFormatter={date=>shortDate(String(date))} formatter={raw=>[value(Number(raw)),label]} cursor={{stroke:'var(--ops-control-edge)',strokeDasharray:'3 4'}}
          contentStyle={{background:'var(--ops-card)',color:'var(--ops-fg)',border:'1px solid var(--ops-control-edge)',
            boxShadow:'var(--elevation-2)',borderRadius:10,fontSize:12,padding:'8px 11px',fontVariantNumeric:'tabular-nums'}}
          labelStyle={{color:'var(--ops-quiet)',fontSize:11}} itemStyle={{color:'var(--ops-fg)',fontWeight:700}}/>
        <Area type="monotone" dataKey="value" stroke="var(--ops-chart-stroke)" strokeWidth={2.15} fill={'url(#'+id+')'} isAnimationActive={!reduce} animationDuration={420}/>
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}
export function PremiumMetricCard({title,icon,tipKey,children,className=''}:{title:string;icon:ReactNode;tipKey?:string;children:ReactNode;className?:string}) {
  return <AnimatedCard variant="portal" disableParallax className={'ops-card '+className}><header><span className="ops-card-icon">{icon}</span><h2>{title}</h2>{tipKey&&<InfoTip tipKey={tipKey}/>}</header>{children}</AnimatedCard>;
}
export function WarehouseCapacityCard({rows,image,override=false}:{rows:Overview['capacity'];image:Visual;override?:boolean}) {
  const [index,setIndex]=useState(0);
  const selected=rows[index]??rows[0];
  const occupied=selected?.capacity?Math.round(selected.used/selected.capacity*100):0;
  const reduce=useReducedMotion();
  const {theme}=useThemeMode();
  return <PremiumMetricCard title="Warehouse capacity" icon={<Warehouse size={18}/>} tipKey="admin.chart.capacity" className="capacity-card">
    <div className="capacity-photo"><ImageFrame image={override?image:selected?.image??image} sizes="410px"/></div>
    {selected?<div className="capacity-body">
      {rows.length>1?<label className="capacity-unit"><span className="sr-only">Warehouse storage unit</span><select value={index} onChange={e=>setIndex(Number(e.target.value))}>{rows.map((unit,i)=><option key={i} value={i}>{unit.label}</option>)}</select></label>:<p>{selected.label}</p>}
      <div className="capacity-values"><div className="capacity-ring" aria-label={occupied+' percent occupied'}><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" fill="none" stroke="var(--ops-border)" strokeWidth="5"/><motion.circle key={index} cx="32" cy="32" r="27" fill="none" stroke={theme==='dark'?'#FFFFFF':'#7268ed'} strokeWidth="5" strokeLinecap="round" pathLength={1} strokeDasharray={1} initial={false} animate={{strokeDashoffset:reduce?1-Math.min(1,occupied/100):[1,1-Math.min(1,occupied/100)]}} transition={{duration:.65}}/></svg><strong>{occupied}%</strong></div>
      <dl><div><dt>Used</dt><dd>{selected.used}</dd></div><div><dt>Available</dt><dd>{selected.available}</dd></div></dl></div></div>:
      <p className="ops-empty-copy">Add a warehouse and storage units to see capacity.</p>}
  </PremiumMetricCard>;
}
export function CustomerFunnel({steps}:{steps:Overview['funnel']}) {
  const peak=Math.max(1,...steps.map(([,v])=>v));
  const reduce=useReducedMotion();
  return <PremiumMetricCard title="Customer journey" icon={<BarChart3 size={18}/>} tipKey="admin.chart.funnel">
    <div className="funnel-chart">{steps.map(([label,value],index)=><div key={label} className="funnel-row"><span>{label}</span><div><motion.i style={{width:value/peak*100+'%'}}
      initial={false} whileInView={reduce?undefined:{scaleX:[0,1]}} viewport={{once:true}} transition={{duration:.55,delay:index*.045}}/></div><strong>{value}</strong></div>)}</div>
    <p className="ops-caption">Stage totals for the selected period. Website visits reflect analytics consent.</p>
  </PremiumMetricCard>;
}
export function ActivityTimeline({items}:{items:Overview['activities']}) {
  const format=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
  return <PremiumMetricCard title="Recent activity" icon={<Bell size={18}/>}>
    {items.length?<ol className="ops-activity">{items.map((item,index)=><li key={item.key} style={{animationDelay:Math.min(index*45,260)+'ms'}}><span className={'activity-dot '+item.type}/>
      <div>{item.href?<a href={item.href}>{item.label}</a>:<strong>{item.label}</strong>}<small>{item.detail}</small></div><time dateTime={item.time}>{format.format(new Date(item.time))}</time></li>)}</ol>:
      <p className="ops-empty-copy">New bookings, payments and team activity will appear here.</p>}
  </PremiumMetricCard>;
}
function CustomerAvatar({name,image}:{name:string;image?:Visual}) {
  const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
  return <span className="dashboard-avatar" title={name}>{image?<ImageFrame image={image} sizes="43px"/>:<span aria-hidden="true">{initials}</span>}</span>;
}
export function OperationsOverview({data,exportLink}:{data:Overview;exportLink:boolean}) {
  const show=(permission:string)=>data.visible.includes(permission);
  const [chartMode,setChartMode]=useState<'revenue'|'bookings'>(show('payment')?'revenue':'bookings');
  const [topTab,setTopTab]=useState<'products'|'services'>(show('product')?'products':'services');
  const delta=data.revenueChange;
  const totalCap=data.capacity.reduce((sum,r)=>sum+r.capacity,0);
  const totalUsed=data.capacity.reduce((sum,r)=>sum+r.used,0);
  const occupancyPct=totalCap?Math.round(totalUsed/totalCap*100):0;
  const activeBookings=data.bookings.confirmed+data.bookings.active;
  return <>
    <form className="ops-filters" aria-label="Overview date range"><p>Overview</p><label>From<input type="date" name="start" defaultValue={data.range.start}/></label><label>Through<input type="date" name="end" defaultValue={data.range.end}/></label><button className="button secondary small">Apply</button>
      {exportLink&&<a className="button secondary small" href={'/api/admin/analytics?'+new URLSearchParams({format:'csv',start:data.range.start,end:data.range.end})}>Export CSV <ArrowUpRight size={14}/></a>}</form>
    <div className="ops-quick-actions">
      {show('booking')&&<a className="button small" href="/admin/inbox"><Inbox size={14}/> Today&apos;s Tasks</a>}
      {show('booking')&&<a className="button secondary small" href="/admin/receiving"><QrCode size={14}/> Door Check-In</a>}
      <a className="button secondary small" href="/admin/control-center"><SlidersHorizontal size={14}/> Edit Site &amp; Prices</a>
      {show('slot')&&<a className="button secondary small" href="/admin/booking-calendar"><CalendarDays size={14}/> Schedule &amp; Docks</a>}
      {show('warehouse')&&<a className="button secondary small" href="/admin/warehouses?mode=new"><Warehouse size={14}/> New Warehouse</a>}
    </div>
    <AnimatedCardGrid variant="portal" disableParallax className="ops-metrics">
      {show('payment')&&<AnimatedCard variant="portal" disableParallax className="ops-card ops-kpi-card"><div className="ops-kpi-top"><span className="kpi-label-inline">Money Collected <InfoTip tipKey="admin.kpi.netRevenue"/></span><Wallet size={16}/></div>
        <p className="ops-value"><RollingNumber value={Math.round(data.revenue/100)} prefix="₹"/></p>
        {delta!=null?<p className={'ops-change'+(delta<0?' negative':'')}>{delta>=0?<ArrowUpRight size={14}/>:<ArrowDownRight size={14}/>} {Math.abs(delta).toFixed(1)}% vs prior period</p>:<p className="ops-caption">Net captured payments</p>}</AnimatedCard>}
      {show('booking')&&<AnimatedCard variant="portal" disableParallax className="ops-card ops-kpi-card"><div className="ops-kpi-top"><span className="kpi-label-inline">Active Storage Leases <InfoTip tipKey="admin.kpi.bookings"/></span><CalendarDays size={16}/></div>
        <p className="ops-value"><RollingNumber value={activeBookings}/></p>
        <p className="ops-kpi-note">{data.bookings.pending} awaiting payment</p></AnimatedCard>}
      {show('warehouse')&&<AnimatedCard variant="portal" disableParallax className="ops-card ops-kpi-card"><div className="ops-kpi-top"><span className="kpi-label-inline">Warehouse Space Used <InfoTip tipKey="admin.kpi.occupancy"/></span><Warehouse size={16}/></div>
        <p className="ops-value"><RollingNumber value={occupancyPct} suffix="%"/></p>
        <p className="ops-kpi-note">{totalUsed} / {totalCap} units occupied</p></AnimatedCard>}
      {show('customer')&&<AnimatedCard variant="portal" disableParallax className="ops-card ops-kpi-card"><div className="ops-kpi-top"><span className="kpi-label-inline">Total Customers <InfoTip tipKey="admin.kpi.customers"/></span><Users size={16}/></div>
        <p className="ops-value"><RollingNumber value={data.customerCount}/></p>
        <p className="ops-change"><ArrowUpRight size={14}/> +{data.newCustomers} new in period</p></AnimatedCard>}
    </AnimatedCardGrid>
    <AnimatedCardGrid variant="portal" disableParallax className="ops-lower-grid">
      {(show('payment')||show('booking'))&&<AnimatedCard variant="portal" disableParallax className="ops-card"><header style={{justifyContent:'space-between'}}>
        <div style={{display:'flex',alignItems:'center',gap:8}}><span className="ops-card-icon"><BarChart3 size={18}/></span><h2>{chartMode==='revenue'?'Revenue trend':'Bookings trend'}</h2><InfoTip tipKey="admin.chart.trend"/></div>
        <div className="ops-tabs" role="tablist" aria-label="Chart metric">
          {show('payment')&&<button type="button" role="tab" aria-selected={chartMode==='revenue'} onClick={()=>setChartMode('revenue')}>Revenue</button>}
          {show('booking')&&<button type="button" role="tab" aria-selected={chartMode==='bookings'} onClick={()=>setChartMode('bookings')}>Bookings</button>}
        </div></header>
        <ScrollReveal key={chartMode}><AnimatedChart data={chartMode==='revenue'?data.revenueSeries:data.charts.bookings} currency={chartMode==='revenue'} label={chartMode==='revenue'?'Net revenue':'Bookings'}/></ScrollReveal></AnimatedCard>}
      {show('warehouse')&&show('booking')&&<WarehouseCapacityCard rows={data.capacity} image={data.image} override={data.capacityImageOverride}/>}
      <ActivityTimeline items={data.activities.slice(0,5)}/>
      {show('booking')&&<PremiumMetricCard title="Recent bookings" icon={<CalendarDays size={18}/>} className="ops-image-widget">
        {data.latestBookings.length?<ul className="ops-booking-list">{data.latestBookings.slice(0,5).map(booking=><li key={booking.key}>
          <CustomerAvatar name={booking.name} image={booking.avatar}/>
          <div><a href={booking.href}>{booking.facility}</a><small>{booking.name} · {booking.key}</small></div>
          <span className="status" data-status={booking.status} key={booking.status}>{booking.status.replaceAll('_',' ')}</span>
        </li>)}</ul>:<p className="ops-empty-copy">No bookings were placed in this period.</p>}
      </PremiumMetricCard>}
    </AnimatedCardGrid>

    <details className="ops-more-details">
      <summary>More Insights &amp; Storefront Activity <span>Customer journey, retail fulfillment, Zeni chats &amp; top products</span></summary>
      <div className="ops-lower-grid">
        {show('event')&&show('lead')&&show('booking')&&show('payment')&&<CustomerFunnel steps={data.funnel}/>}
        {(show('order')||show('customer'))&&<PremiumMetricCard title="Fulfillment activity" icon={<Package size={18}/>} className="ops-image-widget">
          <div className="ops-widget-photo"><ImageFrame image={data.fulfillment.image} sizes="450px"/></div>
          <dl className="ops-widget-metrics">
            {show('order')&&<><div><dt>Packed</dt><dd><AnimatedCounter value={data.fulfillment.packed}/></dd></div><div><dt>Shipped or completed</dt><dd><AnimatedCounter value={data.fulfillment.dispatched}/></dd></div></>}
            {show('customer')&&<div><dt>Completed service milestones</dt><dd><AnimatedCounter value={data.fulfillment.services}/></dd></div>}
          </dl>
        </PremiumMetricCard>}
        {show('customer')&&<PremiumMetricCard title="Customer analytics" icon={<Users size={18}/>} className="ops-image-widget">
          {data.customerAvatars.length>0&&<div className="ops-avatar-group">{data.customerAvatars.map((person,index)=><CustomerAvatar key={index} name={person.name} image={person.avatar}/>)}</div>}
          <dl className="ops-widget-metrics">
            <div><dt>Registered</dt><dd><AnimatedCounter value={data.customerCount}/></dd></div>
            <div><dt>New this period</dt><dd><AnimatedCounter value={data.newCustomers}/></dd></div>
            {show('order')&&show('booking')&&<div><dt>Repeat transactions</dt><dd><AnimatedCounter value={data.returning}/></dd></div>}
          </dl>
        </PremiumMetricCard>}
        {show('conversation')&&<PremiumMetricCard title="Chatbot activity" icon={<MessageCircle size={18}/>} className="ops-image-widget">
          <div className="ops-assistant-summary"><span className="dashboard-avatar"><ImageFrame image={data.assistant.image} sizes="52px"/></span>
            <div><strong><AnimatedCounter value={data.assistant.conversations}/></strong><small>Conversations this period</small></div></div>
          {show('event')&&<ScrollReveal><AnimatedChart label="Assistant opens" data={data.charts.assistant} compactOnly/></ScrollReveal>}
          <a href="/admin/transcripts" className="text-link">View transcripts <ArrowUpRight size={15}/></a>
        </PremiumMetricCard>}
        {(show('product')||show('service'))&&<article className="ops-card"><header style={{justifyContent:'space-between'}}>
          <div style={{display:'flex',alignItems:'center',gap:8}}><span className="ops-card-icon"><Package size={18}/></span><h2>{topTab==='products'?'Top products':'Top services'}</h2></div>
          <div className="ops-tabs" role="tablist" aria-label="Top performers">
            {show('product')&&<button type="button" role="tab" aria-selected={topTab==='products'} onClick={()=>setTopTab('products')}>Products</button>}
            {show('service')&&<button type="button" role="tab" aria-selected={topTab==='services'} onClick={()=>setTopTab('services')}>Services</button>}
          </div></header>
          <ScrollReveal key={topTab}>{topTab==='products'?(data.products.length?<div className="product-performance table-wrap"><table><thead><tr><th>Product</th><th>Sold</th><th>Stock</th><th>Price</th></tr></thead><tbody>{data.products.map(row=><tr key={row.key}><td><a href={'/admin/products?record='+row.key}><span className="performance-photo"><ImageFrame image={row.image} sizes="45px"/></span>{row.title}</a></td><td>{row.sold}</td><td>{row.stock??'—'}</td><td>{row.price}</td></tr>)}</tbody></table></div>:<p className="ops-empty-copy">No product sales in this period.</p>):
            (data.services.length?<div className="product-performance table-wrap"><table><thead><tr><th>Service</th><th>Views</th><th>Leads</th></tr></thead><tbody>{data.services.map(row=><tr key={row.key}><td><a href={'/admin/services?record='+row.key}><span className="performance-photo"><ImageFrame image={row.image} sizes="45px"/></span>{row.title}</a></td><td>{show('event')?row.views:'—'}</td><td>{show('lead')?row.leads:'—'}</td></tr>)}</tbody></table></div>:<p className="ops-empty-copy">No published service activity.</p>)}</ScrollReveal></article>}
      </div>
    </details>
  </>;
}
