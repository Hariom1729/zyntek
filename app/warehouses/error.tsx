'use client';

import {RouteErrorBoundary} from '@/components/route-boundaries';

export default function WarehousesError({reset}:{reset:()=>void}) {
  return <RouteErrorBoundary title="Warehouse directory unavailable" homeHref="/" reset={reset}/>;
}
