import type {Metadata} from 'next';
import {permanentRedirect} from 'next/navigation';
import {active,db} from '@backend/db/db';
import {cachedEntryList} from '@backend/api/public-cache';
import {decorateCatalogue} from '@backend/ops/catalogue-media';
import {ProductIndex,PublicFrame} from '@frontend/components/public';
import {buildBreadcrumbNode} from '@shared/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@backend/api/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['products']);
}

export default async function ProductsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const [{site,current,assistant,assets,seo},prdRows,popularityRows]=await Promise.all([
    getRouteShellData('/products'),
    cachedEntryList('product'),
    query.sort==='popularity'
      ?db.orderItem.groupBy({
        by:['productSlug'],
        where:{order:{status:{in:['PAID','PACKED','SHIPPED','DELIVERED']}}},
        _sum:{quantity:true},
      })
      :Promise.resolve([]),
  ]);
  if(seo?.redirect&&seo.redirect!=='/products'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  const rows=prdRows.filter(active).map(row=>decorateCatalogue(row,assets));
  if(query.sort==='popularity') {
    const quantities=new Map<string,number>(popularityRows.map(r=>[r.productSlug,Number(r._sum?.quantity??0)]));
    for(const row of rows)row.popularity=quantities.get(row.key)??0;
  }

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={[...buildCompanySchema(site),buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Product Catalogue',path:'/products'}])]}/>
    <ProductIndex products={rows} query={query} emptyImage={site.visuals.empty}/>
  </PublicFrame>;
}
