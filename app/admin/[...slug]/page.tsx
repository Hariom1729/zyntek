import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {Problem,user} from '@/lib/auth';
import {homePathForRole,isAdminRole} from '@/lib/portal-shared';
import {Dashboard} from '@/components/admin-page';
import {WarehouseAdmin} from '@/components/warehouse-admin-pages';
import {buildRouteMetadata,getWebsiteSettings} from '@/lib/page-loaders';

export const dynamic='force-dynamic';

type Props={
  params:Promise<{slug:string[]}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
};

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {slug}=await params;
  return buildRouteMetadata(['admin',...slug],{noindex:true});
}

export default async function AdminSectionPage({params,searchParams}:Props) {
  const {slug}=await params;
  const first=slug[0]??'overview';
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const fullPath=['admin',...slug];
  const pathname='/'+fullPath.join('/');
  const [site,current]=await Promise.all([getWebsiteSettings(),user()]);

  if(first==='warehouse-layout-editor'||(first==='warehouses'&&slug.length>1)) {
    if(!current)redirect('/login?next='+encodeURIComponent(pathname));
    if(!isAdminRole(current.role))redirect(homePathForRole(current.role));
    try {
      return await WarehouseAdmin({path:fullPath,query,current,brand:site.brand});
    } catch(error) {
      if(error instanceof Problem&&error.status===404)notFound();
      throw error;
    }
  }

  if(slug.length>1)notFound();
  if(!current)redirect('/login?next='+encodeURIComponent(pathname));
  if(!isAdminRole(current.role))redirect(homePathForRole(current.role));
  return <Dashboard current={current} area={first==='booking-calendar'?'calendar':first} query={query} brand={site.brand}/>;
}
