import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {user} from '@backend/auth/auth';
import {homePathForRole,isAdminRole} from '@shared/portal-shared';
import {Dashboard} from '@frontend/components/admin-page';
import {buildRouteMetadata,getWebsiteSettings} from '@backend/api/page-loaders';
import {loadAdminDashboardData} from '@backend/api/portal-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['admin'],{noindex:true});
}

export default async function AdminHomePage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const [site,current]=await Promise.all([getWebsiteSettings(),user()]);
  if(!current)redirect('/login?next='+encodeURIComponent('/admin'));
  if(!isAdminRole(current.role))redirect(homePathForRole(current.role));
  return <Dashboard data={await loadAdminDashboardData({current,area:'overview',query,brand:site.brand})}/>;
}
