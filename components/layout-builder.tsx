'use client';
import {useEffect,useRef,useState,type CSSProperties,type PointerEvent} from 'react';
import {ArrowUpRight,Box,Copy,Download,Grid3X3,History,Layers3,Plus,Redo2,Save,Undo2,Upload,Trash2} from 'lucide-react';
import {areaTypes,emptyLayout,layoutSchema,newPosition,positionSchema,storageTypes,typeLabel,type Area,type Layout,type Position} from '@/lib/space-shared';
import type {spaceEditor} from '@/lib/warehouse-spaces';
import {FloorCanvas,SpaceMapPicker} from './warehouse-map';
import {post} from './interactive';
import {InfoTip} from './dashboard-clarity';
type EditorData=Awaited<ReturnType<typeof spaceEditor>>;
type Drag={id:number;type:'unit'|'area';resize:boolean;shape:string;x:number;y:number;scale:number;targets:string[]};
const fields=['code','label','type','zone','x','y','w','h','rotation','width','length','height','capacity','weight','daily','monthly','tax','state','features'];
function csvRows(text:string) {
  const rows:string[][]=[];let columns:string[]=[],value='',quoted=false;
  for(let index=0;index<text.length;index++){
    const char=text[index];
    if(char==='"'){if(quoted&&text[index+1]==='"'){value+='"';index++;}else quoted=!quoted;}
    else if(!quoted&&char===','){columns.push(value);value='';}
    else if(!quoted&&char==='\n'){rows.push([...columns,value.replace(/\r$/,'')]);columns=[];value='';}
    else value+=char;
  }
  if(quoted)throw Error('Close all quoted CSV cells.');
  if(columns.length||value)rows.push([...columns,value.replace(/\r$/,'')]);
  return rows;
}
function download(name:string,data:string,type='text/plain'){
  const url=URL.createObjectURL(new Blob([data],{type})),link=document.createElement('a');
  link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),500);
}
const textError=(error:unknown)=>(error as Error).message;
export function LayoutBuilder({warehouse,initial}:{warehouse:string;initial:EditorData}) {
  const [layout,setLayout]=useState<Layout>(initial.draft),[revision,setRevision]=useState(initial.revision),[version,setVersion]=useState(initial.version);
  const [older,setOlder]=useState<Layout[]>([]),[newer,setNewer]=useState<Layout[]>([]);
  const [selected,setSelected]=useState<string[]>([]),[areaSelected,setAreaSelected]=useState(''),[mask,setMask]=useState({areas:true,units:true,background:true,guides:true});
  const [snap,setSnap]=useState(true),[preview,setPreview]=useState(false),[dirty,setDirty]=useState(false),[saving,setSaving]=useState(false);
  const [autosave,setAutosave]=useState(true),[savedText,setSavedText]=useState(''),[error,setError]=useState('');
  const [delta,setDelta]=useState({x:0,y:0}),[dragging,setDragging]=useState<Drag|null>(null);
  const [drawKind,setDrawKind]=useState<Area['kind']|''>(''),[drawBox,setDrawBox]=useState<{x:number;y:number;w:number;h:number}|null>(null);
  const drawStart=useRef<{x:number;y:number;scale:number;rect:DOMRect}|null>(null);
  const [pricingText,setPricingText]=useState(JSON.stringify({seasonal:layout.seasonal,peakPeriods:layout.peakPeriods,zoneRules:layout.zoneRules,typeRules:layout.typeRules,sizePricing:layout.sizePricing,categoryFees:layout.categoryFees,weightFee:layout.weightFee,discount:layout.discount},null,2));
  const [versions,setVersions]=useState(initial.versions),[uploads,setUploads]=useState(initial.media);
  const drag=useRef<Drag|null>(null),offset=useRef({x:0,y:0}),current=useRef(layout),savingRef=useRef(false);
  current.current=layout;
  const unit=layout.units.find(row=>row.code===selected.at(-1));
  const area=layout.areas.find(row=>row.id===areaSelected);
  const image=uploads.find(row=>row.key===layout.background)?.visual;
  const assets={background:image,images:Object.fromEntries(layout.units.flatMap(row=>{const photo=uploads.find(item=>item.key===row.media);return photo?[[row.code,photo.visual]]:[];}))};
  function change(next:Layout) {
    setOlder(values=>[...values.slice(-29),current.current]);setNewer([]);
    setLayout(next);setDirty(true);setError('');
  }
  function undo(){
    if(!older.length||saving)return;
    setNewer(rows=>[layout,...rows]);setLayout(older.at(-1)!);setOlder(rows=>rows.slice(0,-1));setDirty(true);
  }
  function redo(){
    if(!newer.length||saving)return;
    setOlder(rows=>[...rows,layout]);setLayout(newer[0]);setNewer(rows=>rows.slice(1));setDirty(true);
  }
  async function persist(action:'draft'|'publish'|'restore',sourceVersion?:number) {
    if(savingRef.current)return;
    savingRef.current=true;setSaving(true);setError('');
    const snapshot=current.current;
    try{
      const data=await post('warehouses/'+warehouse+'/layout',{revision,action,layout:action==='restore'?undefined:snapshot,version:sourceVersion});
      setRevision(data.revision);setVersion(data.version);setDirty(current.current!==snapshot);setSavedText(action==='publish'?'Published version '+data.version:action==='restore'?'Version copied into the draft.':'Draft saved');
      if(action==='restore'){
        setOlder(rows=>[...rows,snapshot]);setNewer([]);setLayout(data.draft);setDirty(false);
        setPricingText(JSON.stringify({seasonal:data.draft.seasonal,categoryFees:data.draft.categoryFees,weightFee:data.draft.weightFee,discount:data.draft.discount},null,2));
      }
      if(action==='publish')setVersions(rows=>[{version:data.version,actorId:'',createdAt:new Date().toISOString()},...rows]);
    }catch(error){setError(textError(error));}
    finally{savingRef.current=false;setSaving(false);}
  }
  useEffect(()=>{
    if(!autosave||!dirty||saving||error)return;
    const timer=setTimeout(()=>void persist('draft'),2300);
    return()=>clearTimeout(timer);
  },[layout,dirty,autosave,saving,error,revision]);
  function place(item:Position|Area,kind:'unit'|'area',resize=false) {
    const shape='code' in item?item.code:item.id;
    return (event:PointerEvent<HTMLElement>)=>{
      if(event.button!==0)return;
      event.stopPropagation();
      event.currentTarget.focus();
      const targets=kind==='unit'?(event.shiftKey?(selected.includes(shape)?selected.filter(code=>code!==shape):[...selected,shape]):selected.includes(shape)?selected:[shape]):[shape];
      if(kind==='unit'){setSelected(targets);setAreaSelected('');}else{setAreaSelected(shape);setSelected([]);}
      if(event.shiftKey||!targets.length)return;
      const plane=event.currentTarget.closest('.floor-plane') as HTMLElement;
      const scale=plane.getBoundingClientRect().width/plane.offsetWidth;
      const next={id:event.pointerId,type:kind,resize,shape,x:event.clientX,y:event.clientY,scale,targets};
      drag.current=next;setDragging(next);offset.current={x:0,y:0};setDelta(offset.current);
      event.currentTarget.setPointerCapture(event.pointerId);
    };
  }
  const snapValue=(value:number)=>snap?Math.round(value/8)*8:Math.round(value);
  function move(event:PointerEvent<HTMLElement>){
    const point=drag.current;
    if(!point||point.id!==event.pointerId)return;
    offset.current={x:snapValue((event.clientX-point.x)/point.scale),y:snapValue((event.clientY-point.y)/point.scale)};
    setDelta(offset.current);
  }
  function transform<T extends Position|Area>(item:T,x:number,y:number,resize:boolean):T{
    if(resize)return {...item,w:Math.max(28,Math.min(layout.width-item.x,item.w+x)),h:Math.max(28,Math.min(layout.height-item.y,item.h+y))};
    return {...item,x:Math.max(0,Math.min(layout.width-item.w,item.x+x)),y:Math.max(0,Math.min(layout.height-item.h,item.y+y))};
  }
  function finish(event:PointerEvent<HTMLElement>){
    const point=drag.current;if(!point||point.id!==event.pointerId)return;
    const {x,y}=offset.current;
    drag.current=null;setDragging(null);setDelta({x:0,y:0});
    if(!x&&!y)return;
    change(point.type==='unit'?{...layout,units:layout.units.map(row=>point.targets.includes(row.code)?transform(row,x,y,point.resize):row)}:
      {...layout,areas:layout.areas.map(row=>point.targets.includes(row.id)?transform(row,x,y,point.resize):row)});
  }
  function itemStyle(item:Position|Area,kind:'unit'|'area') {
    const key='code' in item?item.code:item.id;
    const shaped=dragging?.type===kind&&dragging.targets.includes(key)?transform(item,delta.x,delta.y,dragging.resize):item;
    return {left:shaped.x,top:shaped.y,width:shaped.w,height:shaped.h,transform:'rotate('+shaped.rotation+'deg)'} as CSSProperties;
  }
  function nextCode(prefix='U') {
    let number=1;const used=new Set(layout.units.map(row=>row.code));
    while(used.has(prefix+'-'+String(number).padStart(2,'0')))number++;
    return prefix+'-'+String(number).padStart(2,'0');
  }
  function updateUnit(patch:Partial<Position>){
    if(!unit)return;
    change({...layout,units:layout.units.map(row=>row.code===unit.code?{...row,...patch}:row)});
  }
  function duplicate(){
    if(!selected.length)return;
    const ids=new Set(layout.units.map(row=>row.code)), copies=layout.units.filter(row=>selected.includes(row.code)).map(row=>{
      let number=2,code=row.code+'-'+number;
      while(ids.has(code))code=row.code+'-'+(++number);
      ids.add(code);
      return {...transform(row,12,12,false),code};
    });
    change({...layout,units:[...layout.units,...copies]});setSelected(copies.map(row=>row.code));
  }
  function bulk(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget),prefix=String(data.get('prefix')).trim(),count=Number(data.get('count')),columns=Number(data.get('columns'));
    const taken=new Set(layout.units.map(row=>row.code));
    const positions:Position[]=[];
    let number=1;
    for(let index=0;index<count;index++){
      while(taken.has(prefix+'-'+number))number++;
      const unit=newPosition(prefix+'-'+number,20+index%columns*66,65+Math.floor(index/columns)*59,String(data.get('type')) as Position['type']);
      if(unit.x+unit.w>layout.width||unit.y+unit.h>layout.height){setError('The grid does not fit. Increase canvas size or reduce rows.');return;}
      positions.push(unit);number++;
    }
    change({...layout,units:[...layout.units,...positions]});setSelected(positions.map(row=>row.code));
  }
  function applyBulk(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget),daily=String(data.get('daily')),monthly=String(data.get('monthly')),state=String(data.get('state')),
      zone=String(data.get('zone')).trim(),type=String(data.get('type')),tax=String(data.get('tax'));
    if(!selected.length)return;
    change({...layout,units:layout.units.map(row=>selected.includes(row.code)?{
      ...row,
      ...(daily?{daily:Number(daily)}:{}),
      ...(monthly?{monthly:Number(monthly)}:{}),
      ...(state?{state:state as Position['state']}:{}),
      ...(zone?{zone}:{}),
      ...(type?{type:type as Position['type']}:{}),
      ...(tax?{tax:Number(tax)}:{}),
    }:row)});
  }
  function renumberSelected(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!selected.length)return;
    const data=new FormData(event.currentTarget),prefix=String(data.get('prefix')).trim()||'U',start=Math.max(1,Number(data.get('start'))||1);
    const ordered=layout.units.filter(row=>selected.includes(row.code));
    const unselectedIds=new Set(layout.units.filter(row=>!selected.includes(row.code)).map(row=>row.code.toUpperCase()));
    let num=start;
    const renameMap=new Map<string,string>();
    for(const item of ordered){
      let candidate=prefix+'-'+String(num).padStart(2,'0');
      while(unselectedIds.has(candidate.toUpperCase())){num++;candidate=prefix+'-'+String(num).padStart(2,'0');}
      unselectedIds.add(candidate.toUpperCase());
      renameMap.set(item.code,candidate);
      num++;
    }
    change({...layout,units:layout.units.map(row=>renameMap.has(row.code)?{...row,code:renameMap.get(row.code)!}:row)});
    setSelected(ordered.map(row=>renameMap.get(row.code)!));
  }
  async function importFile(file:File){
    try{
      if(file.size>1_000_000)throw Error('Choose a file smaller than 1 MB.');
      const content=await file.text();
      if(file.name.toLowerCase().endsWith('.json')){change(layoutSchema.parse(JSON.parse(content)));setSelected([]);return;}
      const [header,...rows]=csvRows(content);
      if(!header?.includes('code')||rows.length>800)throw Error('Use the exported CSV column names with up to 800 rows.');
      const accepted=new Set(['x','y','w','h','width','length','height','capacity','weight','daily','monthly','tax','rotation']);
      const imported=rows.filter(row=>row.some(Boolean)).map(row=>{
        const parsed=Object.fromEntries(header.map((field,index)=>[field,row[index]?.trim()??'']));
        const clean=Object.fromEntries(Object.entries(parsed).filter(([key,value])=>fields.includes(key)&&value!=='').
          map(([key,value])=>[key,accepted.has(key)?Number(value):key==='features'?value.split('|'):value]));
        return positionSchema.parse({...newPosition(parsed.code),...clean});
      });
      change(layoutSchema.parse({...layout,units:[...layout.units,...imported]}));
    }catch(error){setError(textError(error));}
  }
  async function uploadPlan(file:File){
    if(asyncBusy.current)return;
    asyncBusy.current=true;setSaving(true);setError('');
    const form=new FormData();form.set('file',file);form.set('alt',initial.facility.title+' floor plan');
    try{
      const response=await fetch('/api/warehouses/'+warehouse+'/floor-plan',{method:'POST',body:form});
      const data=await response.json();if(!response.ok)throw Error(data.error);
      setUploads(rows=>[data,...rows]);change({...current.current,background:data.key});
    }catch(error){setError(textError(error));}
    finally{asyncBusy.current=false;setSaving(false);}
  }
  const asyncBusy=useRef(false);
  const exportCsv=()=>download(warehouse+'-positions.csv',[fields.join(','),...layout.units.map(row=>fields.map(field=>{
    const value=(row as unknown as Record<string,unknown>)[field];
    const text=String(Array.isArray(value)?value.join('|'):value??'').replace(/^[=+@\-]/,"'$&");
    return '"'+text.replaceAll('"','""')+'"';
  }).join(','))].join('\n'),'text/csv');
  const numeric=(label:string,key:keyof Position,minimum=0,maximum?:number,step=1)=><label key={key}>{label}<input type="number" min={minimum} max={maximum} step={step} value={unit?.[key] as number??''} onChange={event=>updateUnit({[key]:Number(event.target.value)})}/></label>;
  return <div className="layout-builder">
    <div className="panel layout-toolbar"><div><span className="kicker">Floor plan editor</span><h2>{initial.facility.title} <InfoTip tipKey="admin.wh.layoutSync"/></h2><p>{version?'Published version '+version:'No published layout yet'} · {layout.units.length} positions · {selected.length} selected — Published zones, racks, and bays render directly on the customer 2D &amp; 3D booking maps.</p></div>
      <div className="actions"><button className="button secondary small" type="button" aria-label="Undo" disabled={!older.length} onClick={undo}><Undo2 size={16}/></button>
        <button className="button secondary small" type="button" aria-label="Redo" disabled={!newer.length} onClick={redo}><Redo2 size={16}/></button>
        <button className="button secondary small" type="button" onClick={()=>setPreview(!preview)}>{preview?'Edit layout':'Preview draft'}</button>
        <button className="button secondary small" type="button" disabled={saving} onClick={()=>persist('draft')}><Save size={16}/> Save draft</button>
        <button className="button small" type="button" disabled={saving||!layout.units.length} onClick={()=>{if(confirm('Publish this floor plan for customer bookings?'))void persist('publish');}}>Publish layout <ArrowUpRight size={16}/></button></div>
    </div>
    <p role="status" className="muted">{saving?'Saving…':dirty?'Unsaved layout changes':savedText||'Drafts are visible only to warehouse administrators.'}</p>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {preview?<SpaceMapPicker warehouse={warehouse} title={initial.facility.title+' · Draft preview'} layout={layout} assets={assets} version={version} query={{}} preview signedIn={false}/>:
    <div className="layout-editor-grid">
      <div className="panel editor-canvas">
        <div className="actions">
          <button type="button" className="button secondary small" onClick={()=>{const code=nextCode();change({...layout,units:[...layout.units,newPosition(code)]});setSelected([code]);setAreaSelected('');}}><Plus size={16}/> Position</button>
          <select aria-label="Add layout area" className="builder-area-select" value="" onChange={event=>{
            if(!event.target.value)return;
            const kind=event.target.value as Area['kind'],id='area-'+crypto.randomUUID().slice(0,8);
            change({...layout,areas:[...layout.areas,{id,kind,label:kind,rotation:0,x:18,y:18,w:180,h:80,color:kind==='emergency'?'#f2c8ce':'#e2e5fb'}]});setAreaSelected(id);setSelected([]);
          }}><option value="">Add area…</option>{areaTypes.map(type=><option key={type}>{type}</option>)}</select>
          <select aria-label="Draw rectangular area" className="builder-area-select" value={drawKind} onChange={e=>setDrawKind(e.target.value as Area['kind']|'')}>
            <option value="">Draw rectangle…</option>{areaTypes.map(type=><option key={type} value={type}>Draw {type}</option>)}
          </select>
          <button type="button" className="button secondary small" onClick={duplicate} disabled={!selected.length}><Copy size={16}/> Duplicate</button>
          <button type="button" className="button secondary small" onClick={()=>{change({...layout,units:layout.units.filter(row=>!selected.includes(row.code)),areas:layout.areas.filter(row=>row.id!==areaSelected)});setAreaSelected('');setSelected([]);}}
            disabled={!selected.length&&!areaSelected}><Trash2 size={16}/> Remove</button>
          <button type="button" className="button secondary small" onClick={()=>setSelected(selected.length===layout.units.length?[]:layout.units.map(u=>u.code))}>{selected.length===layout.units.length&&layout.units.length?'Deselect all':'Select all'}</button>
          <button type="button" className="button secondary small" aria-pressed={snap} onClick={()=>setSnap(!snap)}><Grid3X3 size={16}/> Snapping</button>
        </div>
        <div className="layout-layers"><Layers3 size={16}/>{Object.entries(mask).map(([key,value])=><label className="inline-label" key={key}><input type="checkbox" checked={value} onChange={e=>setMask(state=>({...state,[key]:e.target.checked}))}/>{key}</label>)}
          <label className="inline-label"><input type="checkbox" checked={autosave} onChange={e=>setAutosave(e.target.checked)}/> Auto-save draft</label>
          <a className="text-link" href={'/admin/warehouses/'+warehouse+'/pricing'}>Pricing engine &rarr;</a></div>
        <FloorCanvas layout={layout} background={mask.background?image:undefined} label="Editable warehouse layout">
          {drawKind&&<div data-map-item style={{position:'absolute',inset:0,zIndex:9,cursor:'crosshair',touchAction:'none'}}
            onPointerDown={event=>{
              if(event.button!==0)return;
              const rect=event.currentTarget.getBoundingClientRect();
              const scale=rect.width/layout.width;
              const x=snapValue(Math.max(0,Math.min(layout.width-28,(event.clientX-rect.left)/scale)));
              const y=snapValue(Math.max(0,Math.min(layout.height-28,(event.clientY-rect.top)/scale)));
              drawStart.current={x,y,scale,rect};
              setDrawBox({x,y,w:28,h:28});
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={event=>{
              if(!drawStart.current)return;
              const {x:sx,y:sy,scale,rect}=drawStart.current;
              const cx=snapValue(Math.max(0,Math.min(layout.width,(event.clientX-rect.left)/scale)));
              const cy=snapValue(Math.max(0,Math.min(layout.height,(event.clientY-rect.top)/scale)));
              setDrawBox({x:Math.min(sx,cx),y:Math.min(sy,cy),w:Math.max(28,Math.abs(cx-sx)),h:Math.max(28,Math.abs(cy-sy))});
            }}
            onPointerUp={()=>{
              if(!drawStart.current||!drawBox){drawStart.current=null;setDrawBox(null);return;}
              const kind=drawKind as Area['kind'],id='area-'+crypto.randomUUID().slice(0,8);
              change({...layout,areas:[...layout.areas,{id,kind,label:kind,rotation:0,...drawBox,color:kind==='emergency'?'#f2c8ce':'#e2e5fb'}]});
              setAreaSelected(id);setSelected([]);drawStart.current=null;setDrawBox(null);setDrawKind('');
            }}>{drawBox&&<div style={{position:'absolute',left:drawBox.x,top:drawBox.y,width:drawBox.w,height:drawBox.h,border:'2px dashed #5849d0',background:'#5849d022',borderRadius:8}}/>}</div>}
          {mask.guides&&dragging&&<><div className="builder-guide-x" style={{left:Math.max(0,((dragging.type==='unit'?unit?.x:area?.x)??0)+delta.x)}}/><div className="builder-guide-y" style={{top:Math.max(0,((dragging.type==='unit'?unit?.y:area?.y)??0)+delta.y)}}/></>}
          {mask.areas&&layout.areas.map(row=><div data-map-item key={row.id} style={{...itemStyle(row,'area'),'--area-color':row.color} as CSSProperties} className={'builder-area area-'+row.kind+(areaSelected===row.id?' chosen':'')}>
            <button type="button" aria-label={'Select '+row.label} onPointerDown={place(row,'area')} onPointerMove={move} onPointerUp={finish} onClick={()=>{setAreaSelected(row.id);setSelected([]);}}>{row.label}</button>
            {areaSelected===row.id&&<button className="resize-handle" type="button" aria-label={'Resize '+row.label} onPointerDown={place(row,'area',true)} onPointerMove={move} onPointerUp={finish}/>}</div>)}
          {mask.units&&layout.units.map(row=><div data-map-item className={'builder-unit state-'+(selected.includes(row.code)?'selected':row.state==='open'?'available':row.state)} key={row.code} style={itemStyle(row,'unit')}>
            <button type="button" className="builder-unit-body" aria-pressed={selected.includes(row.code)} aria-label={'Select '+row.code} onPointerDown={place(row,'unit')} onPointerMove={move} onPointerUp={finish}
              onClick={event=>{if(event.detail===0){setSelected([row.code]);setAreaSelected('');}}} onKeyDown={event=>{
                const directions:Record<string,[number,number]>={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]};
                const direction=directions[event.key];if(direction){event.preventDefault();change({...layout,units:layout.units.map(item=>item.code===row.code?transform(item,...direction,event.shiftKey):item)});}
              }}>{row.code}</button>
            {selected.includes(row.code)&&<button className="resize-handle" type="button" aria-label={'Resize '+row.code} onPointerDown={place(row,'unit',true)} onPointerMove={move} onPointerUp={finish}/>}</div>)}
        </FloorCanvas>
        <p className="muted">Drag to reposition. Drag a corner to resize. Shift-click to select several positions. Arrow keys move focused positions.</p>
      </div>
      <aside className="panel layout-inspector">
        <h3>{unit?.code??area?.label??'Layout settings'}</h3>
        {unit&&<>
          <label>Position ID<input key={unit.code} defaultValue={unit.code} onBlur={event=>{
            const code=event.target.value.trim();if(code&&code!==unit.code&&!layout.units.some(row=>row.code===code)){updateUnit({code});setSelected([code]);}
          }}/></label>
          <label>Storage type<select value={unit.type} onChange={e=>updateUnit({type:e.target.value as Position['type']})}>{storageTypes.map(type=><option key={type} value={type}>{typeLabel[type]}</option>)}</select></label>
          <label>Zone<input value={unit.zone} onChange={e=>updateUnit({zone:e.target.value})}/></label>
          <label>Availability<select value={unit.state} onChange={e=>updateUnit({state:e.target.value as Position['state']})}><option value="open">Bookable</option><option value="unavailable">Unavailable</option><option value="maintenance">Maintenance</option><option value="reserved">Admin reserved</option></select></label>
          <div className="split">{numeric('Width (ft)','width',.1,500,.1)}{numeric('Length (ft)','length',.1,500,.1)}{numeric('Height (ft)','height',.1,100,.1)}
            {numeric('Weight (kg)','weight',.1,1000000,.1)}{numeric('Quantity capacity','capacity',1)}{numeric('Rotation (°)','rotation',0,359)}
            {numeric('Monthly rate (₹)','monthly',0,2000000,.01)}
            <label>Daily rate (₹)<input type="number" min="0" step=".01" value={unit.daily??''} placeholder="Disabled" onChange={e=>updateUnit({daily:e.target.value===''?null:Number(e.target.value)})}/></label>
            <label>GST % override<input type="number" min="0" max="100" step=".1" value={unit.tax??''} placeholder="Warehouse tax" onChange={e=>updateUnit({tax:e.target.value===''?null:Number(e.target.value)})}/></label>
            {numeric('Map width','w',28)}{numeric('Map height','h',28)}</div>
          <label>Features (one per line)<textarea key={unit.code+'-features'} defaultValue={unit.features.join('\n')} rows={2} onBlur={e=>updateUnit({features:e.target.value.split('\n').filter(Boolean)})}/></label>
          <label>Position image<select value={unit.media??''} onChange={e=>updateUnit({media:e.target.value||undefined})}><option value="">No image</option>{uploads.filter(row=>row.published).map(row=><option key={row.key} value={row.key}>{row.title}</option>)}</select></label>
        </>}
        {area&&<><label>Label<input value={area.label} onChange={e=>change({...layout,areas:layout.areas.map(row=>row.id===area.id?{...row,label:e.target.value}:row)})}/></label>
          <label>Area color<input type="color" value={area.color} onChange={e=>change({...layout,areas:layout.areas.map(row=>row.id===area.id?{...row,color:e.target.value}:row)})}/></label></>}
        <hr/>
        <div className="split"><label>Canvas width<input type="number" value={layout.width} min={480} max={4000} onChange={e=>change({...layout,width:Number(e.target.value)})}/></label>
          <label>Canvas height<input type="number" value={layout.height} min={360} max={3000} onChange={e=>change({...layout,height:Number(e.target.value)})}/></label></div>
        <label>Floor plan image<select value={layout.background??''} onChange={e=>change({...layout,background:e.target.value||null})}><option value="">Grid background</option>{uploads.filter(row=>row.published||row.key===layout.background).map(row=><option key={row.key} value={row.key}>{row.title}</option>)}</select></label>
        <label>Upload floor plan (including SVG)<input type="file" accept="image/svg+xml,image/png,image/jpeg,image/webp,image/avif" disabled={saving} onChange={e=>{const file=e.target.files?.[0];if(file){void uploadPlan(file);e.target.value='';}}}/></label>
      </aside>
    </div>}
    <div className="layout-editor-extras">
      <details className="panel"><summary>Bulk create positions</summary><form className="form" onSubmit={bulk}><label>ID prefix<input name="prefix" required pattern="[A-Za-z0-9_-]{1,20}" defaultValue="P"/></label>
        <div className="split"><label>Positions<input name="count" type="number" min="1" max="100" defaultValue="12" required/></label><label>Columns<input name="columns" type="number" min="1" max="30" defaultValue="6" required/></label></div>
        <label>Unit type<select name="type">{storageTypes.map(type=><option key={type} value={type}>{typeLabel[type]}</option>)}</select></label><button className="button small">Add grid</button></form></details>
      <details className="panel"><summary>Bulk prices, zones &amp; statuses</summary><form className="form" onSubmit={applyBulk}>
        <p>{selected.length} selected. Leave a field blank to retain its value.</p>
        <div className="split"><label>Daily rate (₹)<input name="daily" type="number" min="0" step=".01"/></label><label>Monthly rate (₹)<input name="monthly" type="number" min="0" step=".01"/></label>
          <label>Zone<input name="zone" placeholder="e.g. Zone A"/></label><label>Tax %<input name="tax" type="number" min="0" max="100" step=".1"/></label></div>
        <div className="split"><label>Storage type<select name="type"><option value="">Keep current</option>{storageTypes.map(type=><option key={type} value={type}>{typeLabel[type]}</option>)}</select></label>
        <label>Status<select name="state"><option value="">Keep current</option><option value="open">Bookable</option><option value="maintenance">Maintenance</option><option value="reserved">Admin reserved</option><option value="unavailable">Unavailable</option></select></label></div><button className="button small" disabled={!selected.length}>Apply to selected</button></form>
        <form className="form" style={{marginTop:10}} onSubmit={renumberSelected}><h4>Renumber selected units</h4><div className="split"><label>Prefix<input name="prefix" defaultValue="A" required pattern="[A-Za-z0-9_-]{1,20}"/></label><label>Start at<input name="start" type="number" min="1" defaultValue="1" required/></label></div><button className="button secondary small" disabled={!selected.length}>Renumber selected</button></form></details>
      <details className="panel"><summary>Import and export</summary><div className="form"><div className="actions">
        <button type="button" className="button secondary small" onClick={exportCsv}><Download size={16}/> Positions CSV</button>
        <button type="button" className="button secondary small" onClick={()=>download(warehouse+'-layout.json',JSON.stringify(layout,null,2),'application/json')}>Layout JSON</button></div>
        <label>Import positions CSV or replace draft from JSON<input type="file" accept=".csv,.json" onChange={event=>{const file=event.target.files?.[0];if(file){void importFile(file);event.target.value='';}}}/></label></div></details>
      <details className="panel"><summary><History size={16}/> Published versions</summary>{versions.length?<ul>{versions.map(row=><li key={row.version}>Version {row.version} · {row.createdAt.slice(0,10)} <button type="button" className="text-link" disabled={saving} onClick={()=>persist('restore',row.version)}>Restore to draft</button></li>)}</ul>:<p>Publish a layout to start its history.</p>}</details>
      <details className="panel"><summary>Seasonal and surcharge rules</summary><label>Pricing rules (JSON)<textarea value={pricingText} onChange={e=>setPricingText(e.target.value)} rows={8}/></label>
        <p>Seasonal rules take a date range and multiplier. Category fees and weight fees are in INR. Discount is a percentage.</p>
        <button type="button" className="button secondary small" onClick={()=>{try{change(layoutSchema.parse({...layout,...JSON.parse(pricingText)}));}catch(error){setError(textError(error));}}}>Apply draft rules</button></details>
    </div>
  </div>;
}
