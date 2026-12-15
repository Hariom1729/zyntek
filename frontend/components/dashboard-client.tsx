'use client';
import {useState} from 'react';
import {editable,fieldLabel,options} from '@shared/admin-config';
import {assistantName} from '@ml/analytics/assistant-language';
import {post,Status,useJob,money} from './interactive';
import {FieldHint,InfoTip} from './dashboard-clarity';
import {ProductImagePicker,type PickerMediaItem} from './product-image-picker';
type Data=Record<string,any>;
const stringLists=new Set(['benefits','process','gallery','tags','platforms','steps','suggestions','knowledge','keywords','blockedDates','permissions']);
const longFields=new Set(['description','fullDescription','body','about','answer','quote','arrival','terms','restrictions','notes','reply','welcome','requirements','audience','specifications','shippingInfo','returnInfo']);
const assistantMetrics={
  usable:'Usable capacity',occupied:'Physically occupied',empty:'Physically empty',percentage:'Occupancy percentage',
  reserved:'Reserved but empty',held:'Checkout holds',blocked:'Blocked capacity',
};
const optionalEmpty=new Set(['scheduledAt','scheduledPrice','expires','redirect']);
function parseCsv(text:string):string[][] {
  const rows:string[][]=[];
  let row:string[]=[],value='',quoted=false;
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(char==='"'){
      if(quoted&&text[i+1]==='"'){value+='"';i++;}
      else quoted=!quoted;
    } else if(!quoted&&char===','){row.push(value);value='';}
    else if(!quoted&&char==='\n'){rows.push([...row,value.replace(/\r$/,'')]);row=[];value='';}
    else value+=char;
  }
  if(quoted)throw Error('CSV contains an unclosed quoted cell.');
  if(row.length||value) rows.push([...row,value.replace(/\r$/,'')]);
  return rows;
}
function extractMediaKeys(row?:Data):string[] {
  if(!row)return [];
  const keys:string[]=[];
  const add=(v:unknown)=>{if(typeof v==='string'&&v.trim()&&!keys.includes(v.trim()))keys.push(v.trim());};
  add(row.imageMedia);
  add(row.thumbnailMedia);
  if(Array.isArray(row.media))row.media.forEach(add);
  else add(row.media);
  return keys;
}

export function AdminEditor({kind,row,area,facilities=[],mediaOptions=[]}:{kind:string;row?:Data;area:string;facilities?:Data[];mediaOptions?:PickerMediaItem[]}) {
  const job=useJob(),defaults=editable[kind],singleton=['settings','chatbot'].includes(kind),[id,setId]=useState(row?.key??(kind==='settings'?'website':kind==='chatbot'?'settings':''));
  const [productMediaKeys,setProductMediaKeys]=useState<string[]>(()=>extractMediaKeys(row));
  const [productTitleVal,setProductTitleVal]=useState<string>(String(row?.title??''));
  const [mediaPool,setMediaPool]=useState<PickerMediaItem[]>(mediaOptions);
  if(!defaults)return null;
  const fieldEntries=Object.entries(defaults);
  return <form className="panel form editor" onSubmit={event=>{
    event.preventDefault();const fields=new FormData(event.currentTarget);
    void job.run(async()=>{
      const data=Object.fromEntries(fieldEntries.flatMap(([field,defaultValue])=>{
        if(field==='assistantMetrics')return [[field,fields.getAll(field)]];
        const value=String(fields.get(field)??'').trim();
        if(optionalEmpty.has(field)&&value===''&&field!=='scheduledPrice')return [];
        if(field==='scheduledPrice'&&!fields.get('scheduledAt'))return [];
        if(typeof defaultValue==='boolean')return [[field,fields.has(field)]];
        if((typeof defaultValue==='number'||defaultValue===null)&&value!=='')return [[field,Number(value)]];
        if(defaultValue===null)return [[field,null]];
        if(Array.isArray(defaultValue))return [[field,stringLists.has(field)?value.split('\n').map(line=>line.trim()).filter(Boolean):JSON.parse(value||'[]')]];
        return [[field,value]];
      }));
      if(kind==='product'){
        data.media=productMediaKeys;
        data.imageMedia=productMediaKeys[0]??'';
        data.thumbnailMedia=productMediaKeys[0]??'';
      }
      const key=id.trim()||String(data.title??'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
      await post('admin/'+kind,{key,data});location.assign('/admin/'+area+'?saved=1');
    });
  }}><h3>{row?'Edit '+(row.title??row.key):'Create record'} <InfoTip tipKey="admin.cc.liveEdit"/></h3>
    {kind==='product'&&<div style={{marginBottom:14}}>
      <ProductImagePicker
        mode="admin"
        label="Product Images"
        productTitle={productTitleVal}
        mediaKeys={productMediaKeys}
        availableMedia={mediaPool}
        maxImages={8}
        onChange={setProductMediaKeys}
        onAssetAdded={asset=>setMediaPool(prev=>[asset,...prev.filter(x=>x.key!==asset.key)])}
      />
    </div>}
    {!singleton&&<label>{kind==='coupon'?'Coupon code':kind==='seo'?'Page path':'Record key / URL slug'}<input value={id} onChange={e=>setId(e.target.value)} readOnly={!!row} required={['coupon','seo','role'].includes(kind)}/>
      <FieldHint
        what={kind==='coupon'?'Uppercase promo code customers enter at checkout.':kind==='seo'?'Exact public URL path starting with /.':'URL-friendly identifier used in page links.'}
        why={row?'Locked after creation so existing links and bookmarks never break.':'Determines the permanent address or lookup code for this record.'}
        example={kind==='coupon'?'MONSOON15':kind==='seo'?'/warehouses':'amazon-account-management'}
      />
    </label>}
    <div className="editor-grid">{fieldEntries.map(([field,defaultValue])=>{
      const displayName=kind==='chatbot'&&field==='name';
      const initial=displayName?assistantName(row?.name):row?.[field]??defaultValue, choices=options[kind+'.'+field];
      if(field==='assistantMetrics')return <fieldset key={field} className="wide">
        <legend>Public assistant figures</legend><p>Bookable availability is public. Select any additional figures visitors can see.</p>
        {Object.entries(assistantMetrics).map(([key,label])=><label className="inline-label" key={key}>
          <input type="checkbox" name={field} value={key} defaultChecked={Array.isArray(initial)&&initial.includes(key)}/>{label}
        </label>)}
      </fieldset>;
      if(typeof defaultValue==='boolean')return <label className="inline-label" key={field}><input type="checkbox" name={field} defaultChecked={initial}/>{fieldLabel(field)}</label>;
      return <label key={field} className={longFields.has(field)||Array.isArray(defaultValue)?'wide':''}>{displayName?'Assistant display name':fieldLabel(field)}
        {choices?<select name={field} defaultValue={initial}>{choices.map(value=><option key={value}>{value}</option>)}</select>:
          field==='facility'?<select required name={field} defaultValue={initial}><option value="">Select warehouse</option>{facilities.map(w=><option value={w.key} key={w.key}>{w.title}</option>)}</select>:
          Array.isArray(defaultValue)?<textarea rows={Math.min(8,Math.max(3,initial.length+1))} name={field} defaultValue={stringLists.has(field)?initial.join('\n'):JSON.stringify(initial,null,2)} aria-description={stringLists.has(field)?'One entry per line':'JSON list'}/>:
          longFields.has(field)?<textarea rows={4} name={field} defaultValue={initial}/>:
          <input name={field} defaultValue={initial??''} type={typeof defaultValue==='number'||defaultValue===null?'number':field==='time'?'time':['expires','date'].includes(field)?'date':'text'}
            onChange={kind==='product'&&field==='title'?e=>setProductTitleVal(e.target.value):undefined}
            step={typeof defaultValue==='number'||defaultValue===null?'any':undefined} min={typeof defaultValue==='number'||defaultValue===null?0:undefined} required={field==='title'}/>}
      </label>;
    })}</div><div className="actions"><button className="button" disabled={job.busy}>{job.busy?'Saving…':'Save changes'}</button><a className="button secondary" href={'/admin/'+area}>Cancel</a></div><Status job={job}/>
  </form>;
}
export function Archive({kind,reference,area}:{kind:string;reference:string;area:string}) {
  const job=useJob();
  return <><button className="button secondary small" type="button" disabled={job.busy} onClick={()=>{
    if(window.confirm('Archive '+reference+'? Historical purchases will keep their records.')) void job.run(async()=>{await post('admin/'+kind,{key:reference,archive:true});location.assign('/admin/'+area+'?saved=1');});
  }}>Archive</button><Status job={job}/></>;
}
export function BookingOps({reference,slots}:{reference:string;slots:Data[]}) {
  const [action,setAction]=useState('receive'),job=useJob();
  return <form className="panel form" onSubmit={event=>{event.preventDefault();const data=Object.fromEntries(new FormData(event.currentTarget));if(action==='cancel'&&!confirm('Cancel this booking?'))return;
    void job.run(async()=>{await post('admin/booking/'+reference,{...data,quantity:data.quantity?Number(data.quantity):undefined,closeInbound:data.closeInbound==='on'});location.reload();});}}>
    <h3>Manage receiving and release</h3>
    <label>Action<select name="action" value={action} onChange={e=>setAction(e.target.value)}><option value="receive">Receive goods</option><option value="release">Release goods</option><option value="reschedule">Reschedule</option><option value="cancel">Cancel booking</option></select></label>
    {['receive','release'].includes(action)&&<label>Quantity<input name="quantity" type="number" min="1" required/></label>}
    {action==='receive'&&<><label>Storage location<input name="location" required/></label><label className="inline-label"><input type="checkbox" name="closeInbound"/>Close inbound delivery</label></>}
    {action==='reschedule'&&<label>Receiving slot<select name="slot" required><option value="">Select a slot</option>{slots.map(s=><option key={s.key} value={s.key}>{s.date} · {s.time} IST</option>)}</select></label>}
    <label>Discrepancy, damage or other notes<textarea name="note" rows={3}/></label><button className="button" disabled={job.busy}>Record update</button><Status job={job}/></form>;
}
export function RefundForm({payment}:{payment:Data}) {
  const job=useJob();
  return <form className="panel form" onSubmit={event=>{event.preventDefault();const amount=Number(new FormData(event.currentTarget).get('amount'));if(!confirm('Request a refund of '+money(amount*100)+'?'))return;
    void job.run(async()=>{await post('admin/payment/'+payment.key,{amount});location.reload();});}}>
    <h3>Request refund</h3><p>Available to refund: {money(payment.amount-payment.refunded)}</p>
    <label>Amount (₹)<input name="amount" required type="number" step=".01" min=".01" max={(payment.amount-payment.refunded)/100}/></label><button className="button" disabled={job.busy}>Submit refund</button><Status job={job}/></form>;
}
export function TeamForm({roles}:{roles:string[]}) {
  const job=useJob();
  return <form className="panel form" onSubmit={event=>{event.preventDefault();const data=Object.fromEntries(new FormData(event.currentTarget));if(!confirm('Change the role for this account?'))return;
    void job.run(async()=>{await post('admin/team',data);location.reload();});}}>
    <h3>Assign a role</h3><label>Account email<input name="email" type="email" required/></label><label>Role<select name="role">{roles.map(role=><option key={role}>{role}</option>)}</select></label>
    <button className="button" disabled={job.busy}>Update access</button><Status job={job}/></form>;
}
export function ProductCsv({products}:{products:Data[]}) {
  const job=useJob();
  const fields=['key','title','sku','category','description','price','stock','priceType','published','checkout','quotes'];
  return <details className="panel"><summary>Product CSV import and export</summary><p>Import columns: {fields.join(', ')}. Rows are saved as drafts for review.</p>
    <div className="actions"><button type="button" className="button secondary small" onClick={()=>{
      const render=(value:unknown)=>'"'+String(value??'').replace(/^[=+\-@]/,"'$&").replaceAll('"','""')+'"';
      const blob=new Blob([[fields.join(','),...products.map(product=>fields.map(field=>render(product[field])).join(','))].join('\n')],{type:'text/csv'});
      const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='zyntek-products.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }}>Export CSV</button></div>
    <label>Import a CSV file<input type="file" accept=".csv,text/csv" disabled={job.busy} onChange={event=>{
      const file=event.target.files?.[0];if(!file)return;
      void job.run(async()=>{
        const [header,...rows]=parseCsv(await file.text());
        if(!header?.includes('title')||!header.includes('key')||rows.length>50) throw Error('Use the exported column names and up to 50 rows.');
        const existing=new Set(products.map(p=>p.key));
        let saved=0;
        for(const row of rows.filter(r=>r.some(Boolean))){
          const values=Object.fromEntries(header.map((name,index)=>[name,row[index]??'']));
          if(existing.has(values.key)) continue;
          try {
            await post('admin/product',{key:values.key,data:{title:values.title,sku:values.sku,category:values.category,description:values.description,price:Number(values.price),
              stock:Number(values.stock),priceType:values.priceType==='quote'?'quote':'fixed',published:false,checkout:values.checkout==='true',quotes:values.quotes!=='false'}});
            saved++;existing.add(values.key);
          } catch(error){throw Error(`Saved ${saved} draft(s). ${values.key}: ${(error as Error).message}`);}
        }
        return 'Saved '+saved+' draft product(s). Refresh to review.';
      });
    }}/></label><Status job={job}/></details>;
}

export function MilestoneForm({customer,services}:{customer:string;services:Data[]}) {
  const job=useJob();
  return <form className="panel form" onSubmit={event=>{
    event.preventDefault();
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    void job.run(async()=>{await post('admin/milestone/'+customer,{...fields,quantity:Number(fields.quantity)});location.reload();});
  }}>
    <h3>Record completed work</h3>
    <label>Work completed<input name="title" required maxLength={220} placeholder="e.g. Amazon listings completed"/></label>
    <label>Service<select name="service"><option value="">General operations</option>{services.map(service=><option value={service.key} key={service.key}>{service.title}</option>)}</select></label>
    <div className="split"><label>Quantity<input name="quantity" required type="number" min="0"/></label><label>Unit<input name="unit" required placeholder="e.g. listings"/></label></div>
    <label>Performed on<input name="performedOn" type="date" required/></label><label>Notes<textarea name="notes" rows={3}/></label>
    <button className="button" disabled={job.busy}>Save completed work</button><Status job={job}/>
  </form>;
}

export function AdminTable({rows,area,kind,archivable,initialQuery,initialStatus}:{rows:Data[];area:string;kind:string;archivable:boolean;initialQuery?:string;initialStatus?:string}) {
  const [search,setSearch]=useState(initialQuery??'');
  const [statusFilter,setStatusFilter]=useState(initialStatus??'');
  const [sortBy,setSortBy]=useState<'updated_desc'|'updated_asc'|'title_asc'|'status_asc'>('updated_desc');
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<string[]>([]);
  const job=useJob();

  const rowStatus=(row:Data)=>row.status??(row.archived?'archived':row.published?'published':'draft');
  const statuses=[...new Set(rows.map(rowStatus))];
  const filtered=rows.filter(row=>{
    const q=search.trim().toLowerCase();
    const matchesQ=!q||[row.key,row.title,row.name,row.email,row.sku,row.company,row.reference,row.contact].join(' ').toLowerCase().includes(q);
    const matchesS=!statusFilter||rowStatus(row)===statusFilter;
    return matchesQ&&matchesS;
  }).toSorted((a,b)=>{
    if(sortBy==='updated_asc')return String(a.updatedAt??'').localeCompare(String(b.updatedAt??''));
    if(sortBy==='title_asc')return String(a.title??a.name??a.reference??a.key).localeCompare(String(b.title??b.name??b.reference??b.key));
    if(sortBy==='status_asc')return String(rowStatus(a)).localeCompare(String(rowStatus(b)));
    return String(b.updatedAt??'').localeCompare(String(a.updatedAt??''));
  });

  const size=15,totalPages=Math.max(1,Math.ceil(filtered.length/size));
  const safePage=Math.min(page,totalPages);
  const visible=filtered.slice((safePage-1)*size,safePage*size);
  const allVisibleSelected=visible.length>0&&visible.every(r=>selected.includes(r.key));

  function exportCsv(targetRows:Data[]) {
    const cell=(v:unknown)=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
    const csv=[['key','title','status','updatedAt'].join(','),...targetRows.map(r=>[r.key,r.title??r.name??r.reference??r.key,rowStatus(r),r.updatedAt??''].map(cell).join(','))].join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'})),link=document.createElement('a');
    link.href=url;link.download=area+'-export.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),500);
  }

  async function bulkArchive() {
    if(!selected.length||!window.confirm('Archive '+selected.length+' selected record(s)?'))return;
    await job.run(async()=>{
      for(const key of selected)await post('admin/'+kind,{key,archive:true});
      location.reload();
    });
  }

  return <section className="panel admin-list">
    <div className="filter-bar">
      <label>Search<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Name, key or SKU"/></label>
      <label>Status<select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(1);}}><option value="">All statuses</option>{statuses.map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select></label>
      <label>Sort by<select value={sortBy} onChange={e=>setSortBy(e.target.value as typeof sortBy)}><option value="updated_desc">Newest first</option><option value="updated_asc">Oldest first</option><option value="title_asc">Name A–Z</option><option value="status_asc">Status</option></select></label>
      <button type="button" className="button secondary small" onClick={()=>exportCsv(selected.length?filtered.filter(r=>selected.includes(r.key)):filtered)}>Export CSV</button>
    </div>
    {selected.length>0&&<div className="table-toolbar">
      <span>{selected.length} selected</span>
      <div className="actions">
        <button type="button" className="button secondary small" onClick={()=>exportCsv(filtered.filter(r=>selected.includes(r.key)))}>Export selected</button>
        {archivable&&<button type="button" className="button secondary small" disabled={job.busy} onClick={bulkArchive}>Archive selected</button>}
        <button type="button" className="text-link" onClick={()=>setSelected([])}>Clear</button>
      </div>
    </div>}
    <Status job={job}/>
    {!filtered.length?<p className="empty">No matching records.</p>:<>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Records table"><table><thead><tr>
        <th style={{width:34}}><input type="checkbox" aria-label="Select visible rows" checked={allVisibleSelected} onChange={e=>setSelected(prev=>e.target.checked?[...new Set([...prev,...visible.map(r=>r.key)])]:prev.filter(k=>!visible.some(r=>r.key===k)))}/></th>
        <th>Record</th><th>Status</th><th>Updated</th><th><span className="sr-only">Open</span></th>
      </tr></thead><tbody>
        {visible.map(row=>{
          const st=rowStatus(row);
          return <tr key={row.key}>
            <td><input type="checkbox" aria-label={'Select '+row.key} checked={selected.includes(row.key)} onChange={e=>setSelected(prev=>e.target.checked?[...prev,row.key]:prev.filter(k=>k!==row.key))}/></td>
            <td><strong>{row.title??row.name??row.reference??row.key}</strong><small>{row.summary??row.key}</small></td>
            <td><span data-status={st} className={'status '+(['active','paid','confirmed','captured','published','completed'].includes(st)?'positive':'')}>{st.replaceAll('_',' ')}</span></td>
            <td>{row.updatedAt?new Date(row.updatedAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</td>
            <td><a className="text-link" href={'/admin/'+area+'?record='+encodeURIComponent(row.key)}>View</a></td>
          </tr>;
        })}
      </tbody></table></div>
      <div className="pagination">
        <span>{filtered.length} records · page {safePage} of {totalPages}</span>
        {safePage>1&&<button type="button" className="text-link" onClick={()=>setPage(p=>p-1)}>Previous</button>}
        {safePage<totalPages&&<button type="button" className="text-link" onClick={()=>setPage(p=>p+1)}>Next</button>}
      </div>
    </>}
  </section>;
}
