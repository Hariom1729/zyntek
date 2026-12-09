export function SkeletonCard({hasMedia=true}:{hasMedia?:boolean}) {
  return <article className="skeleton-card panel" aria-hidden="true">
    {hasMedia&&<div className="skeleton-shimmer skeleton-media"/>}
    <div className="skeleton-body">
      <div className="skeleton-shimmer skeleton-line short"/>
      <div className="skeleton-shimmer skeleton-line title"/>
      <div className="skeleton-shimmer skeleton-line"/>
      <div className="skeleton-shimmer skeleton-line medium"/>
    </div>
  </article>;
}

export function SkeletonTableRow({cols=5}:{cols?:number}) {
  return <div className="skeleton-table-row" aria-hidden="true" style={{gridTemplateColumns:`repeat(${cols},minmax(0,1fr))`}}>
    {Array.from({length:cols}).map((_,i)=><span key={i} className="skeleton-shimmer skeleton-cell"/>)}
  </div>;
}

export function SkeletonKpi() {
  return <article className="skeleton-kpi panel" aria-hidden="true">
    <div className="skeleton-shimmer skeleton-line short"/>
    <div className="skeleton-shimmer skeleton-line kpi-num"/>
    <div className="skeleton-shimmer skeleton-line medium"/>
  </article>;
}

export function SkeletonMapStage() {
  return <div className="skeleton-map-stage panel" role="status" aria-label="Loading live warehouse floor map">
    <div className="skeleton-map-toolbar">
      <span className="skeleton-shimmer skeleton-pill"/>
      <span className="skeleton-shimmer skeleton-pill"/>
    </div>
    <div className="skeleton-shimmer skeleton-map-canvas"/>
  </div>;
}

export function SkeletonGrid({count=3}:{count?:number}) {
  return <div className="skeleton-grid" aria-hidden="true">
    {Array.from({length:count}).map((_,i)=><SkeletonCard key={i}/>)}
  </div>;
}
