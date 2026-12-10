import {RouteLoadingBoundary} from '@/components/route-boundaries';

export default function WarehouseBookingLoading() {
  return <RouteLoadingBoundary label="Loading warehouse booking…" cards={3}/>;
}
