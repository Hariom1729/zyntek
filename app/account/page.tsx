import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {user} from '@backend/auth/auth';
import {Account} from '@frontend/components/account-page';
import {buildRouteMetadata,getWebsiteSettings} from '@backend/api/page-loaders';
import {loadAccountPageData} from '@backend/api/portal-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['account'],{noindex:true});
}

export default async function AccountHomePage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const [site,current]=await Promise.all([getWebsiteSettings(),user()]);
  if(!current)redirect('/login?next='+encodeURIComponent('/account'));
  return <Account data={await loadAccountPageData({current,section:'',receipt:query.receipt,confirmation:query.confirmation,upgrade:query.upgrade,brand:site.brand})}/>;
}
