import {notFound} from 'next/navigation';
import {getSellerHubData} from '@/lib/portals';
import {SellerPortal} from './seller-portal';
import type {PortalIdentity} from './portal-shared-ui';

export async function SellerPortalPage({current,section,brand}:{current:PortalIdentity;section:string;brand:string}) {
  const valid=['','verification','products','warehouses','inventory','inbound','billing','team','settings'];
  if(!valid.includes(section))notFound();
  const data=await getSellerHubData(current.id,current.activeWorkspaceId);
  return <SellerPortal initial={data} section={section} brand={brand}/>;
}
