import type {Metadata} from 'next';
import {notFound,permanentRedirect} from 'next/navigation';
import {Problem} from '@backend/auth/auth';
import {PublicFrame} from '@frontend/components/public';
import {WarehousePublic} from '@frontend/components/warehouse-public-pages';
import {buildBreadcrumbNode} from '@shared/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@backend/api/page-loaders';
import {loadWarehousePublicData} from '@backend/api/portal-loaders';

export const dynamic='force-dynamic';

type Props={
  params:Promise<{slug:string[]}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
};

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {slug}=await params;
  return buildRouteMetadata(['warehouse-booking',...slug]);
}

export default async function WarehouseBookingSubPage({params,searchParams}:Props) {
  const {slug}=await params;
  if(slug.length>2)notFound();
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const fullPath=['warehouse-booking',...slug];
  const pathname='/'+fullPath.join('/');
  const {site,current,assistant,seo}=await getRouteShellData(pathname);
  if(seo?.redirect&&seo.redirect!==pathname&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  try {
    const viewData=await loadWarehousePublicData({path:fullPath,query,current});
    return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant} checkoutPage>
      <JsonLdScript items={[...buildCompanySchema(site),buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Warehouse Slot Booking',path:'/warehouse-booking'},{name:slug.join(' / '),path:pathname}])]}/>
      <WarehousePublic data={viewData}/>
    </PublicFrame>;
  } catch(error) {
    if(error instanceof Problem&&error.status===404)notFound();
    throw error;
  }
}
