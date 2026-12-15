'use client';
import {useEffect,useId,useState,type FormEvent,type PointerEvent} from 'react';
import {ArrowUpRight,Check,Crop,Folder,ImagePlus,Images,Search,UploadCloud} from 'lucide-react';
import {siteImageSlots,type Visual} from '@shared/visuals';
import {ImageFrame} from './cinematic';
import {post,Status,useJob} from './interactive';
import {FieldHint,InfoTip} from './dashboard-clarity';
type Focal={x:number;y:number};
type Asset={
  key:string;title:string;alt:string;caption?:string;source?:string;folder?:string;tags?:string[];published:boolean;archived?:boolean;
  width?:number;height?:number;originalBytes?:number;desktopBytes?:number;mobileBytes?:number;desktopCrop?:Focal;mobileCrop?:Focal;visual?:Visual;
  uses:{label:string;href:string}[];
};
type Destination={kind:string;key:string;title:string};
const centre={x:.5,y:.5};
const bytes=(value?:number)=>value?Math.round(value/1024)+' KB':'—';
const categories:Record<string,string>={product:'Product gallery',service:'Service page',warehouse:'Warehouse gallery',blog:'Resource or case study',testimonial:'Testimonial portrait',chatbot:'Chatbot avatar',settings:'Website and dashboard',profile:'Customer profile image'};
function focalStyle(focal:Focal) {return {objectPosition:`${focal.x*100}% ${focal.y*100}%`};}
export function MediaUploader({record,onSaved}:{record?:Asset;onSaved:(asset:Asset)=>void}) {
  const input=useId(),job=useJob(),[file,setFile]=useState<File|null>(null),[url,setUrl]=useState(''),
    [desktop,setDesktop]=useState<Focal>(record?.desktopCrop??centre),[mobile,setMobile]=useState<Focal>(record?.mobileCrop??centre),
    [progress,setProgress]=useState(0),[drag,setDrag]=useState(false),[cropMode,setCropMode]=useState<'desktop'|'mobile'>('desktop');
  useEffect(()=>{if(!file){setUrl('');return;}const preview=URL.createObjectURL(file);setUrl(preview);return()=>URL.revokeObjectURL(preview);},[file]);
  const apply=(point:Focal)=>cropMode==='desktop'?setDesktop(point):setMobile(point);
  const focal=cropMode==='desktop'?desktop:mobile;
  const preview=url||(record?.visual?.src?.replace('/desktop?','/source?')??'');
  const setPoint=(event:PointerEvent<HTMLDivElement>)=>{const rect=event.currentTarget.getBoundingClientRect();apply({x:Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width)),y:Math.min(1,Math.max(0,(event.clientY-rect.top)/rect.height))});};
  function upload(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    if(!record&&!file){void job.run(async()=>{throw Error('Choose a photo before uploading.');});return;}
    const metadata={
      title:fields.get('title'),alt:fields.get('alt'),caption:fields.get('caption'),source:fields.get('source'),folder:fields.get('folder'),
      tags:String(fields.get('tags')??'').split(',').map(value=>value.trim()).filter(Boolean),
      published:fields.get('published')==='on',desktopCrop:desktop,mobileCrop:mobile,
    };
    const uploadBody=new FormData();
    uploadBody.set('metadata',JSON.stringify(metadata));
    if(file)uploadBody.set('file',file);
    setProgress(0);
    void job.run(async()=>{
      const result=await new Promise<any>((resolve,reject)=>{
        const xhr=new XMLHttpRequest();
        xhr.open('POST','/api/media-library'+(record?'/'+record.key:''));
        xhr.upload.onprogress=event=>{if(event.lengthComputable)setProgress(Math.round(event.loaded/event.total*100));};
        xhr.onerror=()=>reject(Error('Upload interrupted. Try again.'));
        xhr.onload=()=>{
          let data;try{data=JSON.parse(xhr.responseText);}catch{reject(Error('The server could not process this image.'));return;}
          if(xhr.status<200||xhr.status>=300){reject(Error(data.error));return;}
          resolve(data);
        };
        xhr.send(uploadBody);
      });
      onSaved({...result,uses:record?.uses??[],visual:{src:'/api/media-file/'+result.key+'/desktop?v='+(result.revision??'stock')+'&preview=1',mobile:'/api/media-file/'+result.key+'/mobile?v='+(result.revision??'stock')+'&preview=1',alt:result.alt,caption:result.caption,managed:true}});
      setFile(null);
      return record?'Image changes saved.':'Image uploaded and optimized.';
    });
  }
  return <form className="panel form media-editor" onSubmit={upload}>
    <h3>{record?'Edit image':'Upload image'}</h3>
    <label className={'media-drop'+(drag?' dragging':'')} htmlFor={input} onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);setFile(e.dataTransfer.files?.[0]??null);}}>
      <UploadCloud size={22}/><strong>{file?.name??(record?'Choose or drop a replacement':'Choose or drop a photo')}</strong><span>JPEG, PNG, WebP or AVIF · up to 12 MB</span>
      <input id={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>setFile(e.target.files?.[0]??null)}/>
    </label>
    {preview&&<div className="crop-editor">
      <div className="crop-options"><span><Crop size={16}/> Crop focal point <InfoTip tipKey="admin.media.focal"/></span><div className="actions">{(['desktop','mobile'] as const).map(mode=><button key={mode} className="button secondary small" type="button" aria-pressed={mode===cropMode}
        onClick={()=>setCropMode(mode)}>{mode==='desktop'?'Desktop':'Mobile'}</button>)}</div></div>
      <div className={'crop-preview '+cropMode} onPointerDown={setPoint}><img src={preview} alt={record?.alt??'Image awaiting alt text'} style={focalStyle(focal)}/><span style={{left:focal.x*100+'%',top:focal.y*100+'%'}} aria-hidden/></div>
      <div className="split"><label>Horizontal focus<input type="range" min="0" max="100" value={Math.round(focal.x*100)} onChange={e=>apply({...focal,x:Number(e.target.value)/100})}/></label>
      <label>Vertical focus<input type="range" min="0" max="100" value={Math.round(focal.y*100)} onChange={e=>apply({...focal,y:Number(e.target.value)/100})}/></label></div>
    </div>}
    <div className="split"><label>Title<input name="title" defaultValue={record?.title} required maxLength={150}/></label><label>Folder<input name="folder" defaultValue={record?.folder} maxLength={80}/></label></div>
    <label>Alt text<input name="alt" defaultValue={record?.alt} maxLength={250} required placeholder="Describe what the image shows"/><FieldHint hintKey="altText"/></label>
    <label>Caption<input name="caption" defaultValue={record?.caption} maxLength={400}/></label><label>Source URL<input name="source" type="url" defaultValue={record?.source} placeholder="https://"/></label><label>Tags, separated by commas<input name="tags" defaultValue={record?.tags?.join(', ')}/></label>
    <label className="inline-label"><input name="published" type="checkbox" defaultChecked={record?.published??false}/> Visible where assigned</label>
    {job.busy&&<div role="status"><progress aria-label="Upload progress" value={progress} max={100}/><span>{progress===100?' Optimizing WebP variants…':' Uploading '+progress+'%'}</span></div>}
    <button className="button" disabled={job.busy}>{job.busy?'Saving…':record?'Save image changes':'Upload and optimize'}</button><Status job={job}/>
  </form>;
}
export function MediaLibrary({initial,targets,initialKey}:{initial:Asset[];targets:Destination[];initialKey?:string}) {
  const [assets,setAssets]=useState(initial),[query,setQuery]=useState(''),[folder,setFolder]=useState(''),[usage,setUsage]=useState(''),[current,setCurrent]=useState<string|undefined>(initialKey),[panel,setPanel]=useState(!!initialKey);
  const [kind,setKind]=useState(targets.some(target=>target.kind==='settings')?'settings':targets[0]?.kind??''),job=useJob();
  const selected=assets.find(asset=>asset.key===current);
  const folders=[...new Set(assets.map(asset=>asset.folder).filter(Boolean))].sort();
  const filtered=assets.filter(asset=>(!folder||asset.folder===folder)&&(!usage||(usage==='assigned'?asset.uses.length>0:asset.uses.length===0))&&[asset.title,asset.alt,asset.folder,...(asset.tags??[])].join(' ').toLowerCase().includes(query.toLowerCase()));
  return <div className="media-library"><div className="media-toolbar"><label><Search size={17}/><span className="sr-only">Search images</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search titles, tags or alt text"/></label>
    <label><Folder size={17}/><span className="sr-only">Filter by folder</span><select value={folder} onChange={e=>setFolder(e.target.value)}><option value="">All folders</option>{folders.map(name=><option key={name}>{name}</option>)}</select></label>
    <label><span className="sr-only">Filter by usage</span><select value={usage} onChange={e=>setUsage(e.target.value)}><option value="">All usage</option><option value="assigned">Assigned</option><option value="unused">Unassigned</option></select></label>
    <button className="button" type="button" onClick={()=>{setCurrent(undefined);setPanel(true);}}><ImagePlus size={17}/> Upload image</button></div>
    <div className={'media-workspace'+(panel?' has-editor':'')}>
      <div>{filtered.length?<div className="media-grid">{filtered.map(asset=><button type="button" className="media-tile" aria-pressed={current===asset.key} key={asset.key} onClick={()=>{setCurrent(asset.key);setPanel(true);}}>
        <span className="media-thumb">{asset.visual?<ImageFrame image={asset.visual} sizes="240px"/>:<Images size={30}/>}</span><span className="media-tile-title">{asset.title}<small>{asset.published?'Visible':'Hidden'} · {asset.folder||'Unfiled'}</small></span></button>)}</div>:
        <div className="panel media-onboarding"><Images size={28}/><h3>{assets.length?'No matching images':'Manage your website photography'}</h3><p>{assets.length?'Change the search or folder filter.':'Upload photos and assign them to your homepage, products, services or dashboard.'}</p></div>}</div>
      {panel&&<div className="media-side"><MediaUploader key={selected?.key??'create'} record={selected?.visual?selected:undefined} onSaved={asset=>{
        setAssets(rows=>[asset,...rows.filter(row=>row.key!==asset.key)]);setCurrent(asset.key);
      }}/>
      {selected?.visual&&<div className="panel form media-assignment"><h3>Image usage</h3>
        <p>{selected.width} × {selected.height} · Desktop {bytes(selected.desktopBytes)} · Mobile {bytes(selected.mobileBytes)}{selected.originalBytes?' · Original '+bytes(selected.originalBytes):''}</p>
        {selected.source&&<a className="text-link" href={selected.source} target="_blank" rel="noreferrer">Photo source <ArrowUpRight size={14}/></a>}
        <div className="media-tags">{selected.tags?.map(tag=><span key={tag}>{tag}</span>)}</div>
        {selected.uses.length?<ul>{selected.uses.map((use,index)=><li key={index}><a className="text-link" href={use.href}>{use.label}<ArrowUpRight size={13}/></a></li>)}</ul>:<p>This image has no assignments.</p>}
        <form className="form" onSubmit={event=>{event.preventDefault();const data=Object.fromEntries(new FormData(event.currentTarget));void job.run(async()=>{await post('media-library/assign/'+selected.key,data);location.assign('/admin/media?asset='+selected.key);});}}>
          <label>Assign to<select name="kind" value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(categories).filter(([id])=>targets.some(target=>target.kind===id)).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
          <label>Destination<select name="reference" required>{targets.filter(target=>target.kind===kind).map(target=><option key={target.key} value={target.key}>{target.title}</option>)}</select></label>
          {['product','service','warehouse'].includes(kind)&&<label>Image placement<select name="slot"><option value="append">Add to gallery</option><option value="cover">Set as featured image</option>{kind!=='warehouse'&&<option value="thumbnail">Set as listing thumbnail</option>}</select></label>}
          {kind==='settings'&&<label>Image placement<select name="slot" required>{siteImageSlots.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
          <button className="button secondary" disabled={job.busy}><Check size={16}/> Assign image</button>
        </form>
        <button type="button" className="button secondary" disabled={job.busy} onClick={()=>{if(confirm('Remove this image from the library and hide it everywhere it is assigned?'))void job.run(async()=>{
          await post('media-library/archive/'+selected.key,{});setAssets(rows=>rows.filter(row=>row.key!==selected.key));setPanel(false);setCurrent(undefined);
        });}}>Delete image</button><Status job={job}/>
      </div>}</div>}
    </div></div>;
}
