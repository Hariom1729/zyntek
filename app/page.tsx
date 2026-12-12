import type {Metadata} from 'next';
import {permanentRedirect} from 'next/navigation';
import {list,type Row} from '@/lib/db';
import {mappedFacilities} from '@/lib/warehouse-spaces';
import {resolvedVisual} from '@/lib/media';
import {decorateCatalogue,dedupeServiceVisuals} from '@/lib/catalogue-media';
import {visuals} from '@/lib/visuals';
import {getCmsModules} from '@/lib/cms-modules';
import {Home,PublicFrame,cleanRows} from '@/components/public';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@/lib/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata([]);
}

export default async function HomePage() {
  const [{site,current,assistant,assets,seo},cmsModules,svcRows,prdRows,faqRows,stories,warehouseRows,mapped]=await Promise.all([
    getRouteShellData('/'),
    getCmsModules(['marketplace_catalog','home_media_walkthrough','tech_stack_leadership','network_cases_workflow']),
    list('service'),
    list('product'),
    list('faq'),
    list('testimonial'),
    list('warehouse'),
    mappedFacilities(),
  ]);
  if(seo?.redirect&&seo.redirect!=='/'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  const hydratedHomeMedia={
    operationsSlides:cmsModules.home_media_walkthrough.operationsSlides.map(slide=>{
      const resolved=slide.mediaKey?resolvedVisual(assets,slide.mediaKey):undefined;
      return resolved?{...slide,src:resolved.src,alt:slide.alt||resolved.alt}:slide;
    }),
    walkthroughSteps:cmsModules.home_media_walkthrough.walkthroughSteps.map(step=>{
      const resolved=step.mediaKey?resolvedVisual(assets,step.mediaKey):undefined;
      return resolved?{...step,image:resolved.src,alt:step.alt||resolved.alt}:step;
    }),
  };
  const hydratedNetworkCases={
    ...cmsModules.network_cases_workflow,
    caseStudies:cmsModules.network_cases_workflow.caseStudies.map(study=>{
      const resolved=study.mediaKey?resolvedVisual(assets,study.mediaKey):undefined;
      return resolved?{...study,imageSrc:resolved.src,imageAlt:study.imageAlt||resolved.alt}:study;
    }),
  };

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
    (site.visuals.quickCommerce??visuals.fulfillment).src,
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
      cmsModules={{
        marketplace_catalog:cmsModules.marketplace_catalog,
        home_media_walkthrough:hydratedHomeMedia,
        tech_stack_leadership:cmsModules.tech_stack_leadership,
        network_cases_workflow:hydratedNetworkCases,
      }}
    />
  </PublicFrame>;
}
