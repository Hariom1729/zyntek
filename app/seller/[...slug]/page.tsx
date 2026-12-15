import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {user} from '@backend/auth/auth';
import {isCustomerRole} from '@shared/portal-shared';
import {SellerPortalPage} from '@frontend/components/seller-page';
import {buildRouteMetadata,getWebsiteSettings} from '@backend/api/page-loaders';
import {loadSellerPageData} from '@backend/api/portal-loaders';

export const dynamic='force-dynamic';

type Props={params:Promise<{slug:string[]}>};

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {slug}=await params;
  return buildRouteMetadata(['seller',...slug],{noindex:true});
}

export default async function SellerSectionPage({params}:Props) {
  const {slug}=await params;
  if(slug.length>1)notFound();
  const pathname='/seller/'+slug.join('/');
  const [site,current]=await Promise.all([getWebsiteSettings(),user()]);
  if(!current)redirect('/login?next='+encodeURIComponent(pathname));
  if(isCustomerRole(current.role))redirect('/account?upgrade=seller');
  return <SellerPortalPage data={await loadSellerPageData({current,section:slug[0]??'',brand:site.brand})}/>;
}
