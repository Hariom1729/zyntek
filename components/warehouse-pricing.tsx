'use client';
import {useState} from 'react';
import Link from 'next/link';
import {Calculator,Percent,Plus,Save,Sparkles,Tag,Trash2} from 'lucide-react';
import {asDate,indiaDate,inr,iso,standardAddons,storageTypes,typeLabel,type Layout} from '@/lib/space-shared';
import type {adminWarehousePricing} from '@/lib/warehouse-spaces';
import {post,Status,useJob} from './interactive';
import {FieldHint,InfoTip} from './dashboard-clarity';

type PricingData=Awaited<ReturnType<typeof adminWarehousePricing>>;
type QuotePreview={lines:{label:string;amount:number}[];baseAmount:number;addonAmount:number;surchargeAmount:number;subtotal:number;discount:number;tax:number;total:number;amount:number;deposit:number;days:number;months:number};
const nextDay=(date:string,offset=1)=>iso(new Date(asDate(date).getTime()+offset*86400_000));

export function WarehousePricingManager({warehouse,initial}:{warehouse:string;initial:PricingData}) {
  const [facility,setFacility]=useState(initial.facility);
  const [seasonal,setSeasonal]=useState<Layout['seasonal']>(initial.draft.seasonal??[]);
  const [peakPeriods,setPeakPeriods]=useState<Layout['peakPeriods']>(initial.draft.peakPeriods??[]);
  const [zoneRules,setZoneRules]=useState<Layout['zoneRules']>(initial.draft.zoneRules??[]);
  const [typeRules,setTypeRules]=useState<Layout['typeRules']>(initial.draft.typeRules??[]);
  const [sizePricing,setSizePricing]=useState<Layout['sizePricing']>(initial.draft.sizePricing??{perSqFt:0,perCuFt:0});
  const [categoryFees,setCategoryFees]=useState<Layout['categoryFees']>(initial.draft.categoryFees??[]);
  const [weightFee,setWeightFee]=useState(initial.draft.weightFee??0);
  const [discount,setDiscount]=useState(initial.draft.discount??0);
  const [publishNow,setPublishNow]=useState(true);
  const job=useJob();

  // Simulator state
  const start0=nextDay(indiaDate(),1),end0=nextDay(start0,7);
  const [simStart,setSimStart]=useState(start0);
  const [simEnd,setSimEnd]=useState(end0);
  const [simBilling,setSimBilling]=useState<'daily'|'monthly'|'custom'>('daily');
  const [simCodes,setSimCodes]=useState<string[]>(initial.draft.units.slice(0,2).map(u=>u.code));
  const [simWeight,setSimWeight]=useState(0);
  const [simCategory,setSimCategory]=useState('');
  const [simCoupon,setSimCoupon]=useState('');
  const [simDeposit,setSimDeposit]=useState(false);
  const [simAddons,setSimAddons]=useState<string[]>([]);
  const [simQuote,setSimQuote]=useState<QuotePreview|null>(null);
  const simJob=useJob();

  const knownZones=[...new Set(initial.draft.units.map(u=>u.zone).filter(Boolean))];

  function populateStandardAddons() {
    const existing=new Set(facility.addons.map((a:{key:string})=>a.key));
    const source=initial.standardAddons?.length?initial.standardAddons:standardAddons;
    const missing=source.filter(a=>!existing.has(a.key)).map(a=>({key:a.key,title:a.title,price:a.price}));
    setFacility(f=>({...f,addons:[...f.addons,...missing]}));
  }

  async function savePricing() {
    await job.run(async()=>{
      const res=await post('warehouses/'+warehouse+'/pricing',{
        facility:{
          ...facility,
          tax:facility.tax===null||facility.tax===undefined?null:Number(facility.tax),
          handling:Number(facility.handling)||0,
          inboundRate:Number(facility.inboundRate)||0,
          skuRate:Number(facility.skuRate)||0,
          depositPercent:facility.depositPercent===null||facility.depositPercent===undefined?null:Number(facility.depositPercent),
          minDays:Number(facility.minDays)||1,
          maxDays:Number(facility.maxDays)||365,
          addons:facility.addons.filter((a:{key:string;title:string})=>a.key.trim()&&a.title.trim()).map((a:{key:string;title:string;price:number})=>({...a,price:Number(a.price)||0})),
        },
        rules:{seasonal,peakPeriods,zoneRules,typeRules,sizePricing,categoryFees,weightFee:Number(weightFee)||0,discount:Number(discount)||0},
        publish:publishNow,
      });
      return publishNow&&res.version?'Pricing rules saved and published as layout version '+res.version+'.':'Pricing rules saved to layout draft.';
    });
  }

  async function runSimulation() {
    await simJob.run(async()=>{
      const quote=await post('warehouses/'+warehouse+'/pricing/quote',{
        selection:{start:simStart,end:simEnd,billing:simBilling,codes:simCodes,count:0,weight:simWeight,category:simCategory},
        review:{addons:simAddons,coupon:simCoupon||undefined,deposit:simDeposit},
      });
      setSimQuote(quote);
    });
  }

  return <div className="warehouse-admin-page">
    <div className="panel layout-toolbar">
      <div><span className="kicker">Admin pricing engine</span><h2>{facility.title} · Pricing &amp; rules <InfoTip tipKey="admin.wh.pricingSim"/></h2><p>Control warehouse tax, deposit, add-on services, zone multipliers, unit type rates, size pricing, seasonal &amp; peak periods, category fees, and discounts.</p></div>
      <div className="actions">
        <label className="inline-label"><input type="checkbox" checked={publishNow} onChange={e=>setPublishNow(e.target.checked)}/> Publish to live map</label>
        <button type="button" className="button" disabled={job.busy} onClick={savePricing}><Save size={16}/> {job.busy?'Saving…':'Save pricing'}</button>
      </div>
    </div>
    <Status job={job}/>

    <div className="chart-grid">
      <section className="panel form">
        <h3>Warehouse base pricing &amp; limits</h3>
        <div className="split">
          <label>GST / Tax (% · blank inherits Global {initial.globalTaxPct}%)<input type="number" min="0" max="100" step="0.1" placeholder={`Global (${initial.globalTaxPct}%)`} value={facility.tax??''} onChange={e=>setFacility(f=>({...f,tax:e.target.value===''?null:Number(e.target.value)}))}/><FieldHint hintKey="gstRate"/></label>
          <label>Deposit percentage (% · blank inherits Global {initial.globalDepositPercent}%)<input type="number" min="1" max="100" placeholder={`Global (${initial.globalDepositPercent}%)`} value={facility.depositPercent??''} onChange={e=>setFacility(f=>({...f,depositPercent:e.target.value===''?null:Number(e.target.value)}))}/><FieldHint hintKey="depositPercent"/></label>
          <label>Base handling fee (₹)<input type="number" min="0" step="0.01" value={facility.handling} onChange={e=>setFacility(f=>({...f,handling:Number(e.target.value)}))}/></label>
          <label>Layout bulk discount (%)<input type="number" min="0" max="100" step="0.1" value={discount} onChange={e=>setDiscount(Number(e.target.value))}/></label>
          <label>Minimum booking days<input type="number" min="1" max="365" value={facility.minDays} onChange={e=>setFacility(f=>({...f,minDays:Number(e.target.value)}))}/></label>
          <label>Maximum booking days<input type="number" min="1" max="365" value={facility.maxDays} onChange={e=>setFacility(f=>({...f,maxDays:Number(e.target.value)}))}/></label>
          <label>Weight surcharge (₹ / kg)<input type="number" min="0" step="0.01" value={weightFee} onChange={e=>setWeightFee(Number(e.target.value))}/></label>
          <label>Inbound / SKU fee (₹)<input type="number" min="0" step="0.01" value={facility.inboundRate} onChange={e=>setFacility(f=>({...f,inboundRate:Number(e.target.value)}))}/></label>
        </div>
      </section>

      <section className="panel form">
        <h3>Size-based &amp; unit type pricing</h3>
        <div className="split">
          <label>Additional rate per sq ft (₹)<input type="number" min="0" step="0.01" value={sizePricing.perSqFt} onChange={e=>setSizePricing(s=>({...s,perSqFt:Number(e.target.value)}))}/></label>
          <label>Additional rate per cu ft (₹)<input type="number" min="0" step="0.01" value={sizePricing.perCuFt} onChange={e=>setSizePricing(s=>({...s,perCuFt:Number(e.target.value)}))}/></label>
        </div>
        <h4>Unit type defaults &amp; multipliers</h4>
        {typeRules.map((rule,idx)=><div key={idx} className="split" style={{alignItems:'end'}}>
          <label>Type<select value={rule.type} onChange={e=>setTypeRules(rows=>rows.map((r,i)=>i===idx?{...r,type:e.target.value as typeof storageTypes[number]}:r))}>
            {storageTypes.map(t=><option key={t} value={t}>{typeLabel[t]}</option>)}
          </select></label>
          <label>Daily (₹)<input type="number" min="0" step="0.01" value={rule.daily??''} placeholder="Unit default" onChange={e=>setTypeRules(rows=>rows.map((r,i)=>i===idx?{...r,daily:e.target.value===''?null:Number(e.target.value)}:r))}/></label>
          <label>Monthly (₹)<input type="number" min="0" step="0.01" value={rule.monthly??''} placeholder="Unit default" onChange={e=>setTypeRules(rows=>rows.map((r,i)=>i===idx?{...r,monthly:e.target.value===''?null:Number(e.target.value)}:r))}/></label>
          <label>Multiplier<input type="number" min="0.1" max="5" step="0.05" value={rule.multiplier} onChange={e=>setTypeRules(rows=>rows.map((r,i)=>i===idx?{...r,multiplier:Number(e.target.value)}:r))}/></label>
          <button type="button" className="button secondary small" aria-label="Remove type rule" onClick={()=>setTypeRules(rows=>rows.filter((_,i)=>i!==idx))}><Trash2 size={14}/></button>
        </div>)}
        <button type="button" className="button secondary small" onClick={()=>setTypeRules(rows=>[...rows,{type:'pallet',daily:null,monthly:null,multiplier:1}])}><Plus size={14}/> Add unit type rule</button>
      </section>

      <section className="panel form">
        <h3>Zone pricing rules</h3>
        <p className="muted">Apply rate multipliers or flat surcharges by warehouse zone.{knownZones.length?' Active zones: '+knownZones.join(', '):''}</p>
        {zoneRules.map((rule,idx)=><div key={idx} className="split" style={{alignItems:'end'}}>
          <label>Zone name<input value={rule.zone} placeholder="e.g. Zone A" onChange={e=>setZoneRules(rows=>rows.map((r,i)=>i===idx?{...r,zone:e.target.value}:r))}/></label>
          <label>Multiplier<input type="number" min="0.1" max="5" step="0.05" value={rule.multiplier} onChange={e=>setZoneRules(rows=>rows.map((r,i)=>i===idx?{...r,multiplier:Number(e.target.value)}:r))}/></label>
          <label>Flat surcharge (₹)<input type="number" min="0" step="0.01" value={rule.surcharge} onChange={e=>setZoneRules(rows=>rows.map((r,i)=>i===idx?{...r,surcharge:Number(e.target.value)}:r))}/></label>
          <button type="button" className="button secondary small" aria-label="Remove zone rule" onClick={()=>setZoneRules(rows=>rows.filter((_,i)=>i!==idx))}><Trash2 size={14}/></button>
        </div>)}
        <button type="button" className="button secondary small" onClick={()=>setZoneRules(rows=>[...rows,{zone:knownZones[0]??'Zone A',multiplier:1,surcharge:0}])}><Plus size={14}/> Add zone rule</button>

        <hr/>
        <h3>Product category surcharges</h3>
        {categoryFees.map((rule,idx)=><div key={idx} className="split" style={{alignItems:'end'}}>
          <label>Product category<input value={rule.category} placeholder="e.g. Fragile / Cold" onChange={e=>setCategoryFees(rows=>rows.map((r,i)=>i===idx?{...r,category:e.target.value}:r))}/></label>
          <label>Surcharge (₹)<input type="number" min="0" step="0.01" value={rule.fee} onChange={e=>setCategoryFees(rows=>rows.map((r,i)=>i===idx?{...r,fee:Number(e.target.value)}:r))}/></label>
          <button type="button" className="button secondary small" aria-label="Remove category fee" onClick={()=>setCategoryFees(rows=>rows.filter((_,i)=>i!==idx))}><Trash2 size={14}/></button>
        </div>)}
        <button type="button" className="button secondary small" onClick={()=>setCategoryFees(rows=>[...rows,{category:'Electronics',fee:100}])}><Plus size={14}/> Add category fee</button>
      </section>

      <section className="panel form">
        <h3>Seasonal &amp; peak period pricing</h3>
        <h4>Seasonal pricing windows</h4>
        {seasonal.map((rule,idx)=><div key={idx} className="split" style={{alignItems:'end'}}>
          <label>Label<input value={rule.label} onChange={e=>setSeasonal(rows=>rows.map((r,i)=>i===idx?{...r,label:e.target.value}:r))}/></label>
          <label>Start<input type="date" value={rule.start} onChange={e=>setSeasonal(rows=>rows.map((r,i)=>i===idx?{...r,start:e.target.value}:r))}/></label>
          <label>End<input type="date" value={rule.end} onChange={e=>setSeasonal(rows=>rows.map((r,i)=>i===idx?{...r,end:e.target.value}:r))}/></label>
          <label>Multiplier<input type="number" min="0.1" max="5" step="0.05" value={rule.multiplier} onChange={e=>setSeasonal(rows=>rows.map((r,i)=>i===idx?{...r,multiplier:Number(e.target.value)}:r))}/></label>
          <button type="button" className="button secondary small" aria-label="Remove seasonal rule" onClick={()=>setSeasonal(rows=>rows.filter((_,i)=>i!==idx))}><Trash2 size={14}/></button>
        </div>)}
        <button type="button" className="button secondary small" onClick={()=>setSeasonal(rows=>[...rows,{label:'Festive season',start:start0,end:nextDay(start0,30),multiplier:1.15}])}><Plus size={14}/> Add seasonal window</button>

        <hr/>
        <h4>Peak period surge windows</h4>
        {peakPeriods.map((rule,idx)=><div key={idx} className="split" style={{alignItems:'end'}}>
          <label>Label<input value={rule.label} onChange={e=>setPeakPeriods(rows=>rows.map((r,i)=>i===idx?{...r,label:e.target.value}:r))}/></label>
          <label>Start<input type="date" value={rule.start} onChange={e=>setPeakPeriods(rows=>rows.map((r,i)=>i===idx?{...r,start:e.target.value}:r))}/></label>
          <label>End<input type="date" value={rule.end} onChange={e=>setPeakPeriods(rows=>rows.map((r,i)=>i===idx?{...r,end:e.target.value}:r))}/></label>
          <label>Multiplier<input type="number" min="0.1" max="5" step="0.05" value={rule.multiplier} onChange={e=>setPeakPeriods(rows=>rows.map((r,i)=>i===idx?{...r,multiplier:Number(e.target.value)}:r))}/></label>
          <button type="button" className="button secondary small" aria-label="Remove peak period" onClick={()=>setPeakPeriods(rows=>rows.filter((_,i)=>i!==idx))}><Trash2 size={14}/></button>
        </div>)}
        <button type="button" className="button secondary small" onClick={()=>setPeakPeriods(rows=>[...rows,{label:'Peak dispatch week',start:start0,end:nextDay(start0,7),multiplier:1.25}])}><Plus size={14}/> Add peak period</button>
      </section>
    </div>

    <section className="panel form">
      <div className="space-date-heading">
        <div><h3>Add-on services</h3><p className="muted">Configure optional fulfillment services customers can select at checkout.</p></div>
        <div className="actions">
          <button type="button" className="button secondary small" onClick={populateStandardAddons}><Sparkles size={14}/> Load 10 standard add-ons</button>
          <button type="button" className="button secondary small" onClick={()=>setFacility(f=>({...f,addons:[...f.addons,{key:'custom-addon-'+(f.addons.length+1),title:'Custom service',price:100}]}))}><Plus size={14}/> Add add-on</button>
        </div>
      </div>
      {facility.addons.map((addon:{key:string;title:string;price:number},idx:number)=><div key={idx} className="split" style={{alignItems:'end'}}>
        <label>Key<input value={addon.key} onChange={e=>setFacility(f=>({...f,addons:f.addons.map((a:{key:string;title:string;price:number},i:number)=>i===idx?{...a,key:e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'-')}:a)}))}/></label>
        <label>Service title<input value={addon.title} onChange={e=>setFacility(f=>({...f,addons:f.addons.map((a:{key:string;title:string;price:number},i:number)=>i===idx?{...a,title:e.target.value}:a)}))}/></label>
        <label>Price (₹)<input type="number" min="0" step="0.01" value={addon.price} onChange={e=>setFacility(f=>({...f,addons:f.addons.map((a:{key:string;title:string;price:number},i:number)=>i===idx?{...a,price:Number(e.target.value)}:a)}))}/></label>
        <button type="button" className="button secondary small" aria-label={'Remove '+addon.title} onClick={()=>setFacility(f=>({...f,addons:f.addons.filter((_:unknown,i:number)=>i!==idx)}))}><Trash2 size={14}/></button>
      </div>)}
    </section>

    <div className="chart-grid">
      <section className="panel form">
        <div className="space-date-heading"><div><h3><Tag size={16}/> Applicable coupons</h3><p className="muted">Manage discount codes for warehouse bookings.</p></div><Link href="/admin/coupons" className="button secondary small">Manage coupons</Link></div>
        {initial.coupons.length?<div className="table-wrap"><table><thead><tr><th>Code</th><th>Discount</th><th>Min order</th><th>Status</th></tr></thead><tbody>
          {initial.coupons.map(c=><tr key={c.key}><td><strong>{c.key}</strong></td><td>{c.type==='percent'?c.value+'%':'₹'+c.value}</td><td>₹{c.minimum}</td><td>{c.published?'Active':'Draft'}</td></tr>)}
        </tbody></table></div>:<p className="muted">No booking coupons created yet.</p>}
      </section>

      <section className="panel form">
        <h3><Calculator size={16}/> Live pricing simulator <InfoTip tipKey="admin.wh.pricingSim"/></h3>
        <p className="muted">Test the published pricing rules with sample positions, dates, weight, category, and add-ons.</p>
        <div className="split">
          <label>Start<input type="date" value={simStart} onChange={e=>setSimStart(e.target.value)}/></label>
          <label>End<input type="date" value={simEnd} onChange={e=>setSimEnd(e.target.value)}/></label>
          <label>Billing<select value={simBilling} onChange={e=>setSimBilling(e.target.value as 'daily'|'monthly'|'custom')}><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="custom">Custom</option></select></label>
          <label>Positions<select multiple value={simCodes} onChange={e=>setSimCodes([...e.target.selectedOptions].map(o=>o.value))}>{initial.draft.units.map(u=><option key={u.code} value={u.code}>{u.code} ({typeLabel[u.type]})</option>)}</select></label>
          <label>Weight (kg)<input type="number" min="0" value={simWeight} onChange={e=>setSimWeight(Number(e.target.value))}/></label>
          <label>Category<input value={simCategory} onChange={e=>setSimCategory(e.target.value)} placeholder="e.g. Electronics"/></label>
          <label>Coupon<input value={simCoupon} onChange={e=>setSimCoupon(e.target.value)} placeholder="Optional code"/></label>
          <label className="inline-label"><input type="checkbox" checked={simDeposit} onChange={e=>setSimDeposit(e.target.checked)}/> Test {facility.depositPercent??initial.globalDepositPercent}% deposit</label>
        </div>
        {facility.addons.length>0&&<div className="booking-addons">{facility.addons.map((a:{key:string;title:string})=><label key={a.key} className="inline-label"><input type="checkbox" checked={simAddons.includes(a.key)} onChange={e=>setSimAddons(rows=>e.target.checked?[...rows,a.key]:rows.filter(x=>x!==a.key))}/>{a.title}</label>)}</div>}
        <button type="button" className="button secondary" disabled={simJob.busy||!simCodes.length} onClick={runSimulation}><Percent size={15}/> Calculate live quote</button>
        <Status job={simJob}/>
        {simQuote&&<dl className="space-review-list">
          {simQuote.lines.map((l,i)=><div key={i}><dt>{l.label}</dt><dd>{inr(l.amount)}</dd></div>)}
          <div><dt>Discount</dt><dd>−{inr(simQuote.discount)}</dd></div>
          <div><dt>Tax</dt><dd>{inr(simQuote.tax)}</dd></div>
          <div className="space-total"><dt>Total ({simQuote.days} days / {simQuote.months} mo)</dt><dd>{inr(simQuote.total)}</dd></div>
          {simQuote.deposit>0&&<div><dt>Deposit payable now</dt><dd>{inr(simQuote.amount)}</dd></div>}
        </dl>}
      </section>
    </div>
  </div>;
}
