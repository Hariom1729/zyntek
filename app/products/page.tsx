import type {Metadata} from 'next';
import {permanentRedirect} from 'next/navigation';
import {active,list} from '@/lib/db';
import {decorateCatalogue} from '@/lib/catalogue-media';
import {ProductIndex,PublicFrame} from '@/components/public';
import {buildBreadcrumbNode} from '@/lib/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@/lib/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['products']);
}

export default async function ProductsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const [{site,current,assistant,assets,seo},prdRows,purchases]=await Promise.all([
    getRouteShellData('/products'),
    list('product'),
    query.sort==='popularity'?list('order'):Promise.resolve([]),
  ]);
  if(seo?.redirect&&seo.redirect!=='/products'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  const rows=prdRows.filter(active).map(row=>decorateCatalogue(row,assets));
  if(query.sort==='popularity') {
    const validOrders=purchases.filter(order=>['paid','packed','shipped','completed'].includes(order.status));
    const quantities=new Map<string,number>();
    for(const order of validOrders)for(const line of order.items??[])if(!line.service)quantities.set(line.product,(quantities.get(line.product)??0)+line.quantity);
    for(const row of rows)row.popularity=quantities.get(row.key)??0;
  }

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={[...buildCompanySchema(site),buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Product Catalogue',path:'/products'}])]}/>
    <ProductIndex products={rows} query={query} emptyImage={site.visuals.empty}/>
  </PublicFrame>;
}
