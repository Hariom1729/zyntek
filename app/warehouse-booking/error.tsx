'use client';

import {RouteErrorBoundary} from '@frontend/components/route-boundaries';

export default function WarehouseBookingError({reset}:{reset:()=>void}) {
  return <RouteErrorBoundary title="Warehouse booking unavailable" homeHref="/warehouse-booking" homeLabel="Back to booking" reset={reset}/>;
}
