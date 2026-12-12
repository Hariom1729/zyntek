'use client';

import {useMemo,useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight,Calculator,Check,Plus,Save,Search,Sparkles,Trash2,Warehouse} from 'lucide-react';
import type {WarehouseControlFacility} from '@/lib/control-center';
import {calculateWarehousePreview,rupees,standardAddons,typeLabel} from '@/lib/space-shared';
import {post,Status,useJob} from './interactive';
import {FieldHint,InfoTip} from './dashboard-clarity';

type UnitPatch={
  daily?:number|null;
  monthly?:number;
  capacity?:number;
  state?:'open'|'unavailable'|'maintenance'|'reserved';
};

export function WarehouseControlManager({
  initialWarehouses,
  globalTaxPct=18,
  globalDepositPercent=30,
  standardAddonsList,
  canEdit,
  onMutated,
}:{
  initialWarehouses:WarehouseControlFacility[];
  globalTaxPct?:number;
  globalDepositPercent?:number;
  standardAddonsList?:readonly {key:string;title:string;price:number}[];
  canEdit:boolean;
  onMutated:()=>void;
}) {
  const [facilities,setFacilities]=useState<WarehouseControlFacility[]>(initialWarehouses);
  const [selectedKey,setSelectedKey]=useState(initialWarehouses[0]?.key??'');
  const activeFacility=facilities.find(f=>f.key===selectedKey)??facilities[0];

  const [tax,setTax]=useState<number|null>(activeFacility?.tax??null);
  const [depositPercent,setDepositPercent]=useState<number|null>(activeFacility?.depositPercent??null);
  const [handling,setHandling]=useState(activeFacility?.handling??0);
  const [inboundRate,setInboundRate]=useState(activeFacility?.inboundRate??0);
  const [discountPct,setDiscountPct]=useState(activeFacility?.discount??0);
  const [addons,setAddons]=useState<{key:string;title:string;price:number}[]>(activeFacility?.addons??[]);

  const [unitDrafts,setUnitDrafts]=useState<Record<string,UnitPatch>>({});
  const [zoneFilter,setZoneFilter]=useState('');
  const [typeFilter,setTypeFilter]=useState('');
  const [stateFilter,setStateFilter]=useState('');
  const [unitSearch,setUnitSearch]=useState('');
  const [savedUnit,setSavedUnit]=useState('');

  // Live Preview Calculator state
  const [calcCode,setCalcCode]=useState(activeFacility?.units[0]?.code??'');
  const [calcBilling,setCalcBilling]=useState<'daily'|'weekly'|'monthly'>('daily');
  const [calcDuration,setCalcDuration]=useState(7);
  const [calcUnitCount,setCalcUnitCount]=useState(1);
  const [calcAddons,setCalcAddons]=useState<string[]>([]);
  const [calcDepositOnly,setCalcDepositOnly]=useState(false);

  const facilityJob=useJob();
  const unitJob=useJob();

  function selectFacility(key:string) {
    const next=facilities.find(f=>f.key===key);
    if(!next)return;
    setSelectedKey(key);
    setTax(next.tax??null);
    setDepositPercent(next.depositPercent??null);
    setHandling(next.handling);
    setInboundRate(next.inboundRate);
    setDiscountPct(next.discount);
    setAddons(next.addons);
    setUnitDrafts({});
    setZoneFilter('');
    setTypeFilter('');
    setStateFilter('');
    setUnitSearch('');
    setCalcCode(next.units[0]?.code??'');
  }

  const zones=useMemo(()=>[...new Set((activeFacility?.units??[]).map(u=>u.zone).filter(Boolean))],[activeFacility]);
  const types=useMemo(()=>[...new Set((activeFacility?.units??[]).map(u=>u.type))],[activeFacility]);

  const effectiveUnit=(u:WarehouseControlFacility['units'][number])=>({...u,...(unitDrafts[u.code]??{})});

  const filteredUnits=useMemo(()=>{
    if(!activeFacility)return [];
    const q=unitSearch.trim().toLowerCase();
    return activeFacility.units.filter(raw=>{
      const u=effectiveUnit(raw);
      const matchesQ=!q||[u.code,u.zone,u.rack??''].join(' ').toLowerCase().includes(q);
      const matchesZ=!zoneFilter||u.zone===zoneFilter;
      const matchesT=!typeFilter||u.type===typeFilter;
      const matchesS=!stateFilter||u.state===stateFilter;
      return matchesQ&&matchesZ&&matchesT&&matchesS;
    });
  },[activeFacility,unitDrafts,unitSearch,zoneFilter,typeFilter,stateFilter]);

  function setUnitField(code:string,patch:UnitPatch) {
    setUnitDrafts(prev=>({...prev,[code]:{...(prev[code]??{}),...patch}}));
    if(savedUnit===code)setSavedUnit('');
  }

  async function saveFacilityPricing() {
    if(!activeFacility||!canEdit)return;
    await facilityJob.run(async()=>{
      const cleanAddons=addons.filter(a=>a.key.trim()&&a.title.trim()).map(a=>({
        key:a.key.trim().toLowerCase().replace(/[^a-z0-9-]/g,'-'),
        title:a.title.trim(),
        price:Number(a.price)||0,
      }));
      const cleanTax=tax===null?null:Math.max(0,Math.min(100,Number(tax)||0));
      const cleanDep=depositPercent===null?null:Math.max(1,Math.min(100,Number(depositPercent)||globalDepositPercent));
      if(activeFacility.hasLayout){
        const pricingRes=await post('warehouses/'+activeFacility.key+'/pricing',{
          facility:{
            title:activeFacility.title,
            tax:cleanTax,
            handling:Number(handling)||0,
            inboundRate:Number(inboundRate)||0,
            skuRate:activeFacility.skuRate??0,
            depositPercent:cleanDep,
            minDays:activeFacility.minDays??1,
            maxDays:activeFacility.maxDays??365,
            addons:cleanAddons,
          },
          rules:{
            ...activeFacility.rules,
            discount:Number(discountPct)||0,
          },
          publish:true,
        });
        setFacilities(list=>list.map(f=>f.key===activeFacility.key?{
          ...f,tax:cleanTax,effectiveTax:cleanTax??globalTaxPct,depositPercent:cleanDep,effectiveDepositPercent:cleanDep??globalDepositPercent,handling:Number(handling)||0,
          inboundRate:Number(inboundRate)||0,discount:Number(discountPct)||0,addons:cleanAddons,version:pricingRes.version??f.version,
        }:f));
      } else {
        await post('admin/warehouse',{
          key:activeFacility.key,
          patch:true,
          data:{
            tax:cleanTax,
            handling:Number(handling)||0,
            inboundRate:Number(inboundRate)||0,
            depositPercent:cleanDep,
            addons:cleanAddons,
          },
        });
        setFacilities(list=>list.map(f=>f.key===activeFacility.key?{
          ...f,tax:cleanTax,effectiveTax:cleanTax??globalTaxPct,depositPercent:cleanDep,effectiveDepositPercent:cleanDep??globalDepositPercent,handling:Number(handling)||0,
          inboundRate:Number(inboundRate)||0,addons:cleanAddons,
        }:f));
      }
      onMutated();
      return `Saved pricing rules and add-ons for ${activeFacility.title}.`;
    });
  }

  async function saveUnits(codes:string[]) {
    if(!activeFacility||!canEdit||!codes.length)return;
    const updates=codes.map(code=>({code,...unitDrafts[code]}));
    await unitJob.run(async()=>{
      const res=await post('warehouses/'+activeFacility.key+'/units',{updates,publish:true});
      setFacilities(list=>list.map(f=>{
        if(f.key!==activeFacility.key)return f;
        const unitMap=new Map<string,any>((res.draft?.units??[]).map((u:any)=>[u.code,u]));
        return {
          ...f,
          version:res.version??f.version,
          units:f.units.map(u=>{
            const updated=unitMap.get(u.code);
            return updated?{...u,...updated,liveStatus:updated.state!=='open'?updated.state:u.liveStatus}:u;
          }),
        };
      }));
      setUnitDrafts(prev=>{
        const next={...prev};
        for(const c of codes)delete next[c];
        return next;
      });
      if(codes.length===1)setSavedUnit(codes[0]);
      onMutated();
      return res.summary||'Updated warehouse unit pricing & availability.';
    });
  }

  function loadRecommendedAddons() {
    const dynamicSource=standardAddonsList&&standardAddonsList.length?standardAddonsList:standardAddons;
    const presets=dynamicSource.map(a=>({key:a.key,title:a.title,price:a.price}));
    const seen=new Set(addons.map(a=>a.key));
    const added=presets.filter(a=>!seen.has(a.key));
    setAddons(prev=>[...prev,...added.slice(0,5)]);
  }

  if(!activeFacility)return <section className="panel cc-card"><p className="muted">No warehouse facilities configured yet.</p></section>;

  const modifiedCodes=Object.keys(unitDrafts);
  const occupiedCount=activeFacility.units.filter(u=>u.liveStatus==='occupied'||u.liveStatus==='held').length;
  const totalStored=activeFacility.units.reduce((sum,u)=>sum+u.storedQty,0);

  const previewUnitRaw=activeFacility.units.find(u=>u.code===calcCode)??activeFacility.units[0];
  const previewUnit=previewUnitRaw?effectiveUnit(previewUnitRaw):null;
  const selectedAddonTotal=addons.filter(a=>calcAddons.includes(a.key)).reduce((sum,a)=>sum+(Number(a.price)||0),0);
  const calcResult=calculateWarehousePreview({
    dailyRate:Number(previewUnit?.daily??0),
    monthlyRate:Number(previewUnit?.monthly??0),
    billing:calcBilling,
    duration:calcDuration,
    unitCount:calcUnitCount,
    addonsTotal:selectedAddonTotal,
    handling:Number(handling)||0,
    discountPercent:Number(discountPct)||0,
    taxPercent:Number(previewUnit?.tax??tax??globalTaxPct),
    depositPercent:calcDepositOnly?Number(depositPercent??globalDepositPercent):100,
  });

  return <section className="cc-section">
    <div className="panel cc-facility-bar">
      <div className="cc-facility-select">
        <label>
          <span>Warehouse Facility</span>
          <select value={activeFacility.key} onChange={e=>selectFacility(e.target.value)}>
            {facilities.map(f=><option key={f.key} value={f.key}>{f.title} ({f.units.length} units)</option>)}
          </select>
        </label>
        <div className="cc-kpi-pills">
          <span><Warehouse size={13}/> {activeFacility.units.length} Positions</span>
          <span>Occupied / Held: {occupiedCount}</span>
          <span>Stored Inventory: {totalStored} units</span>
          <span>GST: {tax}%</span>
          <span>Deposit: {depositPercent}%</span>
        </div>
      </div>
      <div className="actions">
        <a className="button secondary small" href={'/warehouse-booking/'+activeFacility.key+'/map'} target="_blank" rel="noopener noreferrer">
          View Live 3D Map <ArrowUpRight size={14}/>
        </a>
        <Link className="button secondary small" href={'/admin/warehouses/'+activeFacility.key+'/pricing'}>
          Advanced Pricing Rules <ArrowUpRight size={14}/>
        </Link>
      </div>
    </div>

    <div className="cc-two-col">
      <div className="panel cc-card form">
        <div className="cc-card-head">
          <div>
            <h3>Facility Rates, GST, Deposit &amp; Add-Ons <InfoTip tipKey="admin.cc.liveEdit"/></h3>
            <small>Changes save to both warehouse defaults and published checkout rules.</small>
          </div>
          {canEdit&&<button type="button" className="button small" disabled={facilityJob.busy} onClick={()=>void saveFacilityPricing()}>
            <Save size={14}/> {facilityJob.busy?'Saving…':'Save facility pricing'}
          </button>}
        </div>
        <Status job={facilityJob}/>

        <div className="split">
          <label>GST Rate (% · blank inherits Global {globalTaxPct}%)<input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums" placeholder={`Global (${globalTaxPct}%)`} value={tax??''} onChange={e=>setTax(e.target.value===''?null:Number(e.target.value))}/><FieldHint hintKey="gstRate"/></label>
          <label>Security Deposit (% · blank inherits Global {globalDepositPercent}%)<input type="number" min="1" max="100" step="1" disabled={!canEdit} className="tabular-nums" placeholder={`Global (${globalDepositPercent}%)`} value={depositPercent??''} onChange={e=>setDepositPercent(e.target.value===''?null:Number(e.target.value))}/><FieldHint hintKey="depositPercent"/></label>
          <label>Base Handling Fee (₹)<input type="number" min="0" step="0.01" disabled={!canEdit} value={handling} onChange={e=>setHandling(Number(e.target.value))}/></label>
          <label>Inbound / SKU Rate (₹)<input type="number" min="0" step="0.01" disabled={!canEdit} value={inboundRate} onChange={e=>setInboundRate(Number(e.target.value))}/></label>
          <label>Bulk Discount (%)<input type="number" min="0" max="100" step="0.1" disabled={!canEdit} value={discountPct} onChange={e=>setDiscountPct(Number(e.target.value))}/></label>
        </div>

        <div className="cc-subpanel">
          <div className="cc-subpanel-head">
            <strong>Optional Add-On Service Fees</strong>
            {canEdit&&<div className="actions">
              <button type="button" className="button secondary small" onClick={loadRecommendedAddons}><Sparkles size={13}/> Quick-fill add-ons</button>
              <button type="button" className="button secondary small" onClick={()=>setAddons(prev=>[...prev,{key:'service-'+(prev.length+1),title:'Custom Handling',price:150}])}><Plus size={13}/> Add service</button>
            </div>}
          </div>
          {addons.length===0?<p className="muted">No optional add-on fees configured for this warehouse.</p>:
            <div className="cc-variant-list">
              {addons.map((a,idx)=><div key={idx} className="cc-addon-row">
                <label>Service Name<input disabled={!canEdit} value={a.title} onChange={e=>setAddons(rows=>rows.map((r,i)=>i===idx?{...r,title:e.target.value}:r))}/></label>
                <label>Fee (₹)<input type="number" min="0" step="0.01" disabled={!canEdit} value={a.price} onChange={e=>setAddons(rows=>rows.map((r,i)=>i===idx?{...r,price:Number(e.target.value)}:r))}/></label>
                {canEdit&&<button type="button" className="button secondary small" aria-label={`Remove ${a.title}`}
                  onClick={()=>setAddons(rows=>rows.filter((_,i)=>i!==idx))}><Trash2 size={14}/></button>}
              </div>)}
            </div>}
        </div>
      </div>

      <aside className="panel cc-card cc-calc-box">
        <div className="cc-card-head">
          <div>
            <h3><Calculator size={16}/> Live Price Calculator Preview <InfoTip tipKey="admin.wh.pricingSim"/></h3>
            <small>Exact customer subtotal, deposit, GST, and grand total preview.</small>
          </div>
        </div>
        <div className="form">
          <div className="split">
            <label>Sample Unit
              <select value={calcCode} onChange={e=>setCalcCode(e.target.value)}>
                {activeFacility.units.map(u=><option key={u.code} value={u.code}>{u.code} · {typeLabel[u.type]} ({u.zone||'Main'})</option>)}
              </select>
            </label>
            <label>Billing Period
              <select value={calcBilling} onChange={e=>setCalcBilling(e.target.value as 'daily'|'weekly'|'monthly')}>
                <option value="daily">Daily rate</option>
                <option value="weekly">Weekly estimate</option>
                <option value="monthly">Monthly rate</option>
              </select>
            </label>
            <label>Duration ({calcBilling==='monthly'?'months':calcBilling==='weekly'?'weeks':'days'})
              <input type="number" min="1" max="365" value={calcDuration} onChange={e=>setCalcDuration(Math.max(1,Number(e.target.value)||1))}/>
            </label>
            <label>Positions Count
              <input type="number" min="1" max="50" value={calcUnitCount} onChange={e=>setCalcUnitCount(Math.max(1,Number(e.target.value)||1))}/>
            </label>
          </div>
          {addons.length>0&&<div className="cc-toggle-row">
            {addons.slice(0,6).map(a=><label key={a.key} className="inline-label">
              <input type="checkbox" checked={calcAddons.includes(a.key)}
                onChange={e=>setCalcAddons(list=>e.target.checked?[...list,a.key]:list.filter(k=>k!==a.key))}/>
              {a.title} ({rupees(a.price)})
            </label>)}
          </div>}
          <label className="inline-label">
            <input type="checkbox" checked={calcDepositOnly} onChange={e=>setCalcDepositOnly(e.target.checked)}/>
            Preview {depositPercent}% deposit split
          </label>
        </div>

        <dl className="cc-calc-breakdown">
          <div><dt>Period ({calcResult.billingLabel})</dt><dd>{rupees(calcResult.baseAmount)}</dd></div>
          <div><dt>Selected Add-ons</dt><dd>{rupees(calcResult.addonAmount)}</dd></div>
          <div><dt>Base Handling</dt><dd>{rupees(calcResult.handling)}</dd></div>
          {calcResult.discountAmount>0&&<div><dt>Bulk Discount ({discountPct}%)</dt><dd>−{rupees(calcResult.discountAmount)}</dd></div>}
          <div><dt>Subtotal</dt><dd>{rupees(calcResult.subtotal)}</dd></div>
          <div><dt>GST ({previewUnit?.tax??tax}%)</dt><dd>{rupees(calcResult.taxAmount)}</dd></div>
          <div className="cc-calc-total"><dt>Customer Grand Total</dt><dd>{rupees(calcResult.total)}</dd></div>
          {calcDepositOnly&&<div><dt>Payable Now ({depositPercent}% Deposit)</dt><dd>{rupees(calcResult.depositAmount)}</dd></div>}
        </dl>
      </aside>
    </div>

    <div className="panel cc-card">
      <div className="cc-toolbar">
        <label className="cc-search-box">
          <Search size={15} aria-hidden="true"/>
          <input value={unitSearch} onChange={e=>setUnitSearch(e.target.value)} placeholder="Search unit code, zone or rack…"/>
        </label>
        <label>
          <span>Zone</span>
          <select value={zoneFilter} onChange={e=>setZoneFilter(e.target.value)}>
            <option value="">All zones</option>
            {zones.map(z=><option key={z} value={z}>{z}</option>)}
          </select>
        </label>
        <label>
          <span>Type</span>
          <select value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}>
            <option value="">All types</option>
            {types.map(t=><option key={t} value={t}>{typeLabel[t]}</option>)}
          </select>
        </label>
        <label>
          <span>Override State</span>
          <select value={stateFilter} onChange={e=>setStateFilter(e.target.value)}>
            <option value="">All states</option>
            <option value="open">Open / Available</option>
            <option value="maintenance">Maintenance</option>
            <option value="reserved">Admin Reserved</option>
            <option value="unavailable">Unavailable</option>
          </select>
        </label>
        {modifiedCodes.length>0&&canEdit&&<button type="button" className="button small" disabled={unitJob.busy} onClick={()=>void saveUnits(modifiedCodes)}>
          <Save size={14}/> Save all {modifiedCodes.length} modified
        </button>}
      </div>

      <Status job={unitJob}/>

      <div className="table-wrap" tabIndex={0} role="region" aria-label="Warehouse storage units inline pricing and state table">
        <table className="cc-table">
          <thead>
            <tr>
              <th>Unit Code</th>
              <th>Zone &amp; Type</th>
              <th>Occupancy &amp; Stock</th>
              <th>Daily Rate (₹)</th>
              <th>Monthly Rate (₹)</th>
              <th>Capacity Units</th>
              <th>State Override</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredUnits.map(raw=>{
              const u=effectiveUnit(raw);
              const dirty=!!unitDrafts[raw.code]&&Object.keys(unitDrafts[raw.code]).length>0;
              return <tr key={raw.code} className={dirty?'is-dirty':''}>
                <td><strong>{u.code}</strong><small className="cc-slug">{u.width}×{u.length}×{u.height} ft</small></td>
                <td><span>{u.zone||'Main Zone'}</span><small className="cc-slug">{typeLabel[u.type]}</small></td>
                <td>
                  <span data-status={u.liveStatus} className="status">{u.liveStatus}</span>
                  <small className="cc-slug">{u.storedQty} stored / {u.capacity} cap</small>
                </td>
                <td>
                  <input className="cc-inline-num" type="number" min="0" step="0.01" disabled={!canEdit}
                    value={u.daily??''} placeholder="Auto" aria-label={`Daily rate for ${u.code}`}
                    onChange={e=>setUnitField(raw.code,{daily:e.target.value===''?null:Number(e.target.value)})}/>
                </td>
                <td>
                  <input className="cc-inline-num" type="number" min="0" step="0.01" disabled={!canEdit}
                    value={u.monthly} aria-label={`Monthly rate for ${u.code}`}
                    onChange={e=>setUnitField(raw.code,{monthly:Number(e.target.value)})}/>
                </td>
                <td>
                  <input className="cc-inline-num is-narrow" type="number" min="1" step="1" disabled={!canEdit}
                    value={u.capacity} aria-label={`Capacity for ${u.code}`}
                    onChange={e=>setUnitField(raw.code,{capacity:Math.max(1,Number(e.target.value)||1)})}/>
                </td>
                <td>
                  <select className="cc-inline-input" disabled={!canEdit} value={u.state}
                    aria-label={`State override for ${u.code}`}
                    onChange={e=>setUnitField(raw.code,{state:e.target.value as UnitPatch['state']})}>
                    <option value="open">Available</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="reserved">Reserved</option>
                    <option value="unavailable">Unavailable</option>
                  </select>
                </td>
                <td>
                  <div className="cc-row-actions">
                    {dirty&&canEdit&&<button type="button" className="button small" disabled={unitJob.busy} onClick={()=>void saveUnits([raw.code])}>
                      <Save size={13}/> Save
                    </button>}
                    {!dirty&&savedUnit===raw.code&&<span className="cc-saved-pill"><Check size={12}/> Saved</span>}
                  </div>
                </td>
              </tr>;
            })}
            {!filteredUnits.length&&<tr><td colSpan={8} className="cc-empty-cell">No storage positions match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  </section>;
}
