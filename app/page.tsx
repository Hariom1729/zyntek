import type {Metadata} from 'next';
import {permanentRedirect} from 'next/navigation';
import {list,type Row} from '@/lib/db';
import {mappedFacilities} from '@/lib/warehouse-spaces';
import {resolvedVisual} from '@/lib/media';
import {decorateCatalogue,dedupeServiceVisuals} from '@/lib/catalogue-media';
import {visuals} from '@/lib/visuals';
import {Home,PublicFrame,cleanRows} from '@/components/public';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@/lib/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata([]);
}

export default async function HomePage() {
  const [{site,current,assistant,assets,seo},svcRows,prdRows,faqRows,stories,warehouseRows,mapped]=await Promise.all([
    getRouteShellData('/'),
    list('service'),
    list('product'),
    list('faq'),
    list('testimonial'),
    list('warehouse'),
    mappedFacilities(),
  ]);
  if(seo?.redirect&&seo.redirect!=='/'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  const decorate=(row:Row)=>decorateCatalogue(row,assets);
  const svc=cleanRows(svcRows).map(decorate);
  const prd=cleanRows(prdRows).map(decorate);
  const faq=cleanRows(faqRows);
  const facilities=cleanRows(warehouseRows).filter(w=>w.open&&w.address?.trim());

  const heroImg=site.visuals.hero??visuals.hero;
  const featuredGroupSrcs=[
    heroImg.src,
    (site.visuals.marketplace??visuals.marketplace).src,
    (site.visuals.growth??assets.get('stock-growth')??visuals.marketplace).src,
    (site.visuals.warehouse??assets.get('stock-racks')??visuals.hero).src,
    (site.visuals.warehouseBooking??site.visuals.fulfillment??visuals.fulfillment).src,
  ];
  const featuredList=dedupeServiceVisuals(svc.filter(row=>row.featured).slice(0,12),assets,featuredGroupSrcs);
  const featuredByKey=new Map(featuredList.map(row=>[row.key,row]));
  const homeServices=svc.map(row=>featuredByKey.get(row.key)??row);
  const mappedSet=new Set(mapped.map(m=>m.key));
  const facilityList=facilities.map(w=>({...w,mapped:mappedSet.has(w.key)}));

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={buildCompanySchema(site)}/>
    <Home
      site={site}
      services={homeServices}
      products={prd}
      faqs={faq}
      testimonials={cleanRows(stories).map(row=>({...row,visual:resolvedVisual(assets,row.imageMedia)}))}
      warehouses={facilityList}
    />
  </PublicFrame>;
}
