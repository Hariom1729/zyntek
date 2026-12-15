'use client';

import {RouteErrorBoundary} from '@frontend/components/route-boundaries';

export default function AdminError({reset}:{reset:()=>void}) {
  return <RouteErrorBoundary title="Admin Control Center unavailable" homeHref="/admin" homeLabel="Reload Admin" reset={reset}/>;
}
