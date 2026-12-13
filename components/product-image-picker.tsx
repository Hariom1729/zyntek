'use client';

import {useEffect,useId,useMemo,useRef,useState,type ClipboardEvent,type DragEvent} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  FolderOpen,
  Globe,
  Images,
  Link2,
  Loader2,
  Search,
  Star,
  UploadCloud,
  X,
} from 'lucide-react';
import {post} from './interactive';

export type PickerMediaItem={
  key:string;
  title:string;
  src:string;
  alt?:string;
  folder?:string;
};

type GoogleSearchItem={
  title:string;
  thumbnailUrl:string;
  imageUrl:string;
  width:number;
  height:number;
  sourceDomain:string;
  contextLink:string;
};

type PickerTab='upload'|'google'|'library';

function fallbackThumbSrc(key:string) {
  return `/api/media-file/${encodeURIComponent(key)}/desktop`;
}

export function ProductImagePicker({
  mode,
  label='Product Images',
  productTitle='',
  mediaKeys,
  availableMedia,
  maxImages=8,
  disabled=false,
  onChange,
  onAssetAdded,
}:{
  mode:'admin'|'seller';
  label?:string;
  productTitle?:string;
  mediaKeys:string[];
  availableMedia:PickerMediaItem[];
  maxImages?:number;
  disabled?:boolean;
  onChange:(nextKeys:string[])=>void;
  onAssetAdded:(asset:PickerMediaItem)=>void;
}) {
  const inputId=useId();
  const fileRef=useRef<HTMLInputElement|null>(null);
  const [tab,setTab]=useState<PickerTab>('upload');
  const [dragging,setDragging]=useState(false);
  const [busy,setBusy]=useState(false);
  const [statusMsg,setStatusMsg]=useState('');
  const [errorMsg,setErrorMsg]=useState('');

  // Google Search / URL import state
  const [googleQuery,setGoogleQuery]=useState(productTitle.trim());
  const [googleLoading,setGoogleLoading]=useState(false);
  const [googleConfigured,setGoogleConfigured]=useState<boolean|null>(null);
  const [googleHref,setGoogleHref]=useState('https://www.google.com/search?tbm=isch&q=');
  const [googleResults,setGoogleResults]=useState<GoogleSearchItem[]>([]);
  const [googleUrl,setGoogleUrl]=useState('');
  const [importingUrl,setImportingUrl]=useState('');

  // Library filter state
  const [libraryFilter,setLibraryFilter]=useState('');

  useEffect(()=>{
    if(!googleQuery&&productTitle.trim())setGoogleQuery(productTitle.trim());
  },[productTitle,googleQuery]);

  const mediaMap=useMemo(()=>new Map(availableMedia.map(item=>[item.key,item])),[availableMedia]);

  function attachKeys(addedKeys:string[]) {
    if(!addedKeys.length)return;
    if(maxImages===1) {
      onChange([addedKeys[addedKeys.length-1]]);
      return;
    }
    const merged=[...mediaKeys];
    for(const k of addedKeys) {
      if(!merged.includes(k))merged.push(k);
    }
    onChange(merged.slice(0,maxImages));
  }

  async function uploadFiles(files:FileList|File[]) {
    if(disabled||!files.length)return;
    const list=[...files].filter(f=>f.type.startsWith('image/')||/\.(jpe?g|png|webp|avif)$/i.test(f.name));
    if(!list.length) {
      setErrorMsg('Choose JPEG, PNG, WebP, or AVIF image files.');
      return;
    }
    const remainingSlots=maxImages===1?1:Math.max(1,maxImages-mediaKeys.length);
    const batch=list.slice(0,remainingSlots);

    setBusy(true);
    setErrorMsg('');
    setStatusMsg(`Uploading ${batch.length} image${batch.length>1?'s':''}…`);
    const uploadedKeys:string[]=[];
    try {
      for(const file of batch) {
        const form=new FormData();
        form.set('file',file);
        const fallbackTitle=(productTitle?`${productTitle} — `:'')+file.name.replace(/\.[a-z0-9]{1,8}$/i,'').replace(/[-_]+/g,' ').trim();
        form.set('title',fallbackTitle.slice(0,150)||'Product image');
        form.set('alt',(productTitle||fallbackTitle||'Product image').slice(0,250));
        form.set('folder',mode==='seller'?'Seller Products':'Products');

        const res=await fetch('/api/media/upload',{method:'POST',body:form});
        const data=await res.json().catch(()=>({}));
        if(!res.ok)throw new Error(String(data.error||'Upload failed.'));
        const item:PickerMediaItem={
          key:String(data.key),
          title:String(data.title||'Product image'),
          alt:String(data.alt||data.title||'Product image'),
          src:String(data.src||fallbackThumbSrc(String(data.key))),
          folder:String(data.folder||'Products'),
        };
        onAssetAdded(item);
        uploadedKeys.push(item.key);
      }
      attachKeys(uploadedKeys);
      setStatusMsg(`Uploaded & attached ${uploadedKeys.length} image${uploadedKeys.length>1?'s':''}.`);
    } catch(err) {
      setErrorMsg((err as Error).message||'Could not upload image.');
      setStatusMsg('');
    } finally {
      setBusy(false);
      if(fileRef.current)fileRef.current.value='';
    }
  }

  function handleDrop(event:DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDragging(false);
    if(disabled||busy)return;
    if(event.dataTransfer.files?.length) {
      void uploadFiles(event.dataTransfer.files);
    }
  }

  function handlePaste(event:ClipboardEvent<HTMLDivElement>) {
    if(disabled||busy)return;
    const files:File[]=[];
    for(const item of event.clipboardData?.items??[]) {
      if(item.kind==='file'&&item.type.startsWith('image/')) {
        const f=item.getAsFile();
        if(f)files.push(f);
      }
    }
    if(files.length) {
      event.preventDefault();
      void uploadFiles(files);
    }
  }

  async function runGoogleSearch() {
    const q=(googleQuery||productTitle).trim();
    if(!q){setErrorMsg('Enter a product name or keyword to search Google Images.');return;}
    setGoogleLoading(true);
    setErrorMsg('');
    try {
      const res=await fetch(`/api/media/google-search?q=${encodeURIComponent(q)}`,{cache:'no-store'});
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new Error(String(data.error||'Google search failed.'));
      setGoogleConfigured(Boolean(data.configured));
      setGoogleHref(String(data.googleImagesUrl||`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`));
      setGoogleResults(Array.isArray(data.items)?data.items:[]);
      if(data.error)setErrorMsg(String(data.error));
    } catch(err) {
      setErrorMsg((err as Error).message||'Could not search Google Images.');
    } finally {
      setGoogleLoading(false);
    }
  }

  async function importRemoteUrl(rawUrl:string,customTitle?:string) {
    const targetUrl=rawUrl.trim();
    if(!targetUrl){setErrorMsg('Paste an HTTPS image link or Google Images URL first.');return;}
    if(disabled||busy)return;
    setImportingUrl(targetUrl);
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('Importing image from Google into ZYNTEK Media Library…');
    try {
      const data=await post('media/import-url',{
        url:targetUrl,
        title:(customTitle||productTitle||'Imported product image').slice(0,150),
        alt:(productTitle||customTitle||'Product image').slice(0,250),
        folder:mode==='seller'?'Seller Products':'Products',
      }) as {key:string;title:string;alt?:string;src:string;folder?:string};
      const item:PickerMediaItem={
        key:data.key,
        title:data.title,
        alt:data.alt,
        src:data.src||fallbackThumbSrc(data.key),
        folder:data.folder,
      };
      onAssetAdded(item);
      attachKeys([item.key]);
      if(targetUrl===googleUrl.trim())setGoogleUrl('');
      setStatusMsg('Imported & optimized Google image into gallery.');
    } catch(err) {
      setErrorMsg((err as Error).message||'Could not import image from URL.');
      setStatusMsg('');
    } finally {
      setImportingUrl('');
      setBusy(false);
    }
  }

  function makeCover(index:number) {
    if(disabled||index<=0||index>=mediaKeys.length)return;
    const next=[mediaKeys[index],...mediaKeys.filter((_,i)=>i!==index)];
    onChange(next);
  }

  function moveKey(index:number,delta:-1|1) {
    const target=index+delta;
    if(disabled||target<0||target>=mediaKeys.length)return;
    const next=[...mediaKeys];
    [next[index],next[target]]=[next[target],next[index]];
    onChange(next);
  }

  function removeKey(index:number) {
    if(disabled)return;
    onChange(mediaKeys.filter((_,i)=>i!==index));
  }

  function toggleLibraryKey(key:string) {
    if(disabled)return;
    if(mediaKeys.includes(key)) {
      onChange(mediaKeys.filter(k=>k!==key));
      return;
    }
    attachKeys([key]);
  }

  const filteredLibrary=useMemo(()=>{
    const q=libraryFilter.trim().toLowerCase();
    const list=q
      ?availableMedia.filter(m=>[m.title,m.alt,m.folder,m.key].join(' ').toLowerCase().includes(q))
      :availableMedia;
    return list.slice(0,48);
  },[availableMedia,libraryFilter]);

  const effectiveSearchHref=googleQuery.trim()
    ?`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(googleQuery.trim())}`
    :googleHref;

  return <div className="pip-box" onPaste={handlePaste}>
    <div className="pip-head">
      <div className="pip-title-col">
        <strong>{label}</strong>
        <small className="muted tabular-nums">
          {mediaKeys.length}/{maxImages} selected · System upload, drag &amp; drop, clipboard paste, or Google
        </small>
      </div>
      <div className="pip-tabs" role="tablist" aria-label="Image source options">
        <button type="button" role="tab" aria-selected={tab==='upload'} className={'pip-tab'+(tab==='upload'?' is-active':'')}
          onClick={()=>setTab('upload')}>
          <UploadCloud size={14}/> Upload / Drop
        </button>
        <button type="button" role="tab" aria-selected={tab==='google'} className={'pip-tab'+(tab==='google'?' is-active':'')}
          onClick={()=>{setTab('google');if(googleConfigured===null&&(googleQuery||productTitle).trim())void runGoogleSearch();}}>
          <Globe size={14}/> From Google
        </button>
        <button type="button" role="tab" aria-selected={tab==='library'} className={'pip-tab'+(tab==='library'?' is-active':'')}
          onClick={()=>setTab('library')}>
          <Images size={14}/> {mode==='seller'?'My Images':'Library'} ({availableMedia.length})
        </button>
      </div>
    </div>

    {tab==='upload'&&<div
      className={'pip-dropzone'+(dragging?' is-dragging':'')+(disabled?' is-disabled':'')}
      onDragEnter={e=>{e.preventDefault();if(!disabled)setDragging(true);}}
      onDragOver={e=>{e.preventDefault();if(!disabled)setDragging(true);}}
      onDragLeave={e=>{e.preventDefault();setDragging(false);}}
      onDrop={handleDrop}
    >
      <UploadCloud size={22} aria-hidden="true"/>
      <div className="pip-drop-copy">
        <strong>{busy?'Processing image…':'Drag & drop product photos here, or paste from clipboard'}</strong>
        <span>JPEG, PNG, WebP or AVIF · up to 10 MB · Auto-optimized to WebP</span>
      </div>
      <label className="button secondary small pip-file-btn" htmlFor={inputId}>
        <FolderOpen size={14}/> Choose from System
      </label>
      <input
        ref={fileRef}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        multiple={maxImages>1}
        disabled={disabled||busy}
        className="sr-only"
        onChange={e=>{if(e.target.files?.length)void uploadFiles(e.target.files);}}
      />
    </div>}

    {tab==='google'&&<div className="pip-google-panel">
      <div className="pip-google-bar">
        <input
          type="text"
          value={googleQuery}
          disabled={disabled||googleLoading}
          onChange={e=>setGoogleQuery(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void runGoogleSearch();}}}
          placeholder="Search product photos on Google (e.g. corrugated shipping cartons)…"
          aria-label="Search Google Images query"
        />
        <button type="button" className="button secondary small" disabled={disabled||googleLoading} onClick={()=>void runGoogleSearch()}>
          {googleLoading?<Loader2 size={14} className="pip-spin"/>:<Search size={14}/>} Search Google
        </button>
        <a className="button secondary small" href={effectiveSearchHref} target="_blank" rel="noopener noreferrer">
          Open Google Images <ExternalLink size={13}/>
        </a>
      </div>

      {googleResults.length>0&&<div className="pip-google-grid">
        {googleResults.map((item,idx)=>{
          const isImporting=importingUrl===item.imageUrl;
          return <button
            key={item.imageUrl+idx}
            type="button"
            className="pip-google-tile"
            disabled={disabled||busy}
            onClick={()=>void importRemoteUrl(item.imageUrl,item.title)}
            title={`Import from ${item.sourceDomain||'Google'}`}
          >
            <img src={item.thumbnailUrl} alt={item.title} loading="lazy"/>
            <span className="pip-google-cap">
              {isImporting?'Importing…':(item.sourceDomain||'Use Image')}
            </span>
          </button>;
        })}
      </div>}

      <div className="pip-url-row">
        <div className="pip-url-input-wrap">
          <Link2 size={14} aria-hidden="true"/>
          <input
            type="url"
            value={googleUrl}
            disabled={disabled||busy}
            onChange={e=>setGoogleUrl(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void importRemoteUrl(googleUrl);}}}
            placeholder="Paste Google Image URL (or copy link address from Google Images)…"
            aria-label="Paste Google Image URL"
          />
        </div>
        <button type="button" className="button small" disabled={disabled||busy||!googleUrl.trim()} onClick={()=>void importRemoteUrl(googleUrl)}>
          {busy&&importingUrl===googleUrl.trim()?<Loader2 size={14} className="pip-spin"/>:<Check size={14}/>} Import URL
        </button>
      </div>
      {googleConfigured===false&&<p className="pip-hint muted">
        Tip: Click <strong>Open Google Images</strong> above, right-click any product photo → <em>Copy image address</em> (or <em>Copy image</em> and press <kbd>Ctrl+V</kbd> / <kbd>⌘V</kbd> here) to attach &amp; host it permanently in ZYNTEK.
      </p>}
    </div>}

    {tab==='library'&&<div className="pip-library-panel">
      <div className="pip-lib-search">
        <Search size={14} aria-hidden="true"/>
        <input
          type="search"
          value={libraryFilter}
          onChange={e=>setLibraryFilter(e.target.value)}
          placeholder={mode==='seller'?'Search your uploaded images…':'Search Media Library…'}
          aria-label="Filter image library"
        />
      </div>
      {filteredLibrary.length===0?<p className="muted" style={{margin:0,fontSize:'.83rem'}}>
        {mode==='seller'?'No uploaded images yet. Use Upload / Drop or From Google to add your first product image.':'No matching media assets found.'}
      </p>:
      <div className="pip-library-grid">
        {filteredLibrary.map(asset=>{
          const selected=mediaKeys.includes(asset.key);
          return <button
            key={asset.key}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            className={'pip-lib-tile'+(selected?' is-selected':'')}
            onClick={()=>toggleLibraryKey(asset.key)}
            title={asset.title}
          >
            <img src={asset.src||fallbackThumbSrc(asset.key)} alt={asset.alt||asset.title} loading="lazy"/>
            {selected&&<span className="pip-lib-check"><Check size={12}/></span>}
            <span className="pip-lib-title">{asset.title}</span>
          </button>;
        })}
      </div>}
    </div>}

    {(errorMsg||statusMsg)&&<div className={errorMsg?'pip-status is-error':'pip-status is-ok'} role="status">
      {errorMsg||statusMsg}
    </div>}

    {mediaKeys.length>0&&<div className="pip-gallery" aria-label="Attached product images">
      {mediaKeys.map((key,idx)=>{
        const meta=mediaMap.get(key);
        const src=meta?.src||fallbackThumbSrc(key);
        const title=meta?.title||key;
        return <div key={key} className={'pip-thumb-card'+(idx===0?' is-cover':'')}>
          <img src={src} alt={meta?.alt||title}/>
          {idx===0&&<span className="pip-cover-badge">Cover</span>}
          {!disabled&&<div className="pip-thumb-actions">
            {idx>0&&<button type="button" className="pip-act-btn" title="Set as Cover" aria-label={`Make ${title} cover`} onClick={()=>makeCover(idx)}>
              <Star size={12}/>
            </button>}
            {idx>0&&<button type="button" className="pip-act-btn" title="Move Left" aria-label={`Move ${title} left`} onClick={()=>moveKey(idx,-1)}>
              <ArrowLeft size={12}/>
            </button>}
            {idx<mediaKeys.length-1&&<button type="button" className="pip-act-btn" title="Move Right" aria-label={`Move ${title} right`} onClick={()=>moveKey(idx,1)}>
              <ArrowRight size={12}/>
            </button>}
            <button type="button" className="pip-act-btn is-danger" title="Remove image" aria-label={`Remove ${title}`} onClick={()=>removeKey(idx)}>
              <X size={12}/>
            </button>
          </div>}
        </div>;
      })}
    </div>}
  </div>;
}
