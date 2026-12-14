import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {ArrowUpRight,Warehouse} from 'lucide-react';
import {db,get} from '@/lib/db';
import {getOwnedBookingNormalized} from '@/lib/normalized-commerce';
import {paymentMode} from '@/lib/commerce';
import {getRazorpayConfig} from '@/lib/razorpay-server';
import {cachedCmsModule,cachedEntryGet,cachedMappedFacilities,cachedPublicMediaMap} from '@/lib/public-cache';
import {mappedAvailability,mappedFacilities,mappedWarehouse,presentHold,publicSpaceLayout} from '@/lib/warehouse-spaces';
import {indiaDate,iso,asDate} from '@/lib/space-utils';
import {visuals} from '@/lib/visuals';
import {PageIntro} from './public';
import {BookingRecord} from './portal-shared-ui';
import {EmptyState,ImageFrame} from './cinematic';
import {AnimatedCard,AnimatedCardBadge} from './animated-card';
import {CurtainImage,SpotlightCard,SpotlightCardGroup} from './motion-primitives';
import {BookingJourneyStepper,SpaceMapPicker,StorageLocationPreview} from './warehouse-map';
import {SpaceCheckout,WarehouseCancel} from './space-checkout';
import {GatePassCard} from './gate-pass';
import {buildBookingGatePass} from '@/lib/gate-pass';
import {getSiteConfig} from '@/lib/site-config';
import {getCmsModule} from '@/lib/cms-modules';
import {SpaceCalculator} from './space-calculator';
import {LiveCapacityBar} from './live-capacity-bar';
import {LazyFacilityTour,LazyHubNetworkMap} from './lazy-storefront';
import {SpaceUnitSwitcher} from './unit-context';
import {FacilityCapacityUnitBadge} from './warehouse-unit-readout';
import {WhatsAppButton} from './whatsapp-button';
import {buildOrderOrBookingWhatsAppMessage,buildWarehouseWhatsAppMessage} from '@/lib/whatsapp-shared';

type Identity={id:string;name:string;email:string;role:string};
type Query=Record<string,string|undefined>;
type Mapped=Awaited<ReturnType<typeof mappedFacilities>>[number];
const next=(days=1)=>iso(new Date(asDate(indiaDate()).getTime()+days*86400_000));

function bookingHref(warehouse:string,query:Query={}) {
  const fields=Object.entries(query).filter(([key,value])=>['start','end','quantity','type'].includes(key)&&value) as [string,string][];
  return '/warehouse-booking/'+warehouse+'/map'+(fields.length?'?'+new URLSearchParams(fields):'');
}

export async function WarehouseDirectory({facilities,booking=false,query={}}:{facilities:Mapped[];booking?:boolean;query?:Query}) {
  const [assets,posGroups,site,siteConfig,networkCms]=await Promise.all([
    cachedPublicMediaMap(),
    db.storagePosition.groupBy({by:['warehouse'],_count:true}),
    cachedEntryGet('settings','website'),
    getSiteConfig(),
    booking?Promise.resolve(null):cachedCmsModule('network_cases_workflow'),
  ]);
  const waPhone=site?.whatsapp?String(site.whatsapp):undefined;
  const waEnabled=site?.whatsappEnabled!==false;
  const posCountMap=new Map<string,number>(posGroups.map(g=>[g.warehouse,g._count]));
  return <><PageIntro label="Warehouse network" title={booking?'Book warehouse space':'Warehouses'}
    description="Choose a facility, check dates and see exactly which positions are available before you book."/>
    <section className="shell section">
      <div style={{marginBottom:22,display:'flex',justifyContent:'flex-end'}}><SpaceUnitSwitcher compact layoutId="dir-unit-pill"/></div>
      {!booking&&<div style={{marginBottom:42}}><LazyHubNetworkMap facilities={facilities.map(({key,title})=>({key,title,mapped:true}))} customHubs={networkCms?.hubs}/></div>}
      {booking&&<div style={{marginBottom:20}}><BookingJourneyStepper currentStep={1}/></div>}
      {booking&&facilities.length>0&&<div style={{marginBottom:24}}><SpaceCalculator facilities={facilities.map(f=>({key:f.key,title:f.title}))} bufferPct={siteConfig.calculators.volumetricBufferPct}/></div>}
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
            {!booking&&<Link className="text-link animated-link cta-learn-more" href={'/warehouses/'+facility.key}><span>Facility details</span> <ArrowUpRight size={15}/></Link>}
            <WhatsAppButton
              phone={waPhone}
              enabled={waEnabled}
              message={buildWarehouseWhatsAppMessage({warehouseTitle:facility.title})}
              label="WhatsApp"
              variant="compact"
            /></div></div></SpotlightCard>;
      })}</SpotlightCardGroup>:
        <EmptyState title="No warehouse layouts are open yet" description="Send your storage requirements and the team can follow up." image={visuals.hero} action={<Link className="button secondary" href="/warehouse-booking?legacy=1">Book or send a storage enquiry</Link>}/>}
      {!booking&&<div style={{marginTop:48}}><LazyFacilityTour facilities={facilities.map(f=>({key:f.key,title:f.title}))}/></div>}
      {booking&&<Link className="text-link" href="/warehouse-booking?legacy=1">Request another warehouse or custom storage <ArrowUpRight size={16}/></Link>}
    </section></>;
}

export async function WarehousePublic({path,query,current,preloadedMapped}:{path:string[];query:Query;current:Identity|null;preloadedMapped?:Mapped[]}) {
  const [,id,view]=path;
  if(path[0]==='warehouses') {
    if(view)notFound();
    if(!id)return <WarehouseDirectory facilities={preloadedMapped??await cachedMappedFacilities()}/>;
    const {facility,design}=await mappedWarehouse(id);
    const [assets,site]=await Promise.all([cachedPublicMediaMap(),cachedEntryGet('settings','website')]);
    const image=assets.get(facility.galleryMedia?.[0])??(design.background?assets.get(design.background):undefined)??visuals.hero;
    return <><PageIntro label="Warehouse network" title={facility.title} description={facility.description}/><section className="shell section two-col warehouse-detail-public">
      <div className="directory-photo"><CurtainImage aspectRatio="16 / 10" immediate><ImageFrame image={image} sizes="(max-width: 700px) 100vw, 45vw"/></CurtainImage></div>
      <AnimatedCard as="div" interactive={false} disableParallax className="panel form"><AnimatedCardBadge className="service-icon"><Warehouse size={21}/></AnimatedCardBadge><h2>Warehouse information</h2>
        {facility.previewOnly&&<p className="warehouse-preview-label">Illustrative floor plan. No real storage or payment is offered.</p>}
        <p>{facility.restrictions||'Ask the warehouse team about permitted items.'}</p>
        {facility.openingHours&&<p>Receiving hours: {facility.openingHours} IST</p>}{facility.contact&&<p>Warehouse contact: {facility.contact}</p>}
        <p>{design.units.filter(unit=>unit.state==='open').length} bookable positions on the floor plan.</p>
        <FacilityCapacityUnitBadge positionCount={design.units.length} totalSqFt={design.units.reduce((sum,u)=>sum+(u.width*u.length),0)}/>
        <div className="actions">
          <Link href={bookingHref(id)} className="button">Check dates and positions <ArrowUpRight size={16}/></Link>
          <WhatsAppButton
            phone={site?.whatsapp?String(site.whatsapp):facility.contact}
            enabled={site?.whatsappEnabled!==false}
            message={buildWarehouseWhatsAppMessage({warehouseTitle:facility.title})}
            label="Inquire on WhatsApp"
            variant="secondary"
          />
        </div>
      </AnimatedCard></section><section className="shell section"><LazyFacilityTour facilities={[{key:id,title:facility.title}]}/></section></>;
  }
  if(!id)return <WarehouseDirectory facilities={preloadedMapped??await cachedMappedFacilities()} query={query} booking/>;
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
    const booking=await getOwnedBookingNormalized(view,current.id,false).catch(()=>null);
    if(!booking?.mapped||booking.ownerId!==current.id)notFound();
    const confirmed=['confirmed','rescheduled','active','completed'].includes(booking.status);
    const [mappedInfo,liveAvail,site]=await Promise.all([
      mappedWarehouse(booking.facility).catch(()=>null),
      mappedAvailability(booking.facility,booking.start,booking.end).catch(()=>null),
      get('settings','website'),
    ]);
    return <><PageIntro label="Warehouse booking" title={confirmed?'Booking confirmed':'Warehouse booking status'} description={confirmed?'Keep the confirmation handy for your receiving appointment.':booking.note}/><section className="shell section">
      <div style={{marginBottom:20}}><BookingJourneyStepper currentStep={10}/></div>
      <AnimatedCard as="div" interactive={false} disableParallax className="receipt-sheet panel"><div className="record-title"><div><small className="card-meta-inline">{booking.key}</small><h2>{booking.name} · {booking.facilityName}</h2></div>
        <span data-status={confirmed?'paid':booking.status} className={'status '+(confirmed?'positive':'')}>{confirmed?'Paid':booking.status.replaceAll('_',' ')}</span></div>
        {booking.razorpayPaymentId&&<p className="muted" style={{fontVariantNumeric:'tabular-nums'}}>Razorpay Payment ID: <strong>{booking.razorpayPaymentId}</strong>{booking.receipt?' · Receipt '+booking.receipt:''}</p>}
        <BookingRecord row={booking} confirmationPage/>
        {mappedInfo&&!!booking.positionCodes?.length&&<StorageLocationPreview warehouse={booking.facility} title={booking.facilityName} layout={mappedInfo.design}
          selectedCodes={booking.positionCodes} occupancy={liveAvail?.snapshot.occupancy} dates={{start:booking.start,end:booking.end}}/>}
        {confirmed&&(()=>{const gp=buildBookingGatePass(booking);return <div style={{marginTop:18}}><GatePassCard pass={{...gp.payload,token:gp.token}}/></div>;})()}
        <div className="actions">
          {confirmed&&booking.receipt&&<><a href={'/api/download/booking/'+booking.key} className="button">Download confirmation</a><a className="button secondary" href={'/api/download/invoice/'+booking.receipt}>Download commercial invoice</a></>}
          <WhatsAppButton
            phone={site?.whatsapp?String(site.whatsapp):booking.facilityContact}
            enabled={site?.whatsappEnabled!==false}
            message={buildOrderOrBookingWhatsAppMessage({reference:booking.key,kind:'booking',facilityOrSummary:booking.facilityName})}
            label="Need help? WhatsApp Support"
            variant="secondary"
          />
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
