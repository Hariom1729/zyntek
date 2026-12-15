'use client';

import {useEffect} from 'react';
import {RouteErrorBoundary} from '@frontend/components/route-boundaries';

export default function ErrorPage({error,reset}:{error:Error&{digest?:string};reset:()=>void}) {
  useEffect(()=>{
    void fetch('/api/client-error',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        message:error?.message||'Route boundary error',
        digest:error?.digest,
        path:typeof window!=='undefined'?window.location.pathname:undefined,
        stack:error?.stack?.slice(0,1200),
      }),
    }).catch(()=>{});
  },[error]);

  return <RouteErrorBoundary reset={reset}/>;
}
