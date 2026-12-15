import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {user} from '@backend/auth/auth';
import {Account} from '@frontend/components/account-page';
import {buildRouteMetadata,getWebsiteSettings} from '@backend/api/page-loaders';
import {loadAccountPageData} from '@backend/api/portal-loaders';

export const dynamic='force-dynamic';

type Props={
  params:Promise<{slug:string[]}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
};

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {slug}=await params;
  return buildRouteMetadata(['account',...slug],{noindex:true});
}

export default async function AccountSectionPage({params,searchParams}:Props) {
  const {slug}=await params;
  if(slug.length>1)notFound();
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const pathname='/account/'+slug.join('/');
  const [site,current]=await Promise.all([getWebsiteSettings(),user()]);
  if(!current)redirect('/login?next='+encodeURIComponent(pathname));
  return <Account data={await loadAccountPageData({current,section:slug[0]??'',receipt:query.receipt,confirmation:query.confirmation,upgrade:query.upgrade,brand:site.brand})}/>;
}
