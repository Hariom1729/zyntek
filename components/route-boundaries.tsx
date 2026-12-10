'use client';

import Link from 'next/link';
import {RotateCcw,Home,AlertCircle} from 'lucide-react';
import {SkeletonCard,SkeletonGrid,SkeletonKpi} from './skeletons';

export function RouteErrorBoundary({
  title='We couldn’t load this view.',
  description='An unexpected error interrupted loading this section. Retry or return to the homepage.',
  homeHref='/',
  homeLabel='Return home',
  reset,
}: {
  title?:string;
  description?:string;
  homeHref?:string;
  homeLabel?:string;
  reset:()=>void;
}) {
  return <main id="main" className="shell section">
    <section className="panel form" style={{maxWidth:560,marginInline:'auto',padding:'28px 26px',display:'grid',gap:12}}>
      <span className="kicker" style={{display:'inline-flex',alignItems:'center',gap:6}}><AlertCircle size={14} aria-hidden="true"/> Recovery</span>
      <h1 style={{margin:0}}>{title}</h1>
      <p className="muted" style={{margin:0}}>{description}</p>
      <div className="actions" style={{marginTop:6}}>
        <button type="button" className="button" onClick={reset}><RotateCcw size={16}/> Try again</button>
        <Link className="button secondary" href={homeHref}><Home size={16}/> {homeLabel}</Link>
      </div>
    </section>
  </main>;
}

export function RouteLoadingBoundary({label='Loading view…',cards=3}:{label?:string;cards?:number}) {
  return <main id="main" className="shell section" aria-busy="true">
    <p className="sr-only" role="status">{label}</p>
    <div className="loading-skeleton-stack" aria-hidden="true">
      <div className="skeleton-kpi-row"><SkeletonKpi/><SkeletonKpi/><SkeletonKpi/></div>
      <SkeletonGrid count={cards}/>
    </div>
  </main>;
}

export function PortalLoadingBoundary({label='Loading workspace…'}:{label?:string}) {
  return <main id="main" className="shell section" aria-busy="true">
    <p className="sr-only" role="status">{label}</p>
    <div className="loading-skeleton-stack" aria-hidden="true">
      <div className="skeleton-kpi-row"><SkeletonKpi/><SkeletonKpi/><SkeletonKpi/></div>
      <SkeletonCard hasMedia={false}/>
      <SkeletonGrid count={3}/>
    </div>
  </main>;
}
