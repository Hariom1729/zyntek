'use client';
import dynamic from 'next/dynamic';
import {useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {useSafeReducedMotion} from './motion-primitives';
import {ArrowRight,Box,Check,ChevronUp,Circle,Clock3,Grid3X3,LocateFixed,Lock,MapPin,Minus,Plus,Search,ShieldAlert,Warehouse,X} from 'lucide-react';
import {asDate,cubicFeet,formatRatePerSpaceUnit,formatSpaceArea,formatSpaceDimensions,indiaDate,inr,iso,recommendContiguousSlots,resolveUnitHierarchy,squareFeet,statusLabel,storageTypes,typeLabel,type Layout,type Position,type PositionInventory,type Selection,type SpaceSnapshot,type StorageRequirements,type UnitState,type VolumetricResult} from '@/lib/space-shared';
import {SpaceUnitSwitcher,useSpaceUnit} from './unit-context';
import {canInitializeWarehouseWebGL,canLoadWarehouseScene} from '@/lib/warehouse-hero-policy';
import {post} from './interactive';
import {SpaceCalculator} from './space-calculator';
import {SkeletonMapStage} from './skeletons';
import {MobileSheet} from './mobile-sheet';
import {pushToast} from './toast-provider';
import type {Visual} from '@/lib/visuals';
import type {SpaceQuoteResult} from '@/lib/warehouse-spaces';

const WarehouseBooking3D=dynamic(()=>import('./warehouse-booking-3d').then(m=>m.WarehouseBooking3D),{
  ssr:false,
  loading:()=><div className="warehouse-3d-loading" role="status">Preparing 3D warehouse view…</div>,
});

export type MapAssets={background?:Visual;images?:Record<string,Visual>};
export type Snapshot=SpaceSnapshot;
export type HoldView={id:string;warehouse:string;start:string;end:string;expiresAt:string;state:string;selection:Selection;bookingKey?:string};
const legendStates:UnitState[]=['available','held','occupied','maintenance','reserved'];
const money=(rupees:number)=>inr(Math.round(rupees*100));
const journeySteps=['Dates & Map','Summary & Details','Payment','Confirmation'];
export function BookingJourneyStepper({currentStep}:{currentStep:number}) {
  const stage=currentStep<=5?1:currentStep<=8?2:currentStep===9?3:4;
  return <nav className="journey-stepper panel" aria-label="Warehouse booking progress">
    <ol>{journeySteps.map((label,index)=>{
      const stepNum=index+1;
      const done=stepNum<stage,active=stepNum===stage;
      return <li key={label} className={done?'done':active?'active':''} aria-current={active?'step':undefined}>
        <span>{done?<Check size={12}/>:stepNum}</span><strong>{label}</strong>
      </li>;
    })}</ol>
  </nav>;
}
export async function spaceGet<T>(path:string,signal?:AbortSignal):Promise<T>{
  const result=await fetch('/api/warehouses/'+path,{cache:'no-store',signal});
  if(!result.ok)throw Error((await result.json().catch(()=>null))?.error??'The warehouse could not be loaded.');
  return result.json();
}
export const roomUrl=(warehouse:string,kind:string,start:string,end:string)=>warehouse+'/'+kind+'?'+new URLSearchParams({start,end});
export function useLiveSpaces(warehouse:string,start:string,end:string,initial?:Snapshot,admin=false) {
  const [snapshot,setSnapshot]=useState(initial),[pending,setPending]=useState(!initial),[connection,setConnection]=useState('Connecting'),[error,setError]=useState('');
  const pathname=(kind:string)=>roomUrl(warehouse,kind,start,end)+(admin?'&staff=1':'');
  useEffect(()=>{
    if(!start||!end||end<=start)return;
    const controller=new AbortController();
    setPending(true);setError('');setConnection('Connecting');
    let source:EventSource|undefined;
    let reconnectTimer:ReturnType<typeof setTimeout>|undefined;
    let pollTimer:ReturnType<typeof setInterval>|undefined;
    let attempt=0;

    const clearTimers=()=>{
      if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=undefined;}
      if(pollTimer){clearInterval(pollTimer);pollTimer=undefined;}
    };

    const connect=()=>{
      if(controller.signal.aborted)return;
      source?.close();
      const es=new EventSource('/api/warehouses/'+pathname('stream'));
      source=es;
      es.onopen=()=>{
        if(controller.signal.aborted)return;
        attempt=0;
        setConnection('Live');
        if(pollTimer){clearInterval(pollTimer);pollTimer=undefined;}
      };
      es.addEventListener('availability',message=>{
        if(controller.signal.aborted)return;
        try{
          const next=JSON.parse(message.data) as Snapshot;
          attempt=0;
          setSnapshot(next);setPending(false);setConnection('Live');
          if(pollTimer){clearInterval(pollTimer);pollTimer=undefined;}
        }catch{}
      });
      es.onerror=()=>{
        if(controller.signal.aborted)return;
        setConnection('Reconnecting');
        if(es.readyState===EventSource.CLOSED||attempt>=1){
          es.close();
          if(!pollTimer){
            pollTimer=setInterval(()=>{
              if(controller.signal.aborted)return;
              void spaceGet<Snapshot>(pathname('availability'),controller.signal)
                .then(next=>{if(!controller.signal.aborted)setSnapshot(next);})
                .catch(()=>{});
            },10000);
          }
          if(!reconnectTimer){
            const delay=Math.min(15000,1500*Math.pow(2,attempt));
            attempt++;
            reconnectTimer=setTimeout(()=>{
              reconnectTimer=undefined;
              connect();
            },delay);
          }
        } else {
          attempt++;
        }
      };
    };

    spaceGet<Snapshot>(pathname('availability'),controller.signal).then(value=>{
      if(controller.signal.aborted)return;
      setSnapshot(value);setPending(false);
      connect();
    }).catch(err=>{if(!controller.signal.aborted){setError(err.message);setPending(false);setConnection('Unavailable');}});

    return ()=>{controller.abort();clearTimers();source?.close();};
  },[warehouse,start,end,admin]);
  async function refresh(){if(start&&end&&end>start)setSnapshot(await spaceGet<Snapshot>(pathname('availability')));}
  return {snapshot,pending,connection,error,refresh};
}
export function FloorCanvas({layout,background,children,style,label='Warehouse floor plan'}:{layout:Layout;background?:Visual;children:ReactNode;style?:CSSProperties;label?:string}) {
  const [zoom,setZoom]=useState(1);
  const view=useRef<HTMLDivElement>(null);
  const pan=useRef<{id:number;x:number;y:number;left:number;top:number}|null>(null);
  const [panning,setPanning]=useState(false);
  function change(amount:number){setZoom(value=>Math.max(.6,Math.min(2.5,Math.round((value+amount)*100)/100)));}
  return <div className="floor-shell" style={style}>
    <div className="floor-tools" role="group" aria-label="Map view controls">
      <div className="floor-zoom"><button aria-label="Zoom out" title="Zoom out" type="button" onClick={()=>change(-.2)} disabled={zoom<=.6}><Minus size={16}/></button>
      <span aria-live="polite">{Math.round(zoom*100)}%</span><button aria-label="Zoom in" title="Zoom in" type="button" onClick={()=>change(.2)} disabled={zoom>=2.5}><Plus size={16}/></button></div>
      <button type="button" aria-label="Reset map view" title="Reset map view" className="floor-reset" onClick={()=>{setZoom(1);view.current?.scrollTo({left:0,top:0});}}><LocateFixed size={16}/></button>
    </div>
    <div ref={view} className={'floor-viewport'+(panning?' is-panning':'')} role="region" aria-label={label} tabIndex={0}
      onWheel={event=>{if(event.ctrlKey||event.metaKey){event.preventDefault();change(event.deltaY<0?.15:-.15);}}}
      onPointerDown={event=>{
        if(event.pointerType!=='mouse'||event.button!==0||(event.target as HTMLElement).closest('button,[data-map-item]'))return;
        const element=event.currentTarget;
        pan.current={id:event.pointerId,x:event.clientX,y:event.clientY,left:element.scrollLeft,top:element.scrollTop};
        element.setPointerCapture(event.pointerId);setPanning(true);
      }}
      onPointerMove={event=>{
        const point=pan.current;if(!point||point.id!==event.pointerId)return;
        event.currentTarget.scrollLeft=point.left+point.x-event.clientX;
        event.currentTarget.scrollTop=point.top+point.y-event.clientY;
      }}
      onLostPointerCapture={()=>{pan.current=null;setPanning(false);}}
      onPointerUp={()=>{pan.current=null;setPanning(false);}}
      onKeyDown={event=>{
        if(event.target!==event.currentTarget)return;
        if(event.key==='+'||event.key==='='){change(.2);event.preventDefault();}
        if(event.key==='-'){change(-.2);event.preventDefault();}
      }}>
      <div className="floor-scroll-area" style={{width:layout.width*zoom,height:layout.height*zoom}}>
        <div className="floor-plane" style={{width:layout.width,height:layout.height,transform:'scale('+zoom+')'}}>
          {background&&<img className="floor-plan-image" src={background.src} alt={background.alt} draggable={false}/>}
          {children}
        </div>
      </div>
    </div>
  </div>;
}
export function FloorAreas({layout}:{layout:Layout}) {
  return layout.areas.map(area=><div key={area.id} className={'floor-area area-'+area.kind} style={{
    left:area.x,top:area.y,width:area.w,height:area.h,transform:'rotate('+area.rotation+'deg)','--area-color':area.color,
  } as CSSProperties}><span>{area.label}</span></div>);
}
function StateIcon({state,size=11}:{state:UnitState|'selected';size?:number}) {
  if(state==='selected')return <Check size={size} strokeWidth={2.5} aria-hidden="true"/>;
  if(state==='held')return <Clock3 size={size} aria-hidden="true"/>;
  if(state==='occupied')return <Lock size={size} aria-hidden="true"/>;
  if(state==='maintenance')return <X size={size} strokeWidth={2.4} aria-hidden="true"/>;
  if(state==='reserved')return <ShieldAlert size={size} aria-hidden="true"/>;
  return <Circle size={Math.max(9,size-1)} aria-hidden="true"/>;
}
export function PositionLegend() {
  return <div className="floor-legend" aria-label="Position statuses">
    {(['available','selected','held','occupied','maintenance','reserved'] as const).map(state=><span key={state}><i className={'state-'+state}><StateIcon state={state} size={10}/></i>{state==='selected'?'Selected':statusLabel[state]}</span>)}
  </div>;
}
export function useWebGLWarehouseCapable() {
  const [prefer3D,setPrefer3D]=useState<boolean|null>(null);
  useEffect(()=>{
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    const nav=navigator as Navigator&{deviceMemory?:number;connection?:{saveData?:boolean;effectiveType?:string}};
    const update=()=>{
      const allowed=canLoadWarehouseScene({
        reducedMotion:media.matches,saveData:nav.connection?.saveData,connection:nav.connection?.effectiveType,
        memory:Math.max(8,nav.deviceMemory??8),cores:Math.max(8,navigator.hardwareConcurrency||8),
      });
      setPrefer3D(allowed&&!(nav.deviceMemory!==undefined&&nav.deviceMemory<2));
    };
    update();
    media.addEventListener('change',update);
    return ()=>media.removeEventListener('change',update);
  },[]);
  return prefer3D;
}

export function StorageLocationPreview({warehouse,title,layout,selectedCodes,occupancy,dates}:{
  warehouse:string;title:string;layout:Layout;selectedCodes:string[];occupancy?:Record<string,PositionInventory>;dates?:{start:string;end:string};
}) {
  const webgl=useWebGLWarehouseCapable();
  const [mode,setMode]=useState<'3d'|'2d'>('3d');
  const activeMode=mode==='2d'?'2d':'3d';
  const states=useMemo(()=>Object.fromEntries(layout.units.map(unit=>[
    unit.code,selectedCodes.includes(unit.code)?'occupied':(unit.state==='open'?'available':unit.state) as UnitState,
  ])),[layout.units,selectedCodes]);
  const primaryCode=selectedCodes[0]??'';
  const primaryUnit=layout.units.find(u=>u.code===primaryCode);
  const hierarchy=primaryUnit?resolveUnitHierarchy(layout,primaryUnit,title):undefined;
  const primaryOcc=primaryCode?occupancy?.[primaryCode]:undefined;

  return <section className="storage-location-preview" aria-label="Your exact storage location">
    <div className="storage-preview-header">
      <div>
        <small className="card-meta-inline" style={{display:'inline-flex',alignItems:'center',gap:5}}><MapPin size={12}/> Your exact storage location</small>
        {hierarchy&&<p className="storage-preview-path">{hierarchy.path}</p>}
      </div>
      <div className="view-mode-switch is-compact" role="group" aria-label="Location preview view">
        <button type="button" aria-pressed={activeMode==='3d'} onClick={()=>setMode('3d')}><Box size={13}/> 3D</button>
        <button type="button" aria-pressed={activeMode==='2d'} onClick={()=>setMode('2d')}><Grid3X3 size={13}/> 2D</button>
      </div>
    </div>
    {activeMode==='3d'?
      <WarehouseBooking3D warehouse={warehouse} title={title} layout={layout} states={states} occupancy={occupancy}
        selectedCodes={selectedCodes} focusedCode={primaryCode} dates={dates} mini locked/>:
      <FloorCanvas layout={layout} label="Exact storage location 2D map" style={{borderRadius:14}}>
        <FloorAreas layout={layout}/>
        {layout.units.map(unit=>{
          const on=selectedCodes.includes(unit.code);
          return <div key={unit.code} className={'floor-unit state-'+(on?'selected':states[unit.code]??'available')}
            style={{left:unit.x,top:unit.y,width:unit.w,height:unit.h,transform:'rotate('+unit.rotation+'deg)'}}>
            <StateIcon state={on?'selected':states[unit.code]??'available'} size={10}/><span>{unit.code}</span>
          </div>;
        })}
      </FloorCanvas>}
    {primaryUnit&&<div className="space-capacity-mini">
      <span>{primaryOcc?`${primaryOcc.storedUnits} / ${primaryOcc.capacityUnits} ${primaryOcc.unitLabel} live`:`Max capacity ${primaryUnit.capacity} units`}</span>
      <span>{squareFeet(primaryUnit)} sq ft · {cubicFeet(primaryUnit)} cu ft</span>
    </div>}
    {webgl===false&&activeMode==='3d'&&<span className="sr-only">Showing 3D view with software projection compatibility</span>}
  </section>;
}

type ViewUnit=Position&{status:UnitState};
function SpaceFacts({unit,dates,image,layout,warehouseTitle,stock}:{unit:ViewUnit;dates:{start:string;end:string};image?:Visual;layout:Layout;warehouseTitle:string;stock?:PositionInventory}) {
  const {unit:displayUnit}=useSpaceUnit();
  const hierarchy=resolveUnitHierarchy(layout,unit,warehouseTitle);
  const sqft=squareFeet(unit);
  return <div className="space-facts">
    {image&&<img src={image.src} alt={image.alt}/>}
    <div className="space-facts-heading"><div><small className="card-meta-inline">{hierarchy.zone} · {hierarchy.rack}</small><strong>{unit.code}</strong></div><span className={'space-status state-'+unit.status}>{statusLabel[unit.status]}</span></div>
    <p className="muted" style={{fontSize:'.75rem'}}>{hierarchy.path}</p>
    <p className="tabular-nums">{typeLabel[unit.type]} · {formatSpaceDimensions(unit.width,unit.length,unit.height,displayUnit)}</p>
    <dl className="tabular-nums"><div><dt>Area / Space</dt><dd>{formatSpaceArea(sqft,displayUnit,1)}</dd></div><div><dt>Volume</dt><dd>{cubicFeet(unit)} cu ft</dd></div>
      <div><dt>Live stock</dt><dd>{stock?`${stock.storedUnits} / ${stock.capacityUnits}`:`0 / ${unit.capacity}`} units</dd></div><div><dt>Max weight</dt><dd>{unit.weight} kg</dd></div>
      <div><dt>Rate ({displayUnit==='pallets'?'Bay':displayUnit==='sqm'?'Sq. M.':'Sq. Ft.'})</dt><dd>{formatRatePerSpaceUnit(Math.round((unit.monthly??0)*100),sqft,displayUnit)}</dd></div><div><dt>Daily</dt><dd>{unit.daily!=null?money(unit.daily):'Monthly only'}</dd></div></dl>
    <p className="muted">{dates.start} to {dates.end}</p>
    {!!unit.features.length&&<div className="space-tags">{unit.features.map(value=><span key={value}>{value}</span>)}</div>}
  </div>;
}
const nextDay=(date:string,days=1)=>iso(new Date(asDate(date).getTime()+days*86400_000));
export function HoldCountdown({expiresAt,onExpire}:{expiresAt:string;onExpire?:()=>void}) {
  const [now,setNow]=useState<number|null>(null);
  const done=useRef(false);
  useEffect(()=>{done.current=false;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[expiresAt]);
  const remaining=now===null?null:Math.max(0,Math.ceil((Date.parse(expiresAt)-now)/1000));
  useEffect(()=>{if(remaining===0&&!done.current){done.current=true;onExpire?.();}},[remaining,onExpire]);
  return <span className={'hold-clock'+(remaining!==null&&remaining<=60?' urgent':'')}
    aria-label={remaining===null?'Hold countdown loading':remaining?'Hold expires in '+remaining+' seconds':'Hold expired'}>
    {remaining===null?'--:--':remaining?String(Math.floor(remaining/60)).padStart(2,'0')+':'+String(remaining%60).padStart(2,'0'):'Expired'}
  </span>;
}
const emptyReq:StorageRequirements={pallets:0,bins:0,shelves:0,lockers:0,racks:0,sqft:0,cuft:0};
export function SpaceMapPicker({warehouse,title,layout,version,assets,initial,signedIn,query,preview=false}:{warehouse:string;title:string;layout:Layout;version:number;assets:MapAssets;initial?:HoldView|null;signedIn:boolean;query:Record<string,string|undefined>;preview?:boolean}) {
  const defaultStart=nextDay(indiaDate()),defaultEnd=nextDay(defaultStart);
  const initialStart=typeof query.start==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(query.start)&&Number.isFinite(Date.parse(query.start))?query.start:defaultStart;
  const initialEnd=typeof query.end==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(query.end)&&Number.isFinite(Date.parse(query.end))?query.end:initialStart===defaultStart?defaultEnd:nextDay(initialStart);
  const initialQuantity=Number(query.quantity);
  const defaultSelection:Selection={start:initialStart,end:initialEnd,billing:query.billing==='custom'?'custom':'daily',
    codes:[],count:Number.isInteger(initialQuantity)&&initialQuantity>0&&initialQuantity<=100000?initialQuantity:0,weight:0,category:'',
    requirement:undefined,requested:undefined,requirements:emptyReq};
  const [selection,setSelection]=useState<Selection>(initial?.selection?{...defaultSelection,...initial.selection,requirements:{...emptyReq,...initial.selection.requirements}}:defaultSelection);
  const [hold,setHold]=useState(initial??null),[activeCode,setActiveCode]=useState(initial?.selection.codes?.[0]??''),[queryUnit,setQueryUnit]=useState('');
  const [filterType,setFilterType]=useState<string>(storageTypes.find(t=>t===query.type)??'');
  const [availableOnly,setAvailableOnly]=useState(false);
  const [monthsCount,setMonthsCount]=useState(1);
  const [viewMode,setViewMode]=useState<'3d'|'2d'>('3d');
  const [focused3D,setFocused3D]=useState('');
  const prefer3D=useWebGLWarehouseCapable();
  useEffect(()=>{
    if(prefer3D===false)setViewMode('2d');
  },[prefer3D]);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState(false);
  const [recommendNotice,setRecommendNotice]=useState('');
  const [review,setReview]=useState<Pick<SpaceQuoteResult,'total'|'baseAmount'|'addonAmount'|'surchargeAmount'|'tax'|'size'>>();
  const [reviewError,setReviewError]=useState('');
  const reduce=useSafeReducedMotion();
  const autoRecommendedRef=useRef(false);
  const live=useLiveSpaces(warehouse,preview?'':selection.start,preview?'':selection.end);
  const states=live.snapshot?.states??{};
  const occupancy=live.snapshot?.occupancy;
  const frameVersion=live.snapshot?.version??version;
  const selected=selection.codes;
  const getState=(unit:Position):UnitState=>states[unit.code]??(preview&&unit.state==='open'?'available':unit.state==='open'?'unavailable':unit.state);
  const inspectedCode=selected.includes(activeCode)?activeCode:(selected.at(-1)??'');
  const viewing=inspectedCode?layout.units.find(unit=>unit.code===inspectedCode):undefined;
  const visible=layout.units.filter(unit=>{
    const state=getState(unit);
    return (selected.includes(unit.code)||(!availableOnly||state==='available'))&&(!filterType||unit.type===filterType)&&
      (!queryUnit||[unit.code,unit.zone,typeLabel[unit.type]].some(value=>value.toLowerCase().includes(queryUnit.toLowerCase())));
  });
  const visibleCodes=useMemo(()=>new Set(visible.map(u=>u.code)),[visible]);
  const effectiveStates=useMemo(()=>Object.fromEntries(layout.units.map(unit=>[unit.code,getState(unit)])),[layout.units,states,preview]);
  const req=selection.requirements??emptyReq;
  const durationDays=selection.start&&selection.end&&selection.end>selection.start?Math.round((Date.parse(selection.end)-Date.parse(selection.start))/86400_000):0;

  useEffect(()=>{
    if(!hold?.id||preview||hold.state!=='held'){setReview(undefined);setReviewError('');return;}
    let ignore=false;
    setReviewError('');
    post('warehouses/holds/'+hold.id+'/price',{}).then(result=>{if(!ignore)setReview(result.quote);})
      .catch(error=>{if(!ignore){setReview(undefined);setReviewError(error.message);}});
    return()=>{ignore=true;};
  },[hold,preview]);

  async function syncSelection(nextSelection:Selection) {
    if(frameVersion!==version){setError('The floor plan has changed. Reload before choosing positions.');return;}
    if(preview){setSelection(nextSelection);return;}
    if(!signedIn){
      setSelection(nextSelection);
      if(nextSelection.codes.length){
        setError('Sign in to hold your positions. The selected dates will be kept.');
        pushToast({
          title:`${nextSelection.codes.length} position${nextSelection.codes.length===1?'':'s'} selected`,
          description:'Sign in to lock your 10-minute warehouse hold.',
          action:{label:'Sign in →',href:'/login?next='+encodeURIComponent(resume)},
        });
      }
      return;
    }
    if(!nextSelection.codes.length&&!hold){setSelection(nextSelection);return;}
    const previousSelection=selection;
    const previousActive=activeCode;
    const previousHold=hold;
    setSelection(nextSelection);
    setBusy(true);setError('');
    try {
      if(!nextSelection.codes.length&&hold){
        await post('warehouses/holds/'+hold.id+'/release',{});
        setHold(null);setReview(undefined);setActiveCode('');
        await live.refresh();
        pushToast({title:'Selection cleared',description:'Held bays have been released.'});
        return;
      }
      const result=await post('warehouses/'+warehouse+'/hold',{selection:nextSelection,hold:hold?.id});
      setHold(result);
      await live.refresh();
      if(nextSelection.codes.length){
        pushToast({
          title:`${nextSelection.codes.slice(-1)[0]} held for 10:00`,
          description:`${nextSelection.codes.length} bay${nextSelection.codes.length===1?'':'s'} reserved while you review pricing.`,
          tone:'success',
          action:result?.id?{label:'Checkout →',href:'/warehouse-booking/checkout?hold='+result.id}:undefined,
        });
      }
    }catch(error){
      const msg=(error as Error).message;
      setSelection(previousSelection);
      setActiveCode(previousActive);
      setHold(previousHold);
      setError(msg);
      pushToast({title:'Could not update bay hold',description:msg,tone:'error'});
      void live.refresh().catch(()=>{});
    }
    finally{setBusy(false);}
  }

  async function setUnits(codes:string[]) {
    if(codes.length){
      setActiveCode(codes.at(-1)!);
    }else{
      setActiveCode('');
      setFocused3D('');
    }
    if(focused3D&&!codes.includes(focused3D))setFocused3D('');
    await syncSelection({...selection,codes});
  }

  function handle3DSelect(code:string) {
    const unit=layout.units.find(item=>item.code===code);
    if(!unit)return;
    const state=getState(unit),on=selected.includes(unit.code);
    const selectable=on||state==='available'&&(selection.billing!=='daily'||unit.daily!==null||!!layout.typeRules?.some(r=>r.type===unit.type&&r.daily!==null));
    if(on)setActiveCode(code);
    setFocused3D(code);
    if(selectable&&!busy&&(!live.pending||preview))void setUnits(on?selected.filter(value=>value!==code):[...selected,code]);
  }

  async function changeDates(next:Partial<Selection>) {
    if(busy)return;
    setBusy(true);setError('');
    try {
      if(hold&&!preview)await post('warehouses/holds/'+hold.id+'/release',{});
      setHold(null);setActiveCode('');setSelection(current=>({...current,...next,codes:[]}));
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }

  async function updateRequirements(patch:Partial<Selection>,reqPatch?:Partial<StorageRequirements>) {
    const nextSel:Selection={
      ...selection,
      ...patch,
      requirements:reqPatch?{...(selection.requirements??emptyReq),...reqPatch}:selection.requirements,
    };
    if(hold&&!preview&&nextSel.codes.length){
      await syncSelection(nextSel);
    } else {
      setSelection(nextSel);
    }
  }

  async function applyRecommendedSlots(bayCount:number,options?:{preferredZone?:string;pallets?:number;cuft?:number;sqft?:number;quantity?:number}) {
    const chosen=recommendContiguousSlots(layout,effectiveStates,bayCount,{
      preferredZone:options?.preferredZone,
      billing:selection.billing,
      preferredType:filterType||undefined,
    });
    if(!chosen.length){
      setRecommendNotice('No matching available positions found for these dates or filters.');
      return;
    }
    const codes=chosen.map(u=>u.code);
    const firstZone=resolveUnitHierarchy(layout,chosen[0]).zone;
    setActiveCode(codes[0]);
    setFocused3D(codes[0]);
    setRecommendNotice(`Pre-selected ${codes.length} contiguous bay${codes.length===1?'':'s'} in ${firstZone} (${codes.join(', ')}).`);
    const nextSel:Selection={
      ...selection,
      codes,
      count:options?.quantity??selection.count,
      requirements:{
        ...(selection.requirements??emptyReq),
        ...(options?.pallets!==undefined?{pallets:options.pallets}:{}),
        ...(options?.cuft!==undefined?{cuft:options.cuft}:{}),
        ...(options?.sqft!==undefined?{sqft:options.sqft}:{}),
      },
    };
    await syncSelection(nextSel);
  }

  function handleCalculatorRecommend(result:VolumetricResult,quantity:number) {
    void applyRecommendedSlots(result.recommendedBays,{
      preferredZone:typeof query.recommendZone==='string'?query.recommendZone:undefined,
      pallets:result.palletsRequired,
      cuft:Math.ceil(result.bufferedVolumeFt3),
      sqft:result.estimatedSqFt,
      quantity,
    });
  }

  useEffect(()=>{
    if(autoRecommendedRef.current)return;
    const rawCount=Number(query.recommendCount);
    const zone=typeof query.recommendZone==='string'?query.recommendZone:undefined;
    if((!Number.isFinite(rawCount)||rawCount<=0)&&!zone)return;
    if(!preview&&live.pending)return;
    if(initial?.selection?.codes?.length)return;
    autoRecommendedRef.current=true;
    const count=Number.isFinite(rawCount)&&rawCount>0?Math.min(24,Math.floor(rawCount)):2;
    const pallets=Number(query.pallets);
    void applyRecommendedSlots(count,{
      preferredZone:zone,
      pallets:Number.isFinite(pallets)&&pallets>0?Math.floor(pallets):undefined,
      quantity:Number.isInteger(initialQuantity)&&initialQuantity>0?initialQuantity:undefined,
    });
  },[live.pending,preview,query.recommendCount,query.recommendZone,query.pallets]);

  const clearExpired=()=>{setHold(null);setActiveCode('');setSelection(state=>({...state,codes:[]}));setError('Your ten-minute hold ended. Select positions again.');void live.refresh().catch(()=>{});};
  const resumeParams=new URLSearchParams({start:selection.start,end:selection.end});
  if(selection.count>0)resumeParams.set('quantity',String(selection.count));
  if(filterType)resumeParams.set('type',filterType);
  if(selection.billing==='custom')resumeParams.set('billing','custom');
  const resume='/warehouse-booking/'+warehouse+'/map?'+resumeParams;
  const total=review?.total;

  const details=<>
    <div className="space-summary-title"><div><small className="card-meta-inline">Selected units</small><h2>{selected.length} {selected.length===1?'position':'positions'}</h2></div>{hold&&<HoldCountdown expiresAt={hold.expiresAt} onExpire={clearExpired}/>}</div>
    <p>{title} · {selection.start} to {selection.end} ({durationDays}d)</p>
    {selected.length>0?<ul className="selected-positions">{selected.map(code=><li key={code}><button type="button" className="text-link" onClick={()=>{setActiveCode(code);setFocused3D(code);}} style={{width:'auto'}}>{code}</button><button type="button" aria-label={'Remove '+code} disabled={busy} onClick={()=>setUnits(selected.filter(value=>value!==code))}><X size={14}/></button></li>)}</ul>:<p className="muted">Select an available unit on the map to view specifications and pricing.</p>}
    {review&&<dl className="space-review-list space-map-price">
      <div><dt>Storage</dt><dd>{inr(review.baseAmount)}</dd></div>
      {review.addonAmount>0&&<div><dt>Add-ons</dt><dd>{inr(review.addonAmount)}</dd></div>}
      {review.surchargeAmount>0&&<div><dt>Handling &amp; surcharges</dt><dd>{inr(review.surchargeAmount)}</dd></div>}
      <div><dt>GST</dt><dd>{inr(review.tax)}</dd></div>
      <div className="space-total"><dt>Total incl. GST</dt><dd>{inr(review.total)}</dd></div>
    </dl>}
    {reviewError&&<p className="form-error" role="alert">{reviewError}</p>}
    {review&&!review.size.sufficient&&<p className="notice">Select additional positions to meet your storage requirements.</p>}
    {!preview&&(signedIn?(hold&&review?.size.sufficient?<a className="button" href={'/warehouse-booking/checkout?hold='+hold.id}>Continue to checkout <ArrowRight size={17}/></a>:null):<a className="button" href={'/login?next='+encodeURIComponent(resume)}>Sign in to hold positions</a>)}
    {viewing&&<SpaceFacts unit={{...viewing,status:getState(viewing)}} dates={selection} image={assets.images?.[viewing.code]} layout={layout} warehouseTitle={title} stock={occupancy?.[viewing.code]}/>}
  </>;

  return <div className="space-picker">
    {!preview&&<BookingJourneyStepper currentStep={selected.length?5:4}/>}
    {!preview&&<div className="space-date-panel panel">
      <div className="space-date-heading"><Warehouse size={20}/><div><h2>{title}</h2><p>Select your dates and storage units below. <a className="text-link" href="/warehouse-booking">Change warehouse</a></p></div><span className={'live-map-status '+(live.connection==='Live'?'connected':'')} role="status">{live.connection}</span></div>
      <div className="space-fields">
        <label>Duration mode<select value={selection.billing} disabled={busy} onChange={e=>{
          const billing=e.target.value as Selection['billing'];
          if(billing==='monthly'){
            const end=nextDay(selection.start,monthsCount*30);
            void changeDates({billing,end});
          } else {
            void changeDates({billing});
          }
        }}><option value="daily">Daily booking</option><option value="monthly">Monthly booking</option><option value="custom">Custom duration</option></select></label>
        <label>Start date<input aria-label="Storage start" type="date" min={indiaDate()} value={selection.start} disabled={busy} onChange={e=>{
          const start=e.target.value;
          const end=selection.billing==='monthly'?nextDay(start,monthsCount*30):(selection.end<=start?nextDay(start):selection.end);
          void changeDates({start,end});
        }}/></label>
        {selection.billing==='monthly'?<label>Months<select value={monthsCount} disabled={busy} onChange={e=>{
          const m=Number(e.target.value);setMonthsCount(m);
          void changeDates({end:nextDay(selection.start,m*30)});
        }}>{[1,2,3,4,5,6,9,12].map(m=><option key={m} value={m}>{m} {m===1?'month':'months'}</option>)}</select></label>:
        <label>End date<input aria-label="Storage end" type="date" min={selection.start?nextDay(selection.start):undefined} value={selection.end} disabled={busy} onChange={e=>changeDates({end:e.target.value})}/></label>}
        <label>Product category<input maxLength={150} value={selection.category} placeholder="e.g. Apparel" onChange={e=>void updateRequirements({category:e.target.value})}/></label>
      </div>
      <details className="space-requirements"><summary>Storage requirements (pallets, bins, shelves, area, volume, weight)</summary>
        <div className="space-fields">
          <label>Pallets<input type="number" min="0" value={req.pallets||''} placeholder="0" onChange={e=>void updateRequirements({},{pallets:Math.max(0,Math.floor(Number(e.target.value)||0))})}/></label>
          <label>Bins<input type="number" min="0" value={req.bins||''} placeholder="0" onChange={e=>void updateRequirements({},{bins:Math.max(0,Math.floor(Number(e.target.value)||0))})}/></label>
          <label>Shelves<input type="number" min="0" value={req.shelves||''} placeholder="0" onChange={e=>void updateRequirements({},{shelves:Math.max(0,Math.floor(Number(e.target.value)||0))})}/></label>
          <label>Required sq ft<input type="number" min="0" step="0.5" value={req.sqft||''} placeholder="0" onChange={e=>void updateRequirements({},{sqft:Math.max(0,Number(e.target.value)||0)})}/></label>
          <label>Required cu ft<input type="number" min="0" step="0.5" value={req.cuft||''} placeholder="0" onChange={e=>void updateRequirements({},{cuft:Math.max(0,Number(e.target.value)||0)})}/></label>
          <label>Estimated qty<input type="number" min="0" value={selection.count||''} placeholder="0" onChange={e=>void updateRequirements({count:Math.max(0,Math.floor(Number(e.target.value)||0))})}/></label>
          <label>Estimated weight (kg)<input type="number" min="0" value={selection.weight||''} placeholder="0" onChange={e=>void updateRequirements({weight:Math.max(0,Number(e.target.value)||0)})}/></label>
        </div>
      </details>
    </div>}
    {!preview&&<SpaceCalculator onRecommend={handleCalculatorRecommend} initialQuantity={Number.isInteger(initialQuantity)&&initialQuantity>0?initialQuantity:20}/>}
    {recommendNotice&&<p className="notice" role="status">{recommendNotice}</p>}
    <div className="space-map-layout">
      <section className="space-map-card panel">
        <div className="space-map-stage-bar">
          <div className="view-mode-switch" role="group" aria-label="Warehouse view mode">
            <button type="button" aria-pressed={viewMode==='3d'} onClick={()=>setViewMode('3d')}>
              {viewMode==='3d'&&<motion.span layoutId="map-view-pill" className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
              <span className="glide-label"><Box size={15} aria-hidden="true"/> 3D Warehouse View</span>
            </button>
            <button type="button" aria-pressed={viewMode==='2d'} onClick={()=>setViewMode('2d')}>
              {viewMode==='2d'&&<motion.span layoutId="map-view-pill" className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
              <span className="glide-label"><Grid3X3 size={15} aria-hidden="true"/> 2D Floor Map</span>
            </button>
          </div>
          <SpaceUnitSwitcher compact layoutId="map-unit-pill"/>
          {prefer3D===false&&viewMode==='2d'&&<span className="muted" style={{fontSize:'.76rem'}}>Reduced-motion mode defaulted to 2D · Click 3D anytime</span>}
        </div>
        <div className="space-map-filters space-map-filters-clean">
          <label><Search size={15}/><span className="sr-only">Search unit</span><input value={queryUnit} onChange={e=>setQueryUnit(e.target.value)} placeholder="Search unit ID or zone"/></label>
          <label>Storage type<select value={filterType} onChange={e=>setFilterType(e.target.value)}><option value="">All storage types</option>{storageTypes.map(type=><option value={type} key={type}>{typeLabel[type]}</option>)}</select></label>
          <label className="inline-label"><input type="checkbox" checked={availableOnly} onChange={e=>setAvailableOnly(e.target.checked)}/> Available only</label>
        </div>
        <PositionLegend/>
        {frameVersion!==version&&<p className="notice">A new floor plan was published. <button type="button" className="text-link" onClick={()=>location.reload()}>Reload map</button></p>}
        {!preview&&(!selection.start||!selection.end||selection.end<=selection.start)?<p className="notice">Choose a start and end date.</p>:
          <>{live.pending&&!preview&&<SkeletonMapStage/>}
            {viewMode==='3d'?
              <WarehouseBooking3D warehouse={warehouse} title={title} layout={layout} states={effectiveStates} occupancy={occupancy}
                selectedCodes={selected} visibleCodes={visibleCodes} focusedCode={focused3D} dates={{start:selection.start,end:selection.end}}
                billing={selection.billing} onSelectUnit={handle3DSelect} onInspectCode={code=>setFocused3D(code)}/>:
              <FloorCanvas layout={layout} background={assets.background}>
                <FloorAreas layout={layout}/>
                {visible.map(unit=>{
                  const state=getState(unit),on=selected.includes(unit.code);
                  const selectable=on||state==='available'&&(selection.billing!=='daily'||unit.daily!==null||!!layout.typeRules?.some(r=>r.type===unit.type&&r.daily!==null));
                  return <button key={unit.code} className={'floor-unit state-'+(on?'selected':state)} type="button" aria-pressed={on} data-map-item
                    aria-label={unit.code+' · '+typeLabel[unit.type]+' · '+(on?'Selected':statusLabel[state])} aria-disabled={!selectable||busy||live.pending&&!preview}
                    style={{left:unit.x,top:unit.y,width:unit.w,height:unit.h,transform:'rotate('+unit.rotation+'deg)'}}
                    title={unit.code+' · '+typeLabel[unit.type]+' · '+statusLabel[state]}
                    onClick={()=>{if(on)setActiveCode(unit.code);if(selectable&&!busy&&(!live.pending||preview))void setUnits(on?selected.filter(value=>value!==unit.code):[...selected,unit.code]);}}>
                    <StateIcon state={on?'selected':state} size={11}/><span>{unit.code}</span></button>;
                })}
              </FloorCanvas>}</>}
        {!visible.length&&!live.pending&&<p className="empty">No positions match your filters. Try another date range or clear the filters.</p>}
        {(error||live.error)&&<p className="form-error" role="alert">{error||live.error}</p>}
      </section>
      <aside className="panel space-summary space-summary-desktop layer-stack">{details}</aside>
    </div>
    <div className="space-mobile-summary">
      <div className="space-mobile-count"><strong>{selected.length} selected</strong>{total!=null&&<span>{inr(total)}</span>}</div>
      <div className="actions">
        <button type="button" className={'button small '+(availableOnly?'':'secondary')} onClick={()=>setAvailableOnly(v=>!v)}>Available only</button>
        <button type="button" className="button small" onClick={()=>setExpanded(true)}>Inspect units <ChevronUp size={16}/></button>
      </div>
    </div>

    <AnimatePresence>
      {!preview&&selected.length>0&&<motion.aside className="selection-dock" aria-label="Active warehouse slot selection"
        initial={reduce?false:{opacity:0,y:24}}
        animate={{opacity:1,y:0}}
        exit={reduce?{opacity:0}:{opacity:0,y:24}}
        transition={{duration:reduce?.04:.22}}>
        <div className="selection-dock-chips">
          {selected.slice(0,4).map(code=>{
            const u=layout.units.find(x=>x.code===code);
            const zone=u?resolveUnitHierarchy(layout,u).zone:'Bay';
            return <span key={code} className="dock-bay-chip">{zone} · {code}</span>;
          })}
          {selected.length>4&&<span className="dock-bay-chip">+{selected.length-4} more</span>}
        </div>
        <div className="selection-dock-meta">
          {review&&<span className="selection-dock-total">{inr(review.total)} <small>incl. GST</small></span>}
          {hold&&<HoldCountdown expiresAt={hold.expiresAt} onExpire={clearExpired}/>}
        </div>
        <div className="selection-dock-actions">
          <button type="button" className="button small secondary" disabled={busy} onClick={()=>void setUnits([])}>Clear</button>
          <button type="button" className="button small secondary selection-dock-inspect" onClick={()=>setExpanded(true)}>Details</button>
          {signedIn?(hold&&review?.size.sufficient?<a className="button small" href={'/warehouse-booking/checkout?hold='+hold.id}>Continue to Checkout <ArrowRight size={14}/></a>:
            <span className="muted" style={{fontSize:'.76rem'}}>{busy?'Locking hold…':'Ready'}</span>):
            <a className="button small" href={'/login?next='+encodeURIComponent(resume)}>Sign in to hold <ArrowRight size={14}/></a>}
        </div>
      </motion.aside>}
    </AnimatePresence>

    <MobileSheet open={expanded} onClose={()=>setExpanded(false)} title="Selected warehouse positions">
      {details}
    </MobileSheet>
  </div>;
}
