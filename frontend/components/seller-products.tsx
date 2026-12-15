'use client';

import {useMemo,useState} from 'react';
import {Archive,ArrowUpRight,Package,Plus,Save,Search,ShieldAlert,ShieldCheck,SlidersHorizontal} from 'lucide-react';
import {rupees} from '@shared/space-utils';
import {AdminDrawer} from './admin-drawer';
import {post,Status,useJob} from './interactive';
import {ProductImagePicker,type PickerMediaItem} from './product-image-picker';
import {pushToast} from './toast-provider';

type AnyRow=Record<string,any>;

function slugify(value:string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}

function resolveProductMediaKeys(row:AnyRow):string[] {
  const keys:string[]=[];
  const add=(val:unknown)=>{
    if(typeof val==='string'&&val.trim()&&!keys.includes(val.trim()))keys.push(val.trim());
  };
  add(row.imageMedia);
  add(row.thumbnailMedia);
  if(Array.isArray(row.media))row.media.forEach(add);
  else add(row.media);
  return keys;
}

export function SellerProductsManager({
  initialProducts,
  initialMedia,
  verified,
}:{
  initialProducts:AnyRow[];
  initialMedia:PickerMediaItem[];
  verified:boolean;
}) {
  const [rows,setRows]=useState<AnyRow[]>(initialProducts);
  const [mediaPool,setMediaPool]=useState<PickerMediaItem[]>(initialMedia);
  const [search,setSearch]=useState('');
  const [drawerMode,setDrawerMode]=useState<'closed'|'new'|'edit'>('closed');
  const [form,setForm]=useState<AnyRow|null>(null);
  const [baseline,setBaseline]=useState('');
  const job=useJob();

  const mediaMap=useMemo(()=>new Map(mediaPool.map(m=>[m.key,m])),[mediaPool]);

  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return rows.filter(r=>!q||[r.title,r.sku,r.category,r.key].join(' ').toLowerCase().includes(q));
  },[rows,search]);

  function openNew() {
    const blank:AnyRow={
      key:'',
      title:'',
      sku:'',
      category:'Packaging Supplies',
      priceType:'fixed',
      price:499,
      salePrice:null,
      stock:10,
      minimum:1,
      checkout:true,
      quotes:true,
      published:verified,
      description:'',
      specifications:'',
      media:[],
    };
    setForm(blank);
    setBaseline(JSON.stringify(blank));
    setDrawerMode('new');
  }

  function openEdit(row:AnyRow) {
    const keys=resolveProductMediaKeys(row);
    const data:AnyRow={
      ...row,
      priceType:row.priceType??'fixed',
      price:Number(row.price??0),
      salePrice:row.salePrice??null,
      stock:Number(row.stock??0),
      minimum:Number(row.minimum??1),
      checkout:row.checkout!==false,
      quotes:row.quotes!==false,
      published:row.published===true,
      description:row.description??'',
      specifications:row.specifications??'',
      media:keys,
      imageMedia:keys[0]??'',
    };
    setForm(data);
    setBaseline(JSON.stringify(data));
    setDrawerMode('edit');
  }

  async function saveProduct() {
    if(!form)return;
    const cleanKeys=Array.isArray(form.media)?form.media.map((k:unknown)=>String(k||'').trim()).filter(Boolean):[];
    const payload:AnyRow={
      title:String(form.title??'').trim(),
      sku:String(form.sku||(slugify(String(form.title||'')).toUpperCase().slice(0,18)||'SKU')).trim(),
      category:String(form.category??'Packaging Supplies').trim(),
      priceType:form.priceType==='quote'?'quote':'fixed',
      price:Number(form.price)||0,
      salePrice:form.salePrice===''||form.salePrice==null?null:Number(form.salePrice),
      stock:Math.max(0,Math.round(Number(form.stock)||0)),
      minimum:Math.max(1,Math.round(Number(form.minimum)||1)),
      checkout:Boolean(form.checkout),
      quotes:Boolean(form.quotes),
      published:verified?Boolean(form.published):false,
      description:String(form.description??'').trim(),
      specifications:String(form.specifications??'').trim(),
      media:cleanKeys,
      imageMedia:cleanKeys[0]??'',
      thumbnailMedia:cleanKeys[0]??'',
    };
    await job.run(async()=>{
      const isNew=drawerMode==='new';
      const res=await post('seller/products',{
        ...(isNew?{}:{key:form.key}),
        data:payload,
      }) as {ok:boolean;product:AnyRow;verified:boolean};
      const saved=res.product;
      setRows(list=>isNew?[saved,...list]:list.map(item=>item.key===saved.key?saved:item));
      setBaseline(JSON.stringify(form));
      setDrawerMode('closed');
      pushToast({
        title:isNew?`Added ${saved.title}`:`Updated ${saved.title}`,
        description:res.verified&&saved.published?'Live in product catalogue.':'Saved as draft.',
        tone:'success',
      });
      return `Saved ${saved.title}.`;
    });
  }

  async function archiveProduct(key:string,title:string) {
    if(!window.confirm(`Archive "${title}" from your products?`))return;
    await job.run(async()=>{
      await post('seller/products',{key,archive:true});
      setRows(list=>list.filter(r=>r.key!==key));
      setDrawerMode('closed');
      return `Archived ${title}.`;
    });
  }

  const dirty=form!==null&&JSON.stringify(form)!==baseline;

  return <section className="portal-grid">
    <div className="panel" style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
      <div style={{display:'flex',alignItems:'center',gap:10}}>
        {verified?<ShieldCheck size={18}/>:<ShieldAlert size={18}/>}
        <div>
          <strong>{verified?'Verified Seller Catalogue':'KYC Verification Pending — Draft Mode'}</strong>
          <p className="muted" style={{margin:0,fontSize:'.84rem'}}>
            {verified
              ?'Your published products appear live in the ZYNTEK storefront with WebP-optimized galleries.'
              :'You can add products and upload photos from your device, drag & drop, or Google now. Publishing live unlocks once KYC is verified.'}
          </p>
        </div>
      </div>
      <button type="button" className="button" onClick={openNew}>
        <Plus size={16}/> Add Product
      </button>
    </div>

    <div className="panel cc-card">
      <div className="cc-toolbar">
        <label className="cc-search-box">
          <Search size={15} aria-hidden="true"/>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search your products by title, SKU, or category…"/>
        </label>
      </div>
      <Status job={job}/>
      {!filtered.length?<p className="muted" style={{margin:0}}>
        {rows.length?'No matching products found.':'No seller products added yet. Click "Add Product" to upload your first SKU with images.'}
      </p>:
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Seller product listings">
        <table className="cc-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(row=>{
              const keys=resolveProductMediaKeys(row);
              const thumb=keys[0]?(mediaMap.get(keys[0])?.src||`/api/media-file/${encodeURIComponent(keys[0])}/desktop`):'';
              return <tr key={row.key}>
                <td>
                  <div style={{display:'flex',alignItems:'center',gap:10}}>
                    {thumb?<img src={thumb} alt={row.title} style={{width:44,height:32,objectFit:'cover',borderRadius:3}}/>:<Package size={18}/>}
                    <div>
                      <strong>{row.title}</strong>
                      <small className="cc-slug">{row.sku||'—'} · {keys.length} image{keys.length===1?'':'s'}</small>
                    </div>
                  </div>
                </td>
                <td>{row.category||'General'}</td>
                <td className="tabular-cell">{row.priceType==='quote'?'Quote':rupees(Number(row.salePrice??row.price??0))}</td>
                <td className="tabular-cell">{row.stock??0}</td>
                <td><span className={'status '+(row.published?'positive':'')}>{row.published?'Published':'Draft'}</span></td>
                <td>
                  <div className="cc-row-actions">
                    <button type="button" className="button secondary small" onClick={()=>openEdit(row)}>
                      <SlidersHorizontal size={13}/> Edit
                    </button>
                    {row.published&&<a className="cc-live-icon" href={`/products/${row.key}`} target="_blank" rel="noopener noreferrer" aria-label={`View ${row.title} live`}>
                      <ArrowUpRight size={15}/>
                    </a>}
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>}
    </div>

    <AdminDrawer
      open={drawerMode!=='closed'&&form!==null}
      title={drawerMode==='new'?'Add Seller Product':(form?.title||'Edit Product')}
      subtitle={drawerMode==='new'?'My Seller Catalogue':`SKU ${form?.sku??''}`}
      isDirty={dirty}
      onClose={()=>setDrawerMode('closed')}
      footer={<div className="cc-drawer-foot-row">
        {drawerMode==='edit'&&form?.key&&<button type="button" className="button secondary small" onClick={()=>void archiveProduct(form.key,form.title)}>
          <Archive size={14}/> Archive
        </button>}
        <div className="actions">
          <button type="button" className="button secondary small" onClick={()=>{if(!dirty||window.confirm('Discard unsaved changes?'))setDrawerMode('closed');}}>Cancel</button>
          <button type="button" className="button small" disabled={job.busy||!form?.title?.trim()||!form?.description?.trim()} onClick={()=>void saveProduct()}>
            <Save size={14}/> {job.busy?'Saving…':drawerMode==='new'?'Create Product':'Save Product'}
          </button>
        </div>
      </div>}>
      {form&&<div className="form cc-drawer-form">
        <ProductImagePicker
          mode="seller"
          label="Product Images"
          productTitle={form.title}
          mediaKeys={form.media??[]}
          availableMedia={mediaPool}
          maxImages={8}
          onChange={nextKeys=>setForm({...form,media:nextKeys,imageMedia:nextKeys[0]??''})}
          onAssetAdded={asset=>setMediaPool(prev=>[asset,...prev.filter(x=>x.key!==asset.key)])}
        />
        <div className="split">
          <label>Product Title *<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
          <label>SKU *<input required value={form.sku} placeholder="ZYN-SKU-01" onChange={e=>setForm({...form,sku:e.target.value})}/></label>
        </div>
        <div className="split">
          <label>Category<input value={form.category} onChange={e=>setForm({...form,category:e.target.value})}/></label>
          <label>Pricing Model
            <select value={form.priceType} onChange={e=>setForm({...form,priceType:e.target.value})}>
              <option value="fixed">Fixed Price</option>
              <option value="quote">Request Quote</option>
            </select>
          </label>
        </div>
        <div className="split">
          <label>Base Price (₹)<input type="number" min="0" step="0.01" disabled={form.priceType==='quote'} value={form.price}
            onChange={e=>setForm({...form,price:Number(e.target.value)})}/></label>
          <label>Sale Price (₹)<input type="number" min="0" step="0.01" disabled={form.priceType==='quote'} value={form.salePrice??''} placeholder="Optional"
            onChange={e=>setForm({...form,salePrice:e.target.value===''?null:Number(e.target.value)})}/></label>
          <label>Stock Qty<input type="number" min="0" step="1" value={form.stock}
            onChange={e=>setForm({...form,stock:Number(e.target.value)})}/></label>
        </div>
        <label className="inline-label">
          <input type="checkbox" disabled={!verified} checked={verified&&Boolean(form.published)}
            onChange={e=>setForm({...form,published:e.target.checked})}/>
          {verified?'Publish live on storefront':'Publish live (requires Verified Seller KYC)'}
        </label>
        <label>Description *<textarea rows={3} required value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Describe pack quantity, dimensions, and marketplace compatibility…"/></label>
        <label>Specifications<textarea rows={2} value={form.specifications} onChange={e=>setForm({...form,specifications:e.target.value})} placeholder="Dimensions, GSM, weight, or compliance notes…"/></label>
      </div>}
    </AdminDrawer>
  </section>;
}
