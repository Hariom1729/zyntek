import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {user} from '@/lib/auth';
import {isCustomerRole} from '@/lib/portal-shared';
import {SellerPortalPage} from '@/components/seller-page';
import {buildRouteMetadata,getWebsiteSettings} from '@/lib/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['seller'],{noindex:true});
}

export default async function SellerHomePage() {
  const [site,current]=await Promise.all([getWebsiteSettings(),user()]);
  if(!current)redirect('/login?next='+encodeURIComponent('/seller'));
  if(isCustomerRole(current.role))redirect('/account?upgrade=seller');
  return <SellerPortalPage current={current} section="" brand={site.brand}/>;
}
