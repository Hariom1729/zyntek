import {RouteLoadingBoundary} from '@frontend/components/route-boundaries';

export default function WarehousesLoading() {
  return <RouteLoadingBoundary label="Loading ZYNTEK warehouses…" cards={3}/>;
}
