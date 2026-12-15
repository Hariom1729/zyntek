import type { SellerPageViewModel } from '@shared/portal-view-contracts';
import { SellerPortal } from './seller-portal';

export function SellerPortalPage({ data }: { data: SellerPageViewModel }) {
  return <SellerPortal initial={data.data} section={data.section} brand={data.brand} />;
}
