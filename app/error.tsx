'use client';
export default function ErrorPage({reset}:{reset:()=>void}) {
  return <main id="main" className="shell section"><h1>We couldn’t load this page.</h1><p>Try again in a moment.</p><button className="button" onClick={reset}>Try again</button></main>;
}
