'use client';

import {RouteErrorBoundary} from '@frontend/components/route-boundaries';

export default function ServicesError({reset}:{reset:()=>void}) {
  return <RouteErrorBoundary title="Services view unavailable" homeHref="/" reset={reset}/>;
}
