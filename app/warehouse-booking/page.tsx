import type {Metadata} from 'next';
import Link from 'next/link';
import {permanentRedirect,redirect} from 'next/navigation';
import {ArrowRight} from 'lucide-react';
import {dayInIndia,paymentMode} from '@backend/commerce/commerce';
import {cachedEntryList,cachedMappedFacilities} from '@backend/api/public-cache';
import {visuals} from '@shared/visuals';
import {ImageGallery} from '@frontend/components/cinematic';
import {BookingForm,ContactForm} from '@frontend/components/interactive';
import {PageIntro,PublicFrame,cleanRows} from '@frontend/components/public';
import {WarehousePublic} from '@frontend/components/warehouse-public-pages';
import {buildBreadcrumbNode} from '@shared/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@backend/api/page-loaders';
import {loadWarehousePublicData} from '@backend/api/portal-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['warehouse-booking']);
}

export default async function WarehouseBookingPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const [{site,current,assistant,assets,seo},mapped]=await Promise.all([
    getRouteShellData('/warehouse-booking'),
    cachedMappedFacilities(),
  ]);
  if(seo?.redirect&&seo.redirect!=='/warehouse-booking'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  if(query.legacy!=='1'&&mapped.length>0) {
    if(query.facility&&mapped.some(row=>row.key===query.facility)) {
      const params=new URLSearchParams(Object.entries(query).filter(([key,value])=>['start','end','quantity','type','billing'].includes(key)&&value) as [string,string][]);
      redirect('/warehouse-booking/'+encodeURIComponent(query.facility)+'/map?'+params);
    }
    return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant} checkoutPage>
      <JsonLdScript items={[...buildCompanySchema(site),buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Warehouse Slot Booking',path:'/warehouse-booking'}])]}/>
      <WarehousePublic data={await loadWarehousePublicData({path:['warehouse-booking'],query,current,preloadedMapped:mapped})}/>
    </PublicFrame>;
  }

  const [allWarehouses,slots]=await Promise.all([cachedEntryList('warehouse'),cachedEntryList('slot')]);
  const openFacilities=cleanRows(allWarehouses).filter(w=>w.open&&w.address?.trim());
  const mappedSet=new Set(mapped.map(row=>row.key));
  const facilities=openFacilities.filter(row=>!mappedSet.has(row.key));
  const available=cleanRows(slots).filter(slot=>slot.date>=dayInIndia()&&facilities.some(w=>w.key===slot.facility&&!w.blockedDates?.includes(slot.date)));
  const bookable=facilities.filter(w=>available.some(slot=>slot.facility===w.key));
  const gallery=[...new Map(cleanRows(allWarehouses).flatMap(w=>(w.galleryMedia??[]).flatMap((id:string)=>assets.get(id)?[[id,assets.get(id)!] as const]:[]))).values()];
  const prefill=Object.fromEntries(Object.entries(query).filter(([field])=>['facility','unit','slot','start','end','quantity'].includes(field)));

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant} checkoutPage blockEnquiry>
    <JsonLdScript items={[...buildCompanySchema(site),buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Warehouse Slot Booking',path:'/warehouse-booking'}])]}/>
    <PageIntro title="Book warehouse space" description="Select your storage dates and receiving appointment, then review an itemised quote."/>
    <section className="shell section">
      {bookable.length?<BookingForm facilities={bookable.map(({key,title,units,addons,depositPercent,openingHours,restrictions})=>({key,title,units,addons,depositPercent,openingHours,restrictions}))}
        slots={available.map(({key,date,time,facility})=>({key,date,time,facility}))} paymentReady={paymentMode().ready} signedIn={!!current} prefill={prefill} documentsReady={!!process.env.S3_BUCKET}/>:
        <div className="two-col"><div><p className="card-meta-inline" style={{margin:'0 0 6px'}}>{site.address}</p><h2>Tell us what you need to store.</h2><p>Online receiving appointments are currently closed. The team can discuss your storage requirements and confirm the next steps.</p><Link className="text-link" href="/services/warehouse-storage">View warehouse services <ArrowRight size={16}/></Link></div>
          <ContactForm storage selection="Warehouse storage" description={[prefill.start&&'Start: '+prefill.start,prefill.end&&'End: '+prefill.end,prefill.quantity&&'Quantity: '+prefill.quantity].filter(Boolean).join('\n')}/></div>}
    </section>
    <section className="shell section warehouse-gallery"><h2>Warehouse gallery</h2><ImageGallery images={gallery.length?gallery:[site.visuals.warehouse??visuals.hero,visuals.fulfillment]}/></section>
  </PublicFrame>;
}
