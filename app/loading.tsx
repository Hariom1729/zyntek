import {SkeletonGrid,SkeletonKpi} from '@frontend/components/skeletons';

export function LoadingSkeleton() {
  return <div className="loading-skeleton-stack" aria-hidden="true">
    <div className="skeleton-kpi-row"><SkeletonKpi/><SkeletonKpi/><SkeletonKpi/></div>
    <SkeletonGrid count={3}/>
  </div>;
}
export default function Loading() {
  return <main id="main" className="shell section" aria-busy="true"><p className="sr-only" role="status">Loading ZYNTEK…</p><LoadingSkeleton/></main>;
}
