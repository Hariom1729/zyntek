'use client';

import {useEffect} from 'react';

export default function GlobalError({error,reset}:{error:Error&{digest?:string};reset:()=>void}) {
  useEffect(()=>{
    void fetch('/api/client-error',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        message:error?.message||'Global boundary error',
        digest:error?.digest,
        path:typeof window!=='undefined'?window.location.pathname:undefined,
        stack:error?.stack?.slice(0,1200),
      }),
    }).catch(()=>{});
  },[error]);

  return <html lang="en" data-theme="light">
    <body style={{margin:0,fontFamily:'system-ui,-apple-system,sans-serif',background:'#F5F5F5',color:'#111827',minHeight:'100vh',display:'grid',placeItems:'center',padding:24}}>
      <main style={{maxWidth:520,width:'100%',background:'#FFFFFF',border:'1px solid #E0E0E0',borderRadius:20,padding:'28px 24px',boxShadow:'0 12px 30px -13px rgba(16,24,40,.17)'}}>
        <p style={{margin:'0 0 6px',fontSize:12,fontWeight:700,letterSpacing:'0.08em',textTransform:'uppercase',color:'#4F46E5'}}>ZYNTEK Recovery</p>
        <h1 style={{margin:'0 0 10px',fontSize:24}}>We ran into a temporary application error.</h1>
        <p style={{margin:'0 0 18px',fontSize:14,color:'#4B5563',lineHeight:1.5}}>Try reloading the page cleanly or return to the storefront home.</p>
        <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
          <button type="button" onClick={reset} style={{padding:'10px 16px',borderRadius:10,border:0,background:'#4F46E5',color:'#FFFFFF',fontWeight:650,cursor:'pointer'}}>
            Try again
          </button>
          <a href="/" style={{padding:'10px 16px',borderRadius:10,border:'1px solid #D1D5DB',background:'#FFFFFF',color:'#111827',fontWeight:650,textDecoration:'none'}}>
            Return home
          </a>
        </div>
      </main>
    </body>
  </html>;
}
