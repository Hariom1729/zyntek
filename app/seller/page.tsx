import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {user} from '@backend/auth/auth';
import {isCustomerRole} from '@shared/portal-shared';
import {SellerPortalPage} from '@frontend/components/seller-page';
import {buildRouteMetadata,getWebsiteSettings} from '@backend/api/page-loaders';
import {loadSellerPageData} from '@backend/api/portal-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['seller'],{noindex:true});
}

export default async function SellerHomePage() {
  const [site,current]=await Promise.all([getWebsiteSettings(),user()]);
  if(!current)redirect('/login?next='+encodeURIComponent('/seller'));
  if(isCustomerRole(current.role))redirect('/account?upgrade=seller');
  return <SellerPortalPage data={await loadSellerPageData({current,section:'',brand:site.brand})}/>;
}
