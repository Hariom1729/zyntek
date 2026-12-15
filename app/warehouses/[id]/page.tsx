import type {Metadata} from 'next';
import {notFound,permanentRedirect} from 'next/navigation';
import {Problem} from '@backend/auth/auth';
import {cachedEntryGet} from '@backend/api/public-cache';
import {PublicFrame} from '@frontend/components/public';
import {WarehousePublic} from '@frontend/components/warehouse-public-pages';
import {buildBreadcrumbNode,buildWarehouseJsonLd} from '@shared/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@backend/api/page-loaders';
import {loadWarehousePublicData} from '@backend/api/portal-loaders';

export const dynamic='force-dynamic';

type Props={
  params:Promise<{id:string}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
};

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {id}=await params;
  return buildRouteMetadata(['warehouses',id]);
}

export default async function WarehouseDetailPage({params,searchParams}:Props) {
  const {id}=await params;
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const pathname=`/warehouses/${id}`;
  const [{site,current,assistant,seo},facility]=await Promise.all([
    getRouteShellData(pathname),
    cachedEntryGet('warehouse',id),
  ]);
  if(seo?.redirect&&seo.redirect!==pathname&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  try {
    const viewData=await loadWarehousePublicData({path:['warehouses',id],query,current});
    return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant} checkoutPage>
      <JsonLdScript items={[
        ...buildCompanySchema(site),
        buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Warehouse Directory',path:'/warehouses'},{name:facility?.title??id,path:pathname}]),
        ...(facility?[buildWarehouseJsonLd({
          name:facility.title,
          description:facility.description,
          path:pathname,
          address:facility.address,
          telephone:facility.contact,
          openingHours:facility.openingHours,
        })]:[]),
      ]}/>
      <WarehousePublic data={viewData}/>
    </PublicFrame>;
  } catch(error) {
    if(error instanceof Problem&&error.status===404)notFound();
    throw error;
  }
}
