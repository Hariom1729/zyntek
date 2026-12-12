import Link from 'next/link';
import {ArrowRight,Home} from 'lucide-react';

export default function NotFound() {
  return <main id="main" className="shell section">
    <section className="panel form" style={{maxWidth:560,marginInline:'auto',padding:'28px 26px',display:'grid',gap:12}}>
      <span className="card-meta-inline">404</span>
      <h1 style={{margin:0}}>Page not found</h1>
      <p className="muted" style={{margin:0}}>The address may have changed, or this page may be unpublished.</p>
      <div className="actions" style={{marginTop:6}}>
        <Link className="button" href="/"><Home size={16}/> Return home</Link>
        <Link className="button secondary" href="/warehouses">Explore warehouses <ArrowRight size={15}/></Link>
      </div>
    </section>
  </main>;
}
