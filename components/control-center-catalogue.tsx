'use client';

import {useMemo,useState} from 'react';
import {Archive,ArrowUpRight,Check,Package,Plus,Save,Search,SlidersHorizontal,Trash2} from 'lucide-react';
import type {ControlCenterData,MediaOption} from '@/lib/control-center';
import {rupees} from '@/lib/space-shared';
import {AdminDrawer} from './admin-drawer';
import {post,Status,useJob} from './interactive';
import {ProductImagePicker} from './product-image-picker';
import {pushToast} from './toast-provider';
import {InfoTip} from './dashboard-clarity';

type AnyRow=Record<string,any>;

function slugify(value:string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}

function resolveSingleMediaKey(row:AnyRow):string {
  if(typeof row.imageMedia==='string'&&row.imageMedia.trim())return row.imageMedia.trim();
  if(typeof row.thumbnailMedia==='string'&&row.thumbnailMedia.trim())return row.thumbnailMedia.trim();
  if(Array.isArray(row.media))return typeof row.media[0]==='string'?row.media[0].trim():'';
  if(typeof row.media==='string')return row.media.trim();
  return '';
}

function resolveOrderedMediaKeys(row:AnyRow):string[] {
  const keys:string[]=[];
  const add=(v:unknown)=>{
    if(typeof v==='string'&&v.trim()&&!keys.includes(v.trim()))keys.push(v.trim());
  };
  add(row.imageMedia);
  add(row.thumbnailMedia);
  if(Array.isArray(row.media))row.media.forEach(add);
  else add(row.media);
  return keys;
}

export function ServicesManager({
  initialServices,
  groups,
  media,
  globalGstPct=18,
  canEdit,
  onMutated,
}:{
  initialServices:AnyRow[];
  groups:{key:string;title:string;description:string}[];
  media:MediaOption[];
  globalGstPct?:number;
  canEdit:boolean;
  onMutated:()=>void;
}) {
  const [rows,setRows]=useState<AnyRow[]>(initialServices);
  const [mediaPool,setMediaPool]=useState<MediaOption[]>(media);
  const [drafts,setDrafts]=useState<Record<string,AnyRow>>({});
  const [search,setSearch]=useState('');
  const [groupFilter,setGroupFilter]=useState('');
  const [statusFilter,setStatusFilter]=useState('');
  const [savedKey,setSavedKey]=useState('');
  const [drawerMode,setDrawerMode]=useState<'closed'|'edit'|'new'>('closed');
  const [drawerForm,setDrawerForm]=useState<AnyRow|null>(null);
  const [drawerBaseline,setDrawerBaseline]=useState('');
  const job=useJob();

  const effective=(row:AnyRow)=>({...row,...(drafts[row.key]??{})});

  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return rows.filter(r=>{
      const cur=effective(r);
      const matchesQ=!q||[cur.title,cur.key,cur.description].join(' ').toLowerCase().includes(q);
      const matchesG=!groupFilter||cur.group===groupFilter;
      const matchesS=!statusFilter||(statusFilter==='published'?cur.published!==false:cur.published===false);
      return matchesQ&&matchesG&&matchesS;
    });
  },[rows,drafts,search,groupFilter,statusFilter]);

  function setInline(key:string,patch:AnyRow) {
    setDrafts(prev=>({...prev,[key]:{...(prev[key]??{}),...patch}}));
    if(savedKey===key)setSavedKey('');
  }

  async function saveInline(row:AnyRow) {
    const patch=drafts[row.key];
    if(!patch||!canEdit)return;
    const previousRows=rows;
    const previousDrafts=drafts;
    const optimisticPatch={
      ...(patch.priceType!==undefined?{priceType:patch.priceType}:{}),
      ...(patch.price!==undefined?{price:Number(patch.price)||0}:{}),
      ...(patch.sort!==undefined?{sort:Math.max(0,Math.round(Number(patch.sort)||0))}:{}),
      ...(patch.published!==undefined?{published:Boolean(patch.published)}:{}),
    };
    setRows(list=>list.map(item=>item.key===row.key?{...item,...optimisticPatch}:item));
    setDrafts(prev=>{const next={...prev};delete next[row.key];return next;});
    setSavedKey(row.key);
    await job.run(async()=>{
      try{
        const updated=await post('admin/service',{key:row.key,patch:true,data:optimisticPatch});
        setRows(list=>list.map(item=>item.key===row.key?{...item,...updated}:item));
        onMutated();
        pushToast({title:`Updated ${row.title}`,tone:'success',action:{label:'View Live ↗',href:`/services/${row.key}`}});
        return `Saved ${row.title}.`;
      }catch(error){
        setRows(previousRows);
        setDrafts(previousDrafts);
        setSavedKey('');
        pushToast({title:`Could not save ${row.title}`,description:(error as Error).message,tone:'error'});
        throw error;
      }
    });
  }

  function openNew() {
    const blank:AnyRow={
      key:'',
      title:'',
      group:groups[0]?.key??'marketplace-management',
      description:'',
      fullDescription:'',
      audience:'',
      requirements:'',
      priceType:'quote',
      price:0,
      tax:null,
      checkout:false,
      cta:'Request a quote',
      benefits:[],
      process:['Share your requirements','Agree the scope','Review progress with ZYNTEK'],
      featured:false,
      published:true,
      sort:(rows.length+1)*10,
      seoTitle:'',
      seoDescription:'',
      imageMedia:'',
    };
    setDrawerForm(blank);
    setDrawerBaseline(JSON.stringify(blank));
    setDrawerMode('new');
  }

  function openEdit(row:AnyRow) {
    const data:AnyRow={
      ...row,
      priceType:row.priceType??'quote',
      price:Number(row.price??0),
      tax:row.tax!==undefined&&row.tax!==null?Number(row.tax):null,
      checkout:row.checkout===true,
      cta:row.cta??'Request a quote',
      benefits:Array.isArray(row.benefits)?row.benefits:[],
      process:Array.isArray(row.process)?row.process:[],
      featured:row.featured===true,
      published:row.published!==false,
      sort:Number(row.sort??0),
      seoTitle:row.seoTitle??'',
      seoDescription:row.seoDescription??'',
      imageMedia:resolveSingleMediaKey(row),
    };
    setDrawerForm(data);
    setDrawerBaseline(JSON.stringify(data));
    setDrawerMode('edit');
  }

  async function saveDrawer() {
    if(!drawerForm||!canEdit)return;
    const isNew=drawerMode==='new';
    const targetKey=(isNew?(drawerForm.key||slugify(String(drawerForm.title||''))):drawerForm.key).trim();
    if(!targetKey)return;
    const payload:AnyRow={
      title:String(drawerForm.title??'').trim(),
      group:drawerForm.group,
      description:String(drawerForm.description??'').trim(),
      fullDescription:String(drawerForm.fullDescription??'').trim(),
      audience:String(drawerForm.audience??'').trim(),
      requirements:String(drawerForm.requirements??'').trim(),
      priceType:drawerForm.priceType,
      price:Number(drawerForm.price)||0,
      tax:drawerForm.tax===''||drawerForm.tax==null?null:Number(drawerForm.tax),
      checkout:Boolean(drawerForm.checkout),
      cta:String(drawerForm.cta??'Request a quote').trim(),
      benefits:Array.isArray(drawerForm.benefits)?drawerForm.benefits:[],
      process:Array.isArray(drawerForm.process)?drawerForm.process:[],
      featured:Boolean(drawerForm.featured),
      published:Boolean(drawerForm.published),
      sort:Math.max(0,Math.round(Number(drawerForm.sort)||0)),
      seoTitle:String(drawerForm.seoTitle??'').trim(),
      seoDescription:String(drawerForm.seoDescription??'').trim(),
      imageMedia:String(drawerForm.imageMedia??'').trim(),
    };
    await job.run(async()=>{
      const saved=await post('admin/service',{key:targetKey,patch:!isNew,data:payload});
      setRows(list=>isNew?[saved,...list]:list.map(item=>item.key===targetKey?{...item,...saved}:item));
      setDrawerBaseline(JSON.stringify(drawerForm));
      setDrawerMode('closed');
      onMutated();
      return isNew?`Created service ${saved.title}.`:`Updated service ${saved.title}.`;
    });
  }

  async function archiveService(key:string,title:string) {
    if(!canEdit||!window.confirm(`Archive service "${title}"? It will be hidden from the public website.`))return;
    await job.run(async()=>{
      await post('admin/service',{key,archive:true});
      setRows(list=>list.filter(item=>item.key!==key));
      setDrawerMode('closed');
      onMutated();
      return `Archived ${title}.`;
    });
  }

  const drawerDirty=drawerForm!==null&&JSON.stringify(drawerForm)!==drawerBaseline;

  return <section className="cc-section">
    <div className="cc-category-strip">
      {groups.map(g=>{
        const count=rows.filter(r=>r.group===g.key&&r.published!==false).length;
        return <button key={g.key} type="button" className={'cc-cat-card'+(groupFilter===g.key?' is-selected':'')}
          onClick={()=>setGroupFilter(cur=>cur===g.key?'':g.key)}>
          <strong>{g.title}</strong>
          <small>{count} published services</small>
        </button>;
      })}
    </div>

    <div className="panel cc-card">
      <div className="cc-toolbar">
        <label className="cc-search-box">
          <Search size={15} aria-hidden="true"/>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search service title or slug…"/>
        </label>
        <label>
          <span>Category</span>
          <select value={groupFilter} onChange={e=>setGroupFilter(e.target.value)}>
            <option value="">All 3 categories</option>
            {groups.map(g=><option key={g.key} value={g.key}>{g.title}</option>)}
          </select>
        </label>
        <label>
          <span>Status</span>
          <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </label>
        {canEdit&&<button type="button" className="button small" onClick={openNew}><Plus size={15}/> New service</button>}
      </div>

      <Status job={job}/>

      <div className="table-wrap" tabIndex={0} role="region" aria-label="Services pricing and publishing table">
        <table className="cc-table">
          <thead>
            <tr>
              <th>Service &amp; Slug</th>
              <th>Category</th>
              <th>Pricing Model <InfoTip label="Service Pricing Models" what="Quote only = inquiry button; Starting from = baseline retainer display; Fixed checkout = instant cart purchase." why="Controls whether visitors request a proposal or check out online directly."/></th>
              <th>Price (₹) <InfoTip tipKey="admin.cc.liveEdit"/></th>
              <th>Sort</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(raw=>{
              const row=effective(raw);
              const dirty=!!drafts[raw.key]&&Object.keys(drafts[raw.key]).length>0;
              return <tr key={raw.key} className={dirty?'is-dirty':''}>
                <td>
                  <strong>{row.title}</strong>
                  <small className="cc-slug">/{raw.key}</small>
                </td>
                <td><span className="cc-meta-text">{groups.find(g=>g.key===row.group)?.title??row.group}</span></td>
                <td>
                  <select className="cc-inline-input" disabled={!canEdit} title={!canEdit?'Read-only permission':undefined}
                    value={row.priceType??'quote'} onChange={e=>setInline(raw.key,{priceType:e.target.value})}>
                    <option value="quote">Quote only</option>
                    <option value="starting">Starting from</option>
                    <option value="fixed">Fixed checkout</option>
                  </select>
                </td>
                <td>
                  <input className="cc-inline-num" type="number" min="0" step="1" disabled={!canEdit||row.priceType==='quote'}
                    value={row.price??0} aria-label={`Price for ${row.title}`}
                    onChange={e=>setInline(raw.key,{price:Number(e.target.value)})}/>
                </td>
                <td>
                  <input className="cc-inline-num is-narrow" type="number" min="0" step="1" disabled={!canEdit}
                    value={row.sort??0} aria-label={`Sort order for ${row.title}`}
                    onChange={e=>setInline(raw.key,{sort:Number(e.target.value)})}/>
                </td>
                <td>
                  <label className="cc-switch">
                    <input type="checkbox" disabled={!canEdit} checked={row.published!==false}
                      onChange={e=>setInline(raw.key,{published:e.target.checked})}/>
                    <span>{row.published!==false?'Published':'Draft'}</span>
                  </label>
                </td>
                <td>
                  <div className="cc-row-actions">
                    {dirty&&canEdit&&<button type="button" className="button small" disabled={job.busy} onClick={()=>void saveInline(raw)}>
                      <Save size={13}/> Save
                    </button>}
                    {!dirty&&savedKey===raw.key&&<span className="cc-saved-pill"><Check size={12}/> Saved</span>}
                    <button type="button" className="button secondary small" onClick={()=>openEdit(row)}>
                      <SlidersHorizontal size={13}/> Edit
                    </button>
                    <a className="cc-live-icon" href={'/services/'+raw.key} target="_blank" rel="noopener noreferrer" aria-label={`View ${row.title} live on site`} title="View Live on Site">
                      <ArrowUpRight size={15}/>
                    </a>
                  </div>
                </td>
              </tr>;
            })}
            {!filtered.length&&<tr><td colSpan={7} className="cc-empty-cell">No matching services found.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>

    <AdminDrawer
      open={drawerMode!=='closed'&&drawerForm!==null}
      title={drawerMode==='new'?'Create Service':(drawerForm?.title||'Edit Service')}
      subtitle={drawerMode==='new'?'Service Catalogue':`services/${drawerForm?.key??''}`}
      liveHref={drawerMode==='edit'&&drawerForm?.key?'/services/'+drawerForm.key:undefined}
      isDirty={drawerDirty}
      readOnly={!canEdit}
      onClose={()=>setDrawerMode('closed')}
      footer={<div className="cc-drawer-foot-row">
        {drawerMode==='edit'&&drawerForm?.key&&canEdit&&<button type="button" className="button secondary small" onClick={()=>void archiveService(drawerForm.key,drawerForm.title)}>
          <Archive size={14}/> Archive
        </button>}
        <div className="actions">
          <button type="button" className="button secondary small" onClick={()=>{if(!drawerDirty||window.confirm('Discard unsaved changes?'))setDrawerMode('closed');}}>Cancel</button>
          {canEdit&&<button type="button" className="button small" disabled={job.busy||!drawerForm?.title?.trim()} onClick={()=>void saveDrawer()}>
            <Save size={14}/> {job.busy?'Saving…':'Save & Publish'}
          </button>}
        </div>
      </div>}>
      {drawerForm&&<div className="form cc-drawer-form">
        <div className="split">
          <label>Service Title *<input disabled={!canEdit} value={drawerForm.title} onChange={e=>setDrawerForm({...drawerForm,title:e.target.value})}/></label>
          <label>Slug / URL Key<input disabled={!canEdit||drawerMode==='edit'} value={drawerForm.key} placeholder={slugify(drawerForm.title||'service-slug')}
            onChange={e=>setDrawerForm({...drawerForm,key:slugify(e.target.value)})}/></label>
        </div>
        <div className="split">
          <label>Category Group
            <select disabled={!canEdit} value={drawerForm.group} onChange={e=>setDrawerForm({...drawerForm,group:e.target.value})}>
              {groups.map(g=><option key={g.key} value={g.key}>{g.title}</option>)}
            </select>
          </label>
          <label>CTA Button Label<input disabled={!canEdit} value={drawerForm.cta} onChange={e=>setDrawerForm({...drawerForm,cta:e.target.value})}/></label>
        </div>
        <div className="split">
          <label>Pricing Model
            <select disabled={!canEdit} value={drawerForm.priceType} onChange={e=>setDrawerForm({...drawerForm,priceType:e.target.value})}>
              <option value="quote">Request a quote</option>
              <option value="starting">Starting from (₹)</option>
              <option value="fixed">Fixed price / checkout (₹)</option>
            </select>
          </label>
          <label>Price (₹ INR)<input type="number" min="0" step="0.01" disabled={!canEdit||drawerForm.priceType==='quote'} value={drawerForm.price}
            onChange={e=>setDrawerForm({...drawerForm,price:Number(e.target.value)})}/></label>
          <label>GST Rate (% · blank inherits Global {globalGstPct}%)<input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
            placeholder={`Global (${globalGstPct}%)`}
            value={drawerForm.tax??''}
            onChange={e=>setDrawerForm({...drawerForm,tax:e.target.value===''?null:Number(e.target.value)})}/></label>
          <label>Sort Order<input type="number" min="0" disabled={!canEdit} value={drawerForm.sort}
            onChange={e=>setDrawerForm({...drawerForm,sort:Number(e.target.value)})}/></label>
        </div>
        <div className="cc-toggle-row">
          <label className="inline-label"><input type="checkbox" disabled={!canEdit} checked={drawerForm.published} onChange={e=>setDrawerForm({...drawerForm,published:e.target.checked})}/> Published on storefront</label>
          <label className="inline-label"><input type="checkbox" disabled={!canEdit} checked={drawerForm.featured} onChange={e=>setDrawerForm({...drawerForm,featured:e.target.checked})}/> Featured on homepage</label>
          <label className="inline-label"><input type="checkbox" disabled={!canEdit} checked={drawerForm.checkout} onChange={e=>setDrawerForm({...drawerForm,checkout:e.target.checked})}/> Enable online cart checkout</label>
        </div>
        <label>Short Summary<textarea rows={2} disabled={!canEdit} value={drawerForm.description} onChange={e=>setDrawerForm({...drawerForm,description:e.target.value})}/></label>
        <label>Full Scope &amp; Description<textarea rows={4} disabled={!canEdit} value={drawerForm.fullDescription} onChange={e=>setDrawerForm({...drawerForm,fullDescription:e.target.value})}/></label>
        <label>Deliverables / Key Benefits (one per line)
          <textarea rows={3} disabled={!canEdit} value={(drawerForm.benefits??[]).join('\n')}
            onChange={e=>setDrawerForm({...drawerForm,benefits:e.target.value.split('\n').map(s=>s.trim()).filter(Boolean)})}/>
        </label>
        <label>Process Steps (one per line)
          <textarea rows={3} disabled={!canEdit} value={(drawerForm.process??[]).join('\n')}
            onChange={e=>setDrawerForm({...drawerForm,process:e.target.value.split('\n').map(s=>s.trim()).filter(Boolean)})}/>
        </label>
        <ProductImagePicker
          mode="admin"
          label="Cover Media Asset"
          productTitle={drawerForm.title}
          mediaKeys={drawerForm.imageMedia?[drawerForm.imageMedia]:[]}
          availableMedia={mediaPool}
          maxImages={1}
          disabled={!canEdit}
          onChange={nextKeys=>setDrawerForm({...drawerForm,imageMedia:nextKeys[0]??''})}
          onAssetAdded={asset=>setMediaPool(prev=>[{...asset,alt:asset.alt??asset.title},...prev.filter(m=>m.key!==asset.key)])}
        />
        <div className="split">
          <label>SEO Title<input disabled={!canEdit} value={drawerForm.seoTitle} onChange={e=>setDrawerForm({...drawerForm,seoTitle:e.target.value})}/></label>
          <label>SEO Description<input disabled={!canEdit} value={drawerForm.seoDescription} onChange={e=>setDrawerForm({...drawerForm,seoDescription:e.target.value})}/></label>
        </div>
      </div>}
    </AdminDrawer>
  </section>;
}

export function ProductsManager({
  initialProducts,
  media,
  globalGstPct=18,
  globalShippingInr=0,
  canEdit,
  onMutated,
}:{
  initialProducts:AnyRow[];
  media:MediaOption[];
  globalGstPct?:number;
  globalShippingInr?:number;
  canEdit:boolean;
  onMutated:()=>void;
}) {
  const [rows,setRows]=useState<AnyRow[]>(initialProducts);
  const [mediaPool,setMediaPool]=useState<MediaOption[]>(media);
  const [drafts,setDrafts]=useState<Record<string,AnyRow>>({});
  const [search,setSearch]=useState('');
  const [catFilter,setCatFilter]=useState('');
  const [statusFilter,setStatusFilter]=useState('');
  const [savedKey,setSavedKey]=useState('');
  const [drawerMode,setDrawerMode]=useState<'closed'|'edit'|'new'>('closed');
  const [drawerForm,setDrawerForm]=useState<AnyRow|null>(null);
  const [drawerBaseline,setDrawerBaseline]=useState('');
  const job=useJob();

  const effective=(row:AnyRow)=>({...row,...(drafts[row.key]??{})});
  const categories=[...new Set(rows.map(r=>r.category).filter(Boolean))] as string[];

  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return rows.filter(r=>{
      const cur=effective(r);
      const matchesQ=!q||[cur.title,cur.key,cur.sku,cur.category].join(' ').toLowerCase().includes(q);
      const matchesC=!catFilter||cur.category===catFilter;
      const matchesS=!statusFilter||(statusFilter==='published'?cur.published!==false:cur.published===false);
      return matchesQ&&matchesC&&matchesS;
    });
  },[rows,drafts,search,catFilter,statusFilter]);

  function setInline(key:string,patch:AnyRow) {
    setDrafts(prev=>({...prev,[key]:{...(prev[key]??{}),...patch}}));
    if(savedKey===key)setSavedKey('');
  }

  async function saveInline(raw:AnyRow) {
    const patch=drafts[raw.key];
    if(!patch||!canEdit)return;
    const previousRows=rows;
    const previousDrafts=drafts;
    const optimisticPatch={
      ...(patch.price!==undefined?{price:Number(patch.price)||0}:{}),
      ...(patch.salePrice!==undefined?{salePrice:patch.salePrice===''||patch.salePrice===null?null:Number(patch.salePrice)}:{}),
      ...(patch.stock!==undefined?{stock:Math.max(0,Math.round(Number(patch.stock)||0))}:{}),
      ...(patch.published!==undefined?{published:Boolean(patch.published)}:{}),
    };
    setRows(list=>list.map(item=>item.key===raw.key?{...item,...optimisticPatch}:item));
    setDrafts(prev=>{const next={...prev};delete next[raw.key];return next;});
    setSavedKey(raw.key);
    await job.run(async()=>{
      try{
        const updated=await post('admin/product',{key:raw.key,patch:true,data:optimisticPatch});
        setRows(list=>list.map(item=>item.key===raw.key?{...item,...updated}:item));
        onMutated();
        pushToast({title:`Updated ${raw.title}`,tone:'success',action:{label:'View Live ↗',href:`/products/${raw.key}`}});
        return `Updated ${raw.title}.`;
      }catch(error){
        setRows(previousRows);
        setDrafts(previousDrafts);
        setSavedKey('');
        pushToast({title:`Could not update ${raw.title}`,description:(error as Error).message,tone:'error'});
        throw error;
      }
    });
  }

  function openNew() {
    const blank:AnyRow={
      key:'',
      title:'',
      sku:'',
      category:categories[0]??'Packaging',
      priceType:'fixed',
      price:0,
      salePrice:null,
      tax:null,
      shipping:null,
      stock:0,
      minimum:1,
      checkout:true,
      quotes:true,
      featured:false,
      published:false,
      sort:rows.length*10,
      description:'',
      specifications:'',
      benefits:[],
      shippingInfo:'',
      returnInfo:'',
      seoTitle:'',
      seoDescription:'',
      imageMedia:'',
      media:[],
      variants:[],
    };
    setDrawerForm(blank);
    setDrawerBaseline(JSON.stringify(blank));
    setDrawerMode('new');
  }

  function openEdit(row:AnyRow) {
    const data:AnyRow={
      ...row,
      priceType:row.priceType??'fixed',
      price:Number(row.price??0),
      salePrice:row.salePrice??null,
      tax:row.tax!==undefined&&row.tax!==null?Number(row.tax):null,
      shipping:row.shipping!==undefined&&row.shipping!==null?Number(row.shipping):null,
      stock:Number(row.stock??0),
      minimum:Number(row.minimum??1),
      checkout:row.checkout===true,
      quotes:row.quotes!==false,
      featured:row.featured===true,
      published:row.published!==false,
      sort:Number(row.sort??0),
      specifications:row.specifications??'',
      benefits:Array.isArray(row.benefits)?row.benefits:[],
      shippingInfo:row.shippingInfo??'',
      returnInfo:row.returnInfo??'',
      seoTitle:row.seoTitle??'',
      seoDescription:row.seoDescription??'',
      imageMedia:resolveSingleMediaKey(row),
      media:resolveOrderedMediaKeys(row),
      variants:Array.isArray(row.variants)?row.variants.map((v:AnyRow)=>({...v})):[],
    };
    setDrawerForm(data);
    setDrawerBaseline(JSON.stringify(data));
    setDrawerMode('edit');
  }

  async function saveDrawer() {
    if(!drawerForm||!canEdit)return;
    const isNew=drawerMode==='new';
    const targetKey=(isNew?(drawerForm.key||slugify(String(drawerForm.title||''))):drawerForm.key).trim();
    if(!targetKey)return;
    const payload:AnyRow={
      title:String(drawerForm.title??'').trim(),
      sku:String(drawerForm.sku??targetKey.toUpperCase()).trim(),
      category:String(drawerForm.category??'').trim(),
      priceType:drawerForm.priceType,
      price:Number(drawerForm.price)||0,
      salePrice:drawerForm.salePrice===''||drawerForm.salePrice==null?null:Number(drawerForm.salePrice),
      tax:drawerForm.tax===''||drawerForm.tax==null?null:Number(drawerForm.tax),
      shipping:drawerForm.shipping===''||drawerForm.shipping==null?null:Number(drawerForm.shipping),
      stock:Math.max(0,Math.round(Number(drawerForm.stock)||0)),
      minimum:Math.max(1,Math.round(Number(drawerForm.minimum)||1)),
      checkout:Boolean(drawerForm.checkout),
      quotes:Boolean(drawerForm.quotes),
      featured:Boolean(drawerForm.featured),
      published:Boolean(drawerForm.published),
      sort:Math.max(0,Math.round(Number(drawerForm.sort)||0)),
      description:String(drawerForm.description??'').trim(),
      specifications:String(drawerForm.specifications??'').trim(),
      benefits:Array.isArray(drawerForm.benefits)?drawerForm.benefits:[],
      shippingInfo:String(drawerForm.shippingInfo??'').trim(),
      returnInfo:String(drawerForm.returnInfo??'').trim(),
      seoTitle:String(drawerForm.seoTitle??'').trim(),
      seoDescription:String(drawerForm.seoDescription??'').trim(),
      media:resolveOrderedMediaKeys({...drawerForm,imageMedia:Array.isArray(drawerForm.media)&&drawerForm.media.length?drawerForm.media[0]:drawerForm.imageMedia}),
      imageMedia:String((Array.isArray(drawerForm.media)&&drawerForm.media.length?drawerForm.media[0]:drawerForm.imageMedia)??'').trim(),
      thumbnailMedia:String((Array.isArray(drawerForm.media)&&drawerForm.media.length?drawerForm.media[0]:drawerForm.imageMedia)??'').trim(),
      variants:(drawerForm.variants??[]).filter((v:AnyRow)=>v.key&&v.title&&v.sku).map((v:AnyRow)=>({
        key:slugify(String(v.key)),
        title:String(v.title),
        sku:String(v.sku),
        stock:Math.max(0,Math.round(Number(v.stock)||0)),
        ...(v.price!==undefined&&v.price!==''&&v.price!=null?{price:Number(v.price)}:{}),
        ...(v.imageMedia?{imageMedia:String(v.imageMedia)}:{}),
      })),
    };
    await job.run(async()=>{
      const saved=await post('admin/product',{key:targetKey,patch:!isNew,data:payload});
      setRows(list=>isNew?[saved,...list]:list.map(item=>item.key===targetKey?{...item,...saved}:item));
      setDrawerBaseline(JSON.stringify(drawerForm));
      setDrawerMode('closed');
      onMutated();
      return isNew?`Created product ${saved.title}.`:`Updated product ${saved.title}.`;
    });
  }

  async function archiveProduct(key:string,title:string) {
    if(!canEdit||!window.confirm(`Archive product "${title}"?`))return;
    await job.run(async()=>{
      await post('admin/product',{key,archive:true});
      setRows(list=>list.filter(item=>item.key!==key));
      setDrawerMode('closed');
      onMutated();
      return `Archived ${title}.`;
    });
  }

  const drawerDirty=drawerForm!==null&&JSON.stringify(drawerForm)!==drawerBaseline;

  return <section className="cc-section">
    <div className="panel cc-card">
      <div className="cc-toolbar">
        <label className="cc-search-box">
          <Search size={15} aria-hidden="true"/>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search product title, SKU, or slug…"/>
        </label>
        <label>
          <span>Category</span>
          <select value={catFilter} onChange={e=>setCatFilter(e.target.value)}>
            <option value="">All categories</option>
            {categories.map(c=><option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label>
          <span>Status</span>
          <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </label>
        {canEdit&&<button type="button" className="button small" onClick={openNew}><Plus size={15}/> New product</button>}
      </div>

      <Status job={job}/>

      <div className="table-wrap" tabIndex={0} role="region" aria-label="Products pricing and inventory table">
        <table className="cc-table">
          <thead>
            <tr>
              <th>Product &amp; SKU</th>
              <th>Variants</th>
              <th>Base Price (₹)</th>
              <th>Sale Price (₹)</th>
              <th>Stock Qty</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(raw=>{
              const row=effective(raw);
              const dirty=!!drafts[raw.key]&&Object.keys(drafts[raw.key]).length>0;
              const vCount=Array.isArray(row.variants)?row.variants.length:0;
              const activeRate=row.priceType==='quote'?'Quote':rupees(Number(row.salePrice!=null&&row.salePrice<row.price?row.salePrice:row.price??0));
              return <tr key={raw.key} className={dirty?'is-dirty':''}>
                <td>
                  <strong>{row.title}</strong>
                  <small className="cc-slug">{row.sku||'—'} · {activeRate}</small>
                </td>
                <td><span className="cc-meta-pill"><Package size={12}/> {vCount>0?`${vCount} variants`:'Single SKU'}</span></td>
                <td>
                  <input className="cc-inline-num" type="number" min="0" step="0.01" disabled={!canEdit||row.priceType==='quote'}
                    value={row.price??0} aria-label={`Base price for ${row.title}`}
                    onChange={e=>setInline(raw.key,{price:Number(e.target.value)})}/>
                </td>
                <td>
                  <input className="cc-inline-num" type="number" min="0" step="0.01" placeholder="None"
                    disabled={!canEdit||row.priceType==='quote'}
                    value={row.salePrice??''} aria-label={`Sale price for ${row.title}`}
                    onChange={e=>setInline(raw.key,{salePrice:e.target.value===''?null:Number(e.target.value)})}/>
                </td>
                <td>
                  <input className="cc-inline-num is-narrow" type="number" min="0" step="1" disabled={!canEdit}
                    value={row.stock??0} aria-label={`Stock for ${row.title}`}
                    onChange={e=>setInline(raw.key,{stock:Number(e.target.value)})}/>
                </td>
                <td>
                  <label className="cc-switch">
                    <input type="checkbox" disabled={!canEdit} checked={row.published!==false}
                      onChange={e=>setInline(raw.key,{published:e.target.checked})}/>
                    <span>{row.published!==false?'Published':'Draft'}</span>
                  </label>
                </td>
                <td>
                  <div className="cc-row-actions">
                    {dirty&&canEdit&&<button type="button" className="button small" disabled={job.busy} onClick={()=>void saveInline(raw)}>
                      <Save size={13}/> Save
                    </button>}
                    {!dirty&&savedKey===raw.key&&<span className="cc-saved-pill"><Check size={12}/> Saved</span>}
                    <button type="button" className="button secondary small" onClick={()=>openEdit(row)}>
                      <SlidersHorizontal size={13}/> Edit
                    </button>
                    <a className="cc-live-icon" href={'/products/'+raw.key} target="_blank" rel="noopener noreferrer" aria-label={`View ${row.title} live on site`} title="View Live on Site">
                      <ArrowUpRight size={15}/>
                    </a>
                  </div>
                </td>
              </tr>;
            })}
            {!filtered.length&&<tr><td colSpan={7} className="cc-empty-cell">No matching products found.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>

    <AdminDrawer
      open={drawerMode!=='closed'&&drawerForm!==null}
      title={drawerMode==='new'?'Create Product':(drawerForm?.title||'Edit Product')}
      subtitle={drawerMode==='new'?'Product Catalogue':`SKU ${drawerForm?.sku??''}`}
      liveHref={drawerMode==='edit'&&drawerForm?.key?'/products/'+drawerForm.key:undefined}
      isDirty={drawerDirty}
      readOnly={!canEdit}
      onClose={()=>setDrawerMode('closed')}
      footer={<div className="cc-drawer-foot-row">
        {drawerMode==='edit'&&drawerForm?.key&&canEdit&&<button type="button" className="button secondary small" onClick={()=>void archiveProduct(drawerForm.key,drawerForm.title)}>
          <Archive size={14}/> Archive
        </button>}
        <div className="actions">
          <button type="button" className="button secondary small" onClick={()=>{if(!drawerDirty||window.confirm('Discard unsaved changes?'))setDrawerMode('closed');}}>Cancel</button>
          {canEdit&&<button type="button" className="button small" disabled={job.busy||!drawerForm?.title?.trim()} onClick={()=>void saveDrawer()}>
            <Save size={14}/> {job.busy?'Saving…':'Save & Publish'}
          </button>}
        </div>
      </div>}>
      {drawerForm&&<div className="form cc-drawer-form">
        <div className="split">
          <label>Product Title *<input disabled={!canEdit} value={drawerForm.title} onChange={e=>setDrawerForm({...drawerForm,title:e.target.value})}/></label>
          <label>Slug / URL Key<input disabled={!canEdit||drawerMode==='edit'} value={drawerForm.key} placeholder={slugify(drawerForm.title||'product-slug')}
            onChange={e=>setDrawerForm({...drawerForm,key:slugify(e.target.value)})}/></label>
        </div>
        <div className="split">
          <label>Primary SKU *<input disabled={!canEdit} value={drawerForm.sku} onChange={e=>setDrawerForm({...drawerForm,sku:e.target.value})}/></label>
          <label>Category<input disabled={!canEdit} value={drawerForm.category} onChange={e=>setDrawerForm({...drawerForm,category:e.target.value})}/></label>
          <label>Pricing Model
            <select disabled={!canEdit} value={drawerForm.priceType} onChange={e=>setDrawerForm({...drawerForm,priceType:e.target.value})}>
              <option value="fixed">Fixed Price</option>
              <option value="quote">Request Quote</option>
            </select>
          </label>
        </div>
        <div className="split">
          <label>Base Price (₹)<input type="number" min="0" step="0.01" disabled={!canEdit} value={drawerForm.price}
            onChange={e=>setDrawerForm({...drawerForm,price:Number(e.target.value)})}/></label>
          <label>Sale Price (₹)<input type="number" min="0" step="0.01" disabled={!canEdit} value={drawerForm.salePrice??''} placeholder="Optional"
            onChange={e=>setDrawerForm({...drawerForm,salePrice:e.target.value===''?null:Number(e.target.value)})}/></label>
          <label>GST Rate (% · blank inherits Global {globalGstPct}%)<input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
            placeholder={`Global (${globalGstPct}%)`}
            value={drawerForm.tax??''}
            onChange={e=>setDrawerForm({...drawerForm,tax:e.target.value===''?null:Number(e.target.value)})}/></label>
          <label>Shipping Fee (₹ · blank inherits ₹{globalShippingInr})<input type="number" min="0" step="0.01" disabled={!canEdit} className="tabular-nums"
            placeholder={`Global (₹${globalShippingInr})`}
            value={drawerForm.shipping??''}
            onChange={e=>setDrawerForm({...drawerForm,shipping:e.target.value===''?null:Number(e.target.value)})}/></label>
          <label>Stock Qty<input type="number" min="0" step="1" disabled={!canEdit} value={drawerForm.stock}
            onChange={e=>setDrawerForm({...drawerForm,stock:Number(e.target.value)})}/></label>
          <label>Min Order Qty<input type="number" min="1" step="1" disabled={!canEdit} value={drawerForm.minimum}
            onChange={e=>setDrawerForm({...drawerForm,minimum:Number(e.target.value)})}/></label>
        </div>
        <div className="cc-toggle-row">
          <label className="inline-label"><input type="checkbox" disabled={!canEdit} checked={drawerForm.published} onChange={e=>setDrawerForm({...drawerForm,published:e.target.checked})}/> Published</label>
          <label className="inline-label"><input type="checkbox" disabled={!canEdit} checked={drawerForm.featured} onChange={e=>setDrawerForm({...drawerForm,featured:e.target.checked})}/> Featured</label>
          <label className="inline-label"><input type="checkbox" disabled={!canEdit} checked={drawerForm.checkout} onChange={e=>setDrawerForm({...drawerForm,checkout:e.target.checked})}/> Online Checkout</label>
          <label className="inline-label"><input type="checkbox" disabled={!canEdit} checked={drawerForm.quotes} onChange={e=>setDrawerForm({...drawerForm,quotes:e.target.checked})}/> Allow Quote Requests</label>
        </div>
        <label>Description<textarea rows={3} disabled={!canEdit} value={drawerForm.description} onChange={e=>setDrawerForm({...drawerForm,description:e.target.value})}/></label>
        <label>Specifications<textarea rows={2} disabled={!canEdit} value={drawerForm.specifications} onChange={e=>setDrawerForm({...drawerForm,specifications:e.target.value})}/></label>
        <ProductImagePicker
          mode="admin"
          label="Product Images"
          productTitle={drawerForm.title}
          mediaKeys={Array.isArray(drawerForm.media)?drawerForm.media:(drawerForm.imageMedia?[drawerForm.imageMedia]:[])}
          availableMedia={mediaPool}
          maxImages={8}
          disabled={!canEdit}
          onChange={nextKeys=>setDrawerForm({...drawerForm,media:nextKeys,imageMedia:nextKeys[0]??''})}
          onAssetAdded={asset=>setMediaPool(prev=>[{...asset,alt:asset.alt??asset.title},...prev.filter(m=>m.key!==asset.key)])}
        />

        <div className="cc-subpanel">
          <div className="cc-subpanel-head">
            <strong>Variant Pricing &amp; Stock Matrix</strong>
            {canEdit&&<button type="button" className="button secondary small" onClick={()=>{
              const idx=(drawerForm.variants??[]).length+1;
              setDrawerForm({...drawerForm,variants:[...(drawerForm.variants??[]),{key:`variant-${idx}`,title:`Variant ${idx}`,sku:`${drawerForm.sku||'SKU'}-V${idx}`,price:drawerForm.price||0,stock:drawerForm.stock||0}]});
            }}><Plus size={13}/> Add variant</button>}
          </div>
          {(drawerForm.variants??[]).length===0?<p className="muted">No variants configured — uses product base price and stock.</p>:
            <div className="cc-variant-list">
              {(drawerForm.variants??[]).map((v:AnyRow,idx:number)=><div key={idx} className="cc-variant-row">
                <label>Title<input disabled={!canEdit} value={v.title} onChange={e=>setDrawerForm({...drawerForm,variants:drawerForm.variants.map((item:AnyRow,i:number)=>i===idx?{...item,title:e.target.value,key:slugify(e.target.value)||item.key}:item)})}/></label>
                <label>SKU<input disabled={!canEdit} value={v.sku} onChange={e=>setDrawerForm({...drawerForm,variants:drawerForm.variants.map((item:AnyRow,i:number)=>i===idx?{...item,sku:e.target.value}:item)})}/></label>
                <label>Price (₹)<input type="number" min="0" step="0.01" disabled={!canEdit} value={v.price??''} onChange={e=>setDrawerForm({...drawerForm,variants:drawerForm.variants.map((item:AnyRow,i:number)=>i===idx?{...item,price:e.target.value===''?undefined:Number(e.target.value)}:item)})}/></label>
                <label>Stock<input type="number" min="0" step="1" disabled={!canEdit} value={v.stock??0} onChange={e=>setDrawerForm({...drawerForm,variants:drawerForm.variants.map((item:AnyRow,i:number)=>i===idx?{...item,stock:Number(e.target.value)}:item)})}/></label>
                {canEdit&&<button type="button" className="button secondary small" aria-label={`Remove variant ${v.title}`}
                  onClick={()=>setDrawerForm({...drawerForm,variants:drawerForm.variants.filter((_:unknown,i:number)=>i!==idx)})}><Trash2 size={14}/></button>}
              </div>)}
            </div>}
        </div>

        <div className="split">
          <label>SEO Title<input disabled={!canEdit} value={drawerForm.seoTitle} onChange={e=>setDrawerForm({...drawerForm,seoTitle:e.target.value})}/></label>
          <label>SEO Description<input disabled={!canEdit} value={drawerForm.seoDescription} onChange={e=>setDrawerForm({...drawerForm,seoDescription:e.target.value})}/></label>
        </div>
      </div>}
    </AdminDrawer>
  </section>;
}
