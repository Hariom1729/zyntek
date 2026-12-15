import {RouteLoadingBoundary} from '@frontend/components/route-boundaries';

export default function ProductsLoading() {
  return <RouteLoadingBoundary label="Loading product catalogue…" cards={3}/>;
}
