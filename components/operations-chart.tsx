'use client';

import {useId} from 'react';
import {Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {useReducedMotion} from 'framer-motion';
import {money} from './interactive';

const compact=(value:number)=>new Intl.NumberFormat('en-IN',{notation:'compact'}).format(value);
function shortDate(day:string) {return new Intl.DateTimeFormat('en-IN',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));}

/** Dynamically loaded Recharts area chart kept isolated from public storefront chunks. */
export function OperationsAreaChart({data,currency=false,label,compactOnly=false}:{data:{date:string;value:number}[];currency?:boolean;label:string;compactOnly?:boolean}) {
  const id=useId().replaceAll(':','');
  const reduce=useReducedMotion();
  const value=(amount:number)=>currency?money(amount):amount.toLocaleString('en-IN');
  return <div className={'analytic-chart'+(compactOnly?' compact':'')} role="img" aria-label={label+': '+data.filter(row=>row.value!==0).map(row=>shortDate(row.date)+' '+value(row.value)).slice(-15).join(', ')}>
    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
      <AreaChart data={data} margin={{top:9,bottom:0,left:compactOnly?0:8,right:8}}>
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--ops-chart-fill)" stopOpacity={.25}/><stop offset="100%" stopColor="var(--ops-chart-fill)" stopOpacity={0}/></linearGradient></defs>
        {!compactOnly&&<><CartesianGrid vertical={false} stroke="var(--ops-border,#E5E3DD)" strokeDasharray="3 5"/>
          <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} tick={{fill:'var(--ops-quiet,#737373)',fontSize:10}} minTickGap={20}/>
          <YAxis width={29} tickFormatter={compact} tickLine={false} axisLine={false} tick={{fill:'var(--ops-quiet,#737373)',fontSize:10}}/></>}
        <Tooltip labelFormatter={date=>shortDate(String(date))} formatter={raw=>[value(Number(raw)),label]} cursor={{stroke:'var(--ops-control-edge)',strokeDasharray:'3 4'}}
          contentStyle={{background:'var(--ops-card)',color:'var(--ops-fg)',border:'1px solid var(--ops-control-edge)',
            boxShadow:'var(--dropdown-shadow)',borderRadius:4,fontSize:12,padding:'8px 11px',fontVariantNumeric:'tabular-nums'}}
          labelStyle={{color:'var(--ops-quiet)',fontSize:11}} itemStyle={{color:'var(--ops-fg)',fontWeight:700}}/>
        <Area type="monotone" dataKey="value" stroke="var(--ops-chart-stroke)" strokeWidth={2.15} fill={'url(#'+id+')'} isAnimationActive={!reduce} animationDuration={420}/>
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}
