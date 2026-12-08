export function LoadingSkeleton() {
  return <div className="loading-skeleton" aria-hidden="true"><div/><div/><div/></div>;
}
export default function Loading() {
  return <main id="main" className="shell section" aria-busy="true"><p className="sr-only" role="status">Loading ZYNTEK…</p><LoadingSkeleton/></main>;
}
