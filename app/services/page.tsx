import type {Metadata} from 'next';
import {permanentRedirect} from 'next/navigation';
import type {Row} from '@backend/db/db';
import {cachedCmsModule,cachedEntryList} from '@backend/api/public-cache';
import {decorateCatalogue,dedupeServiceVisuals} from '@backend/ops/catalogue-media';
import {PublicFrame,ServiceIndex,cleanRows} from '@frontend/components/public';
import {buildBreadcrumbNode} from '@shared/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@backend/api/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['services']);
}

export default async function ServicesPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const [{site,siteConfig,current,assistant,assets,seo},svcRows,marketplaceCatalog]=await Promise.all([
    getRouteShellData('/services'),
    cachedEntryList('service'),
    cachedCmsModule('marketplace_catalog'),
  ]);
  if(seo?.redirect&&seo.redirect!=='/services'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  const decorate=(row:Row)=>decorateCatalogue(row,assets);
  const svcs=dedupeServiceVisuals(cleanRows(svcRows).map(decorate),assets);

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={[...buildCompanySchema(site),buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Ecommerce Services',path:'/services'}])]}/>
    <ServiceIndex services={svcs} query={query.q} siteConfig={siteConfig} marketplaceCatalog={marketplaceCatalog}/>
  </PublicFrame>;
}
