'use client';

import {RouteErrorBoundary} from '@frontend/components/route-boundaries';

export default function ProductsError({reset}:{reset:()=>void}) {
  return <RouteErrorBoundary title="Product catalogue unavailable" homeHref="/products" homeLabel="Browse products" reset={reset}/>;
}
