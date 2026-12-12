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
    <body style={{margin:0,fontFamily:'Inter,system-ui,-apple-system,sans-serif',background:'#FAFAF7',color:'#262626',minHeight:'100vh',display:'grid',placeItems:'center',padding:24}}>
      <main style={{maxWidth:520,width:'100%',background:'#FFFFFF',border:'1px solid #E5E3DD',borderRadius:3,padding:'28px 24px',boxShadow:'0 4px 12px rgba(0,0,0,0.04)'}}>
        <p style={{margin:'0 0 6px',fontSize:12,fontWeight:600,letterSpacing:'0.08em',textTransform:'uppercase',color:'#806022'}}>ZYNTEK Recovery</p>
        <h1 style={{margin:'0 0 10px',fontSize:24,letterSpacing:'-0.035em',color:'#262626'}}>We ran into a temporary application error.</h1>
        <p style={{margin:'0 0 18px',fontSize:14,color:'#525252',lineHeight:1.6}}>Try reloading the page cleanly or return to the storefront home.</p>
        <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
          <button type="button" onClick={reset} style={{padding:'10px 16px',borderRadius:4,border:'1px solid #C5A059',background:'#C5A059',color:'#171717',fontWeight:600,cursor:'pointer'}}>
            Try again
          </button>
          <a href="/" style={{padding:'10px 16px',borderRadius:4,border:'1px solid #262626',background:'#FFFFFF',color:'#262626',fontWeight:600,textDecoration:'none'}}>
            Return home
          </a>
        </div>
      </main>
    </body>
  </html>;
}
