import type {Metadata} from 'next';
import {permanentRedirect} from 'next/navigation';
import type {Row} from '@backend/db/db';
import {cachedCmsModules,cachedEntryList,cachedMappedFacilities} from '@backend/api/public-cache';
import {resolvedVisual} from '@backend/ops/media';
import {decorateCatalogue,dedupeServiceVisuals} from '@backend/ops/catalogue-media';
import {visuals} from '@shared/visuals';
import {Home,PublicFrame,cleanRows} from '@frontend/components/public';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@backend/api/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata([]);
}

export default async function HomePage() {
  const [{site,current,assistant,assets,seo},cmsModules,svcRows,prdRows,faqRows,stories,warehouseRows,mapped]=await Promise.all([
    getRouteShellData('/'),
    cachedCmsModules(['marketplace_catalog','home_media_walkthrough','tech_stack_leadership','network_cases_workflow']),
    cachedEntryList('service'),
    cachedEntryList('product'),
    cachedEntryList('faq'),
    cachedEntryList('testimonial'),
    cachedEntryList('warehouse'),
    cachedMappedFacilities(),
  ]);
  if(seo?.redirect&&seo.redirect!=='/'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  const hydrateSlide=<T extends {mediaKey?:string;src:string;alt:string}>(slide:T)=>{
    const resolved=slide.mediaKey?resolvedVisual(assets,slide.mediaKey):undefined;
    return resolved?{...slide,src:resolved.src,alt:slide.alt||resolved.alt}:slide;
  };
  const hydratedHomeMedia={
    ...(cmsModules.home_media_walkthrough.heroSlides?.length
      ?{heroSlides:cmsModules.home_media_walkthrough.heroSlides.map(hydrateSlide)}
      :{}),
    operationsSlides:cmsModules.home_media_walkthrough.operationsSlides.map(hydrateSlide),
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
  const featuredProducts=cleanRows(prdRows).filter(row=>row.featured).slice(0,8).map(decorate);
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
  const mappedSet=new Set(mapped.map(m=>m.key));
  const facilityList=facilities.map(w=>({...w,mapped:mappedSet.has(w.key)}));

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={buildCompanySchema(site)}/>
    <Home
      site={site}
      services={featuredList}
      products={featuredProducts}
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
