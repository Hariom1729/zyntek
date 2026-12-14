import type {Metadata} from 'next';
import {permanentRedirect} from 'next/navigation';
import {cachedEntryList,cachedMappedFacilities} from '@/lib/public-cache';
import {PublicFrame,cleanRows} from '@/components/public';
import {WarehousePublic} from '@/components/warehouse-public-pages';
import {buildBreadcrumbNode,buildWarehouseJsonLd} from '@/lib/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@/lib/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['warehouses']);
}

export default async function WarehousesPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const [{site,current,assistant,seo},allWarehouses,facilities]=await Promise.all([
    getRouteShellData('/warehouses'),
    cachedEntryList('warehouse'),
    cachedMappedFacilities(),
  ]);
  if(seo?.redirect&&seo.redirect!=='/warehouses'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  const mappedKeys=new Set(facilities.map(f=>f.key));
  const warehouseSchemas=cleanRows(allWarehouses)
    .filter(w=>w.open&&w.address?.trim()&&mappedKeys.has(w.key))
    .map(w=>buildWarehouseJsonLd({
      name:w.title,
      description:w.description,
      path:`/warehouses/${w.key}`,
      address:w.address,
      telephone:w.contact,
      openingHours:w.openingHours,
    }));

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant} checkoutPage>
    <JsonLdScript items={[
      ...buildCompanySchema(site),
      buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Warehouse Directory',path:'/warehouses'}]),
      ...warehouseSchemas,
    ]}/>
    {await WarehousePublic({path:['warehouses'],query,current,preloadedMapped:facilities})}
  </PublicFrame>;
}
