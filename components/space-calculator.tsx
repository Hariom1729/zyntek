'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Box,Calculator,ChevronDown,ChevronUp,Layers,Sparkles} from 'lucide-react';
import {CARTON_PRESETS,calculateVolumetricSpace,type VolumetricInput,type VolumetricResult} from '@/lib/space-shared';
import {MobileSheet} from './mobile-sheet';

export function SpaceCalculator({
  facilities,
  onRecommend,
  initialQuantity=20,
  defaultOpen=false,
  bufferPct=15,
}:{
  facilities?:Array<{key:string;title:string}>;
  onRecommend?:(result:VolumetricResult,quantity:number)=>void;
  initialQuantity?:number;
  defaultOpen?:boolean;
  bufferPct?:number;
}) {
  const router=useRouter();
  const [open,setOpen]=useState(defaultOpen);
  const [presetId,setPresetId]=useState<string>('fba-master');
  const [input,setInput]=useState<VolumetricInput>({
    length:60,
    width:40,
    height:40,
    unit:'cm',
    quantity:initialQuantity,
    stackable:true,
  });
  const [targetWarehouse,setTargetWarehouse]=useState(facilities?.[0]?.key??'');
  const [statusMsg,setStatusMsg]=useState('');
  const [isMobile,setIsMobile]=useState(false);

  useEffect(()=>{
    const mq=window.matchMedia('(max-width: 767px)');
    const sync=()=>setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change',sync);
    return()=>mq.removeEventListener('change',sync);
  },[]);

  const result=calculateVolumetricSpace(input,bufferPct);

  function applyPreset(id:string) {
    const preset=CARTON_PRESETS.find(p=>p.id===id);
    if(!preset)return;
    setPresetId(preset.id);
    setInput(cur=>({...cur,length:preset.length,width:preset.width,height:preset.height,unit:preset.unit,stackable:preset.stackable}));
    setStatusMsg('');
  }

  function handleUnitChange(unit:'cm'|'in') {
    if(unit===input.unit)return;
    const convert=(v:number)=>unit==='in'?Math.round((v/2.54)*10)/10:Math.round((v*2.54)*10)/10;
    setPresetId('');
    setInput(cur=>({...cur,unit,length:convert(cur.length),width:convert(cur.width),height:convert(cur.height)}));
  }

  function handleSelectMatching() {
    if(result.recommendedBays<=0){
      setStatusMsg('Enter valid carton dimensions and quantity first.');
      return;
    }
    if(onRecommend){
      onRecommend(result,input.quantity);
      setStatusMsg(`Matching ${result.recommendedBays} contiguous bay${result.recommendedBays===1?'':'s'} for ${result.palletsRequired} pallet${result.palletsRequired===1?'':'s'} (+${bufferPct}% aisle buffer).`);
      return;
    }
    const warehouseKey=targetWarehouse||facilities?.[0]?.key;
    if(warehouseKey){
      const params=new URLSearchParams({
        recommendCount:String(result.recommendedBays),
        quantity:String(input.quantity),
        pallets:String(result.palletsRequired),
      });
      router.push('/warehouse-booking/'+warehouseKey+'/map?'+params.toString());
    }
  }

  const calcBody=<div className="space-calc-body">
      <div className="calc-presets" role="group" aria-label="Carton presets">
        {CARTON_PRESETS.map(preset=><button key={preset.id} type="button"
          className={'calc-preset-chip'+(presetId===preset.id?' is-active':'')}
          onClick={()=>applyPreset(preset.id)}>
          <Box size={14} aria-hidden="true"/>
          <span><strong>{preset.label}</strong><small>{preset.summary}</small></span>
        </button>)}
      </div>

      <div className="calc-grid">
        <label>Unit<select value={input.unit} onChange={e=>handleUnitChange(e.target.value as 'cm'|'in')}>
          <option value="cm">Centimeters (cm)</option>
          <option value="in">Inches (in)</option>
        </select></label>
        <label>Length ({input.unit})<input type="number" min="1" step="0.5" value={input.length||''} onChange={e=>{setPresetId('');setInput(c=>({...c,length:Math.max(0,Number(e.target.value)||0)}));}}/></label>
        <label>Width ({input.unit})<input type="number" min="1" step="0.5" value={input.width||''} onChange={e=>{setPresetId('');setInput(c=>({...c,width:Math.max(0,Number(e.target.value)||0)}));}}/></label>
        <label>Height ({input.unit})<input type="number" min="1" step="0.5" value={input.height||''} onChange={e=>{setPresetId('');setInput(c=>({...c,height:Math.max(0,Number(e.target.value)||0)}));}}/></label>
        <label>Carton quantity<input type="number" min="1" max="100000" value={input.quantity||''} onChange={e=>setInput(c=>({...c,quantity:Math.max(0,Math.floor(Number(e.target.value)||0))}))}/></label>
        <label className="inline-label calc-stack-toggle">
          <input type="checkbox" checked={input.stackable} onChange={e=>{setPresetId('');setInput(c=>({...c,stackable:e.target.checked}));}}/>
          <span><Layers size={14} aria-hidden="true"/> Stackable cartons</span>
        </label>
        {!onRecommend&&facilities&&facilities.length>0&&<label>Target warehouse
          <select value={targetWarehouse} onChange={e=>setTargetWarehouse(e.target.value)}>
            {facilities.map(f=><option key={f.key} value={f.key}>{f.title}</option>)}
          </select>
        </label>}
      </div>

      <div className="calc-metrics" role="region" aria-label="Calculated space requirements">
        <div><span className="kicker">Net volume</span><strong>{result.totalVolumeM3.toFixed(2)} m³</strong><small>{result.totalVolumeFt3.toFixed(1)} cu ft</small></div>
        <div><span className="kicker">Incl. {bufferPct}% aisle buffer</span><strong>{result.bufferedVolumeM3.toFixed(2)} m³</strong><small>{result.bufferedVolumeFt3.toFixed(1)} cu ft</small></div>
        <div><span className="kicker">Required pallets</span><strong>{result.palletsRequired}</strong><small>~{result.estimatedSqFt} sq ft floor area</small></div>
        <div><span className="kicker">Recommended bays</span><strong>{result.recommendedBays}</strong><small>{input.stackable?'Multi-tier stacking':'Floor-footprint priority'}</small></div>
      </div>

      <div className="calc-actions">
        <button type="button" className="button" disabled={result.recommendedBays<=0||(!onRecommend&&!facilities?.length)} onClick={()=>{handleSelectMatching();if(isMobile)setOpen(false);}}>
          <Sparkles size={15} aria-hidden="true"/> Find &amp; Pre-Select Matching Slots
        </button>
        {statusMsg&&<p className="muted" role="status">{statusMsg}</p>}
      </div>
    </div>;

  return <section className="space-calc-card panel" aria-label="Smart Volumetric Space Calculator">
    <div className="space-calc-header">
      <div className="space-calc-title">
        <span className="service-icon"><Calculator size={18} aria-hidden="true"/></span>
        <div>
          <span className="kicker">Smart Volumetric Planner</span>
          <h2>Calculate Space Needed</h2>
        </div>
      </div>
      <div className="space-calc-summary-pill">
        <span><strong>{result.palletsRequired}</strong> pallets · <strong>{result.recommendedBays}</strong> bay{result.recommendedBays===1?'':'s'}</span>
        <button type="button" className="button small secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
          {open?<>Hide calculator <ChevronUp size={15}/></>:<>Calculate Space Needed <ChevronDown size={15}/></>}
        </button>
      </div>
    </div>

    {open&&!isMobile&&calcBody}
    {isMobile&&<MobileSheet open={open} onClose={()=>setOpen(false)} title="Calculate Space Needed">{calcBody}</MobileSheet>}
  </section>;
}
