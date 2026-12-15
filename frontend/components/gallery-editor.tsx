'use client';

import {useState} from 'react';
import {ArrowDown,ArrowUp,ArrowUpRight,ImagePlus,Star,X} from 'lucide-react';
import type {Visual} from '@shared/visuals';
import {ImageFrame} from './cinematic';
import {post,Status,useJob} from './interactive';

type GalleryImage={key:string;title:string;image?:Visual;published?:boolean};
type Variant={key:string;title:string;imageMedia?:string};
type Operation='cover'|'earlier'|'later'|'remove'|'remove-thumbnail';

export function GalleryEditor({kind,reference,available,assigned,thumbnail,variants=[]}:{
  kind:string;reference:string;available:GalleryImage[];assigned:GalleryImage[];thumbnail?:GalleryImage;variants?:Variant[];
}) {
  const job=useJob();
  const [selected,setSelected]=useState('');
  const [placement,setPlacement]=useState('append');
  function manage(key:string,operation:Operation) {
    void job.run(async()=>{
      await post('media-library/gallery',{kind,reference,key,operation});
      window.location.reload();
    });
  }
  return <section className="panel form gallery-editor">
    <div><h3>{kind==='warehouse'?'Warehouse gallery':'Images and gallery'}</h3>
      <p>The first gallery image is the featured image. A listing thumbnail can use a different crop or photo.</p>
    </div>
    {assigned.length>0&&<ul className="gallery-editor-list">{assigned.map((asset,index)=><li key={asset.key}>
      <span className="gallery-editor-thumb"><ImageFrame image={asset.image} sizes="62px"/></span>
      <span><strong>{asset.title}</strong>{index===0&&<small>Featured image</small>}{asset.published===false&&<small>Hidden</small>}</span>
      <div className="gallery-editor-actions">
        <button type="button" className="icon-btn" aria-label={'Feature '+asset.title} title="Make featured" disabled={job.busy||index===0} onClick={()=>manage(asset.key,'cover')}><Star size={16}/></button>
        <button type="button" className="icon-btn" aria-label={'Move '+asset.title+' up'} disabled={job.busy||index===0} onClick={()=>manage(asset.key,'earlier')}><ArrowUp size={16}/></button>
        <button type="button" className="icon-btn" aria-label={'Move '+asset.title+' down'} disabled={job.busy||index===assigned.length-1} onClick={()=>manage(asset.key,'later')}><ArrowDown size={16}/></button>
        <button type="button" className="icon-btn" aria-label={'Remove '+asset.title+' from gallery'} disabled={job.busy} onClick={()=>manage(asset.key,'remove')}><X size={16}/></button>
      </div>
    </li>)}</ul>}
    {thumbnail&&<div className="gallery-editor-thumbnail">
      <span className="gallery-editor-thumb"><ImageFrame image={thumbnail.image} sizes="62px"/></span>
      <span><strong>Listing thumbnail</strong><small>{thumbnail.title}</small></span>
      <button type="button" className="icon-btn" aria-label="Remove listing thumbnail" disabled={job.busy} onClick={()=>manage(thumbnail.key,'remove-thumbnail')}><X size={16}/></button>
    </div>}
    {variants.some(variant=>variant.imageMedia)&&<ul className="gallery-editor-variants">
      {variants.filter(variant=>variant.imageMedia).map(variant=><li key={variant.key}>{variant.title} · {available.find(photo=>photo.key===variant.imageMedia)?.title??'Image unavailable'}</li>)}
    </ul>}
    {available.length>0&&<form className="gallery-editor-controls" onSubmit={event=>{
      event.preventDefault();
      void job.run(async()=>{
        await post('media-library/assign/'+selected,{kind,reference,slot:placement});
        window.location.reload();
      });
    }}>
      <label>Choose an image<select required value={selected} onChange={event=>setSelected(event.target.value)}>
        <option value="">Select from the media library</option>{available.map(asset=><option key={asset.key} value={asset.key}>{asset.title}{asset.published?'':' (hidden)'}</option>)}
      </select></label>
      <label>Placement<select value={placement} onChange={event=>setPlacement(event.target.value)}>
        <option value="append">Add to gallery</option><option value="cover">Feature image</option>
        {kind!=='warehouse'&&<option value="thumbnail">Listing thumbnail</option>}
        {variants.map(variant=><option key={variant.key} value={'variant:'+variant.key}>Variant · {variant.title}</option>)}
      </select></label>
      <button className="button secondary" disabled={job.busy||!selected}><ImagePlus size={16}/> Assign image</button>
    </form>}
    <a href="/admin/media" className="text-link">Upload, replace or crop photos in Media Library <ArrowUpRight size={15}/></a>
    <Status job={job}/>
  </section>;
}
