'use client';

import {RouteErrorBoundary} from '@frontend/components/route-boundaries';

export default function SellerError({reset}:{reset:()=>void}) {
  return <RouteErrorBoundary title="Seller Hub unavailable" homeHref="/seller" homeLabel="Reload Seller Hub" reset={reset}/>;
}
