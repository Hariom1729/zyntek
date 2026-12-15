'use client';

import {RouteErrorBoundary} from '@frontend/components/route-boundaries';

export default function AccountError({reset}:{reset:()=>void}) {
  return <RouteErrorBoundary title="Customer Portal unavailable" homeHref="/account" homeLabel="Reload portal" reset={reset}/>;
}
