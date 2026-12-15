import {RouteLoadingBoundary} from '@frontend/components/route-boundaries';

export default function ServicesLoading() {
  return <RouteLoadingBoundary label="Loading ZYNTEK services…" cards={3}/>;
}
