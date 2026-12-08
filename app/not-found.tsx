import Link from 'next/link';
export default function NotFound() {
  return <main id="main" className="shell section"><span className="kicker">404</span><h1>Page not found</h1><p>The address may have changed, or this page may be unpublished.</p><Link className="button" href="/">Return home</Link></main>;
}
