'use client';
import {useEffect,useState} from 'react';
import {asDate,indiaDate,iso} from '@shared/space-utils';
import {RollingNumber} from './motion-primitives';

const nextDayISO=(days=1)=>iso(new Date(asDate(indiaDate()).getTime()+days*86400_000));

export function LiveCapacityBar({
  warehouse,
  start,
  end,
  compact=false,
}:{
  warehouse:string;
  start?:string;
  end?:string;
  compact?:boolean;
}) {
  const [counts,setCounts]=useState<{available:number;total:number;closed:boolean}|null>(null);
  const effStart=start||nextDayISO(1);
  const effEnd=end&&end>effStart?end:nextDayISO(31);

  useEffect(()=>{
    if(!warehouse)return;
    const ctrl=new AbortController();
    fetch(`/api/warehouses/${encodeURIComponent(warehouse)}/availability?${new URLSearchParams({start:effStart,end:effEnd})}`,{
      cache:'no-store',
      signal:ctrl.signal,
    })
      .then(r=>r.ok?r.json():null)
      .then(data=>{
        if(!data?.states||ctrl.signal.aborted)return;
        const vals=Object.values(data.states as Record<string,string>);
        const total=vals.filter(s=>s!=='maintenance').length;
        const available=vals.filter(s=>s==='available').length;
        setCounts({available,total,closed:Boolean(data.closed)});
      })
      .catch(()=>{});
    return()=>ctrl.abort();
  },[warehouse,effStart,effEnd]);

  if(!counts||counts.total<=0)return null;
  const pct=Math.max(0,Math.min(100,Math.round((counts.available/counts.total)*100)));

  return <div className={'live-capacity-bar'+(compact?' is-compact':'')} role="status" aria-label={`${counts.available} of ${counts.total} bays available`}>
    <div className="live-capacity-head">
      <span className="live-pulse-label">
        <i className="live-pulse-dot" aria-hidden="true"/>
        {counts.closed
          ?'Closed on selected dates'
          :<><RollingNumber value={counts.available}/> of <RollingNumber value={counts.total}/> bays available</>}
      </span>
      <span className="live-capacity-pct"><RollingNumber value={pct} suffix="%"/> free</span>
    </div>
    <div className="live-capacity-track" aria-hidden="true">
      <span style={{width:pct+'%'}}/>
    </div>
  </div>;
}
