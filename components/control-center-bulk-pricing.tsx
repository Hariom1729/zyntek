'use client';

import {useMemo,useState} from 'react';
import {AlertTriangle,CheckCircle2,Eye,History,Layers3,Play,RotateCcw} from 'lucide-react';
import type {BulkPricingBatchSummary,BulkPricingPreview} from '@/lib/bulk-pricing';
import {rupees} from '@/lib/space-shared';
import {post,Status,useJob} from './interactive';
import {pushToast} from './toast-provider';
import {InfoTip} from './dashboard-clarity';

type Scope='products'|'services'|'warehouses'|'warehouse_addons';
type Op='percent_price'|'flat_price'|'set_gst'|'reset_gst_inherit';
type Rounding='none'|'nearest_1'|'nearest_10'|'end_99';

export function BulkPricingManager({
  initialBatches,
  productCategories,
  serviceGroups,
  warehouseKeys,
  canEdit,
  onMutated,
}:{
  initialBatches:BulkPricingBatchSummary[];
  productCategories:string[];
  serviceGroups:string[];
  warehouseKeys:{key:string;title:string}[];
  canEdit:boolean;
  onMutated:()=>void;
}) {
  const [scope,setScope]=useState<Scope>('products');
  const [categoryFilter,setCategoryFilter]=useState('');
  const [operation,setOperation]=useState<Op>('percent_price');
  const [value,setValue]=useState<number>(10);
  const [rounding,setRounding]=useState<Rounding>('nearest_1');
  const [includeSalePrice,setIncludeSalePrice]=useState(true);

  const [preview,setPreview]=useState<BulkPricingPreview|null>(null);
  const [previewFingerprint,setPreviewFingerprint]=useState('');
  const [batches,setBatches]=useState<BulkPricingBatchSummary[]>(initialBatches);

  const previewJob=useJob();
  const applyJob=useJob();
  const rollbackJob=useJob();

  const currentPayload=useMemo(()=>({
    scope,
    categoryFilter,
    operation,
    ...(operation==='reset_gst_inherit'?{}:{value:Number(value)}),
    rounding,
    includeSalePrice,
  }),[scope,categoryFilter,operation,value,rounding,includeSalePrice]);

  const currentFingerprint=JSON.stringify(currentPayload);
  const previewIsFresh=preview!==null&&previewFingerprint===currentFingerprint&&preview.affectedCount>0;

  async function runPreview() {
    await previewJob.run(async()=>{
      const res=await post('admin/bulk-pricing/preview',currentPayload) as BulkPricingPreview;
      setPreview(res);
      setPreviewFingerprint(currentFingerprint);
      return `Dry-run complete: ${res.affectedCount} record(s) matched.`;
    });
  }

  async function applyBulk() {
    if(!canEdit||!previewIsFresh)return;
    await applyJob.run(async()=>{
      const res=await post('admin/bulk-pricing/apply',currentPayload) as {batchId:string;updatedCount:number;summary:string};
      const refreshed=await fetch('/api/admin/bulk-pricing/batches',{cache:'no-store'}).then(r=>r.json()).catch(()=>null);
      if(refreshed?.batches)setBatches(refreshed.batches);
      setPreview(null);
      setPreviewFingerprint('');
      onMutated();
      pushToast({
        title:`Bulk update applied (${res.updatedCount} items)`,
        description:`Batch ${res.batchId} saved with rollback snapshot.`,
        tone:'success',
      });
      return `Applied batch ${res.batchId}: ${res.summary}.`;
    });
  }

  async function rollbackBatch(batchId:string) {
    if(!canEdit)return;
    await rollbackJob.run(async()=>{
      const res=await post('admin/bulk-pricing/rollback',{batchId}) as {ok:boolean;batchId:string;restoredCount:number};
      setBatches(prev=>prev.map(b=>b.batchId===batchId?{...b,rolledBack:true,rolledBackAt:new Date().toISOString()}:b));
      onMutated();
      pushToast({
        title:`Rolled back ${batchId}`,
        description:`Restored ${res.restoredCount} record(s) to their exact pre-update values.`,
        tone:'success',
      });
      return `Rolled back ${batchId} (${res.restoredCount} record(s) restored).`;
    });
  }

  return <section className="cc-section">
    <div className="cc-section-head">
      <div>
        <h3>Bulk Price &amp; GST Updater <InfoTip tipKey="admin.rbac.audit"/></h3>
        <p className="muted">Preview exact before/after diffs first, apply atomically inside a PostgreSQL transaction, and roll back any batch in 1 click.</p>
      </div>
    </div>

    <div className="ops-card cc-card-form">
      <div className="split">
        <label>Target Scope
          <select value={scope} disabled={!canEdit} onChange={e=>{
            const next=e.target.value as Scope;
            setScope(next);
            setCategoryFilter('');
            if(next==='warehouse_addons'&&(operation==='set_gst'||operation==='reset_gst_inherit'))setOperation('percent_price');
          }}>
            <option value="products">Products &amp; Variants</option>
            <option value="services">Services &amp; Packages</option>
            <option value="warehouses">Warehouses &amp; Floor Bays</option>
            <option value="warehouse_addons">Standard Warehouse Add-Ons</option>
          </select>
        </label>

        {scope==='products'&&<label>Filter by Category (optional)
          <select value={categoryFilter} disabled={!canEdit} onChange={e=>setCategoryFilter(e.target.value)}>
            <option value="">All Product Categories</option>
            {productCategories.map(cat=><option key={cat} value={cat}>{cat}</option>)}
          </select>
        </label>}

        {scope==='services'&&<label>Filter by Group (optional)
          <select value={categoryFilter} disabled={!canEdit} onChange={e=>setCategoryFilter(e.target.value)}>
            <option value="">All Service Groups</option>
            {serviceGroups.map(g=><option key={g} value={g}>{g}</option>)}
          </select>
        </label>}

        {scope==='warehouses'&&<label>Filter by Facility (optional)
          <select value={categoryFilter} disabled={!canEdit} onChange={e=>setCategoryFilter(e.target.value)}>
            <option value="">All Facilities</option>
            {warehouseKeys.map(w=><option key={w.key} value={w.key}>{w.title}</option>)}
          </select>
        </label>}

        <label>Operation
          <select value={operation} disabled={!canEdit} onChange={e=>setOperation(e.target.value as Op)}>
            <option value="percent_price">Adjust Price by % (e.g. +10 or -5)</option>
            <option value="flat_price">Adjust Price by Flat ₹ (e.g. +50 or -25)</option>
            {scope!=='warehouse_addons'&&<option value="set_gst">Set Exact GST %</option>}
            {scope!=='warehouse_addons'&&<option value="reset_gst_inherit">Reset GST to Inherit Global Default</option>}
          </select>
        </label>

        {operation!=='reset_gst_inherit'&&<label>
          {operation==='percent_price'?'Percentage Change (%)':operation==='flat_price'?'Flat Amount Delta (₹)':'Exact GST Rate (%)'}
          <input type="number" step={operation==='set_gst'?'0.1':'1'} disabled={!canEdit} className="tabular-nums"
            value={value} onChange={e=>setValue(Number(e.target.value))}/>
        </label>}

        {(operation==='percent_price'||operation==='flat_price')&&<label>Rounding Rule
          <select value={rounding} disabled={!canEdit} onChange={e=>setRounding(e.target.value as Rounding)}>
            <option value="nearest_1">Nearest ₹1</option>
            <option value="nearest_10">Nearest ₹10</option>
            <option value="end_99">Psychological ₹99 ending</option>
            <option value="none">Exact (2 decimals)</option>
          </select>
        </label>}
      </div>

      {scope==='products'&&(operation==='percent_price'||operation==='flat_price')&&(
        <label className="inline-label" style={{marginTop:8}}>
          <input type="checkbox" checked={includeSalePrice} disabled={!canEdit} onChange={e=>setIncludeSalePrice(e.target.checked)}/>
          <span>Scale active sale prices proportionally (preserving salePrice &lt; regular price)</span>
        </label>
      )}

      <div className="actions" style={{marginTop:14}}>
        <button type="button" className="button secondary" disabled={!canEdit||previewJob.busy} onClick={runPreview}>
          <Eye size={15}/> {previewJob.busy?'Running Dry-Run…':'1. Dry-Run Preview'}
        </button>
        <button type="button" className="button" disabled={!canEdit||!previewIsFresh||applyJob.busy} onClick={applyBulk}>
          <Play size={15}/> {applyJob.busy?'Applying Atomically…':`2. Apply Atomically${previewIsFresh?` (${preview.affectedCount})`:''}`}
        </button>
      </div>
      <Status job={previewJob}/>
      <Status job={applyJob}/>
    </div>

    {/* Dry-Run Preview Table */}
    {preview&&<div className="ops-card cc-bulk-preview">
      <div className="cc-card-head">
        <div>
          <h4><Layers3 size={15} aria-hidden="true"/> Dry-Run Diff Preview — {preview.summary}</h4>
          <small className="muted">{previewIsFresh?'No database rows have changed yet. Click "Apply Atomically" above to commit.':'Inputs changed — click "Dry-Run Preview" again to refresh.'}</small>
        </div>
        <span className="cc-pill-mono tabular-nums">{preview.affectedCount} matched</span>
      </div>

      {preview.warnings.length>0&&<div className="cc-warning-list">
        {preview.warnings.map(w=><p key={w}><AlertTriangle size={14} aria-hidden="true"/> {w}</p>)}
      </div>}

      {preview.rows.length>0?(
        <div className="table-wrap">
          <table className="tabular-nums">
            <thead>
              <tr>
                <th>Item</th>
                <th>Group</th>
                <th>Before Price</th>
                <th>After Price</th>
                <th>Before GST</th>
                <th>After GST</th>
              </tr>
            </thead>
            <tbody>
              {preview.rows.slice(0,40).map(row=><tr key={row.kind+row.key}>
                <td><strong>{row.title}</strong><br/><small className="muted">{row.key}{row.note?` · ${row.note}`:''}</small></td>
                <td>{row.group}</td>
                <td>{row.beforePrice!=null?rupees(row.beforePrice):'—'}</td>
                <td><strong>{row.afterPrice!=null?rupees(row.afterPrice):'—'}</strong>{row.deltaPrice!==0&&<small className="muted"> ({row.deltaPrice>0?'+':''}{rupees(row.deltaPrice)})</small>}</td>
                <td>{row.beforeGst!=null?`${row.beforeGst}%`:`Global (${row.effectiveBeforeGst??0}%)`}</td>
                <td><strong>{row.afterGst!=null?`${row.afterGst}%`:`Global (${row.effectiveAfterGst??0}%)`}</strong></td>
              </tr>)}
            </tbody>
          </table>
          {preview.rows.length>40&&<p className="muted" style={{marginTop:8}}>Showing first 40 of {preview.rows.length} matched items.</p>}
        </div>
      ):<p className="muted">No items matched this filter.</p>}
    </div>}

    {/* Recent Bulk Batches + 1-Click Rollback */}
    <div className="ops-card cc-card-form">
      <div className="cc-card-head">
        <div>
          <h4><History size={15} aria-hidden="true"/> Recent Bulk Batches &amp; 1-Click Rollback</h4>
          <small className="muted">Every applied batch stores its full pre-update snapshot in AuditLog for instant atomic restoration.</small>
        </div>
      </div>
      <Status job={rollbackJob}/>
      {batches.length>0?(
        <div className="table-wrap">
          <table className="tabular-nums">
            <thead>
              <tr>
                <th>Batch ID</th>
                <th>Summary</th>
                <th>Actor</th>
                <th>Applied At</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {batches.map(b=><tr key={b.batchId}>
                <td><strong>{b.batchId}</strong></td>
                <td>{b.summary}</td>
                <td>{b.actorEmail}</td>
                <td>{new Date(b.createdAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</td>
                <td>{b.rolledBack?<span className="cc-pill-mono">Rolled back</span>:<span className="cc-pill-mono is-active"><CheckCircle2 size={12}/> Active</span>}</td>
                <td>
                  {b.rolledBack?(
                    <small className="muted">Restored</small>
                  ):(
                    <button type="button" className="button secondary small" disabled={!canEdit||rollbackJob.busy}
                      onClick={()=>rollbackBatch(b.batchId)}>
                      <RotateCcw size={13}/> 1-Click Rollback
                    </button>
                  )}
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>
      ):<p className="muted">No bulk pricing batches have been applied yet.</p>}
    </div>
  </section>;
}
