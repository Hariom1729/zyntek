'use client';

import {useMemo,useState} from 'react';
import {AlertTriangle,Image as ImageIcon,Plus,Search,Trash2} from 'lucide-react';
import {STOREFRONT_DICTIONARY,type TranslationKey} from '@shared/storefront-i18n';
import type {
  DockDefaultsConfig,
  HomeMediaWalkthroughConfig,
  MarketplaceCatalogConfig,
  NavigationI18nConfig,
  NetworkCasesWorkflowConfig,
  ReadinessGraderConfig,
  SellerPlaybooksConfig,
  TechStackLeadershipConfig,
} from '@shared/cms-modules-shared';

export type CmsMediaOption={
  key:string;
  title:string;
  alt:string;
  src:string;
};

function CmsMediaPicker({
  label,
  src,
  alt,
  mediaKey,
  media,
  duplicateCounts,
  disabled,
  onChange,
}:{
  label:string;
  src:string;
  alt:string;
  mediaKey?:string;
  media:CmsMediaOption[];
  duplicateCounts:Map<string,number>;
  disabled?:boolean;
  onChange:(patch:{src:string;alt:string;mediaKey?:string})=>void;
}) {
  const norm=(src||'').trim().toLowerCase();
  const isDuplicate=norm.length>0&&(duplicateCounts.get(norm)??0)>1;

  return <div className="cc-cms-media-box">
    <div className="cc-cms-media-thumb">
      {src?<img src={src} alt={alt||label} loading="lazy"/>:<ImageIcon size={20} aria-hidden="true"/>}
    </div>
    <div className="cc-cms-media-fields">
      <label>
        <span>{label} — Media Library</span>
        <select
          disabled={disabled}
          value={mediaKey??''}
          onChange={e=>{
            const pickedKey=e.target.value;
            const asset=media.find(m=>m.key===pickedKey);
            if(asset) {
              onChange({src:asset.src,alt:alt||asset.alt||asset.title,mediaKey:asset.key});
            } else {
              onChange({src,alt,mediaKey:undefined});
            }
          }}
        >
          <option value="">Custom / Default URL</option>
          {media.map(m=><option key={m.key} value={m.key}>{m.title} ({m.key})</option>)}
        </select>
      </label>
      <div className="cc-cms-two-col">
        <label>
          <span>Image URL / Path</span>
          <input
            disabled={disabled}
            value={src}
            onChange={e=>onChange({src:e.target.value,alt,mediaKey:undefined})}
            placeholder="/images/..."
          />
        </label>
        <label>
          <span>Alt Text</span>
          <input
            disabled={disabled}
            value={alt}
            onChange={e=>onChange({src,alt:e.target.value,mediaKey})}
            placeholder="Describe image for accessibility"
          />
        </label>
      </div>
      {isDuplicate&&<p className="cc-cms-dup-warn" role="status">
        <AlertTriangle size={14} aria-hidden="true"/> Duplicate image URL detected across slots — pick a unique image to preserve ZYNTEK’s zero-duplicate standard.
      </p>}
    </div>
  </div>;
}

/* ── 1. Navigation, Mega-Footer & EN/HI Dictionary Editor ── */
export function NavigationI18nEditor({
  value,
  onChange,
  disabled,
}:{
  value:NavigationI18nConfig;
  onChange:(next:NavigationI18nConfig)=>void;
  disabled?:boolean;
}) {
  const [sub,setSub]=useState<'header'|'footer'|'i18n'>('header');
  const [search,setSearch]=useState('');
  const dictKeys=useMemo(()=>Object.keys(STOREFRONT_DICTIONARY) as TranslationKey[],[]);
  const filteredKeys=useMemo(()=>{
    const q=search.trim().toLowerCase();
    if(!q)return dictKeys;
    return dictKeys.filter(k=>{
      const def=STOREFRONT_DICTIONARY[k];
      return k.toLowerCase().includes(q)||def.en.toLowerCase().includes(q)||def.hi.toLowerCase().includes(q);
    });
  },[dictKeys,search]);

  return <div className="cc-cms-editor">
    <div className="cc-cms-subtabs" role="tablist">
      <button type="button" role="tab" aria-selected={sub==='header'} className={'cc-pill-mono'+(sub==='header'?' is-active':'')} onClick={()=>setSub('header')}>Header Nav ({value.headerNav.length})</button>
      <button type="button" role="tab" aria-selected={sub==='footer'} className={'cc-pill-mono'+(sub==='footer'?' is-active':'')} onClick={()=>setSub('footer')}>Mega-Footer ({value.footerColumns.length} cols)</button>
      <button type="button" role="tab" aria-selected={sub==='i18n'} className={'cc-pill-mono'+(sub==='i18n'?' is-active':'')} onClick={()=>setSub('i18n')}>EN / हिन्दी Labels ({Object.keys(value.i18nOverrides).length} overrides)</button>
    </div>

    {sub==='header'&&<div className="cc-cms-stack">
      <div className="cc-cms-row-card">
        <label className="inline-label">
          <input
            type="checkbox"
            disabled={disabled}
            checked={value.toolsMenuEnabled!==false}
            onChange={e=>onChange({...value,toolsMenuEnabled:e.target.checked})}
          />
          <span>Show <strong>Tools</strong> (33 PDF Tools) Mega-Dropdown in Top Navbar</span>
        </label>
      </div>
      <div className="cc-cms-section-head">
        <h4>Top Header Navigation Links</h4>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||value.headerNav.length>=12}
          onClick={()=>onChange({...value,headerNav:[...value.headerNav,{label:'New Link',href:'/services',enabled:true}]})}
        ><Plus size={14}/> Add Link</button>
      </div>
      {value.headerNav.map((item,idx)=><div key={idx} className="cc-cms-row-card">
        <div className="cc-cms-inline-grid">
          <label><span>Label</span><input disabled={disabled} value={item.label} onChange={e=>onChange({...value,headerNav:value.headerNav.map((r,i)=>i===idx?{...r,label:e.target.value}:r)})}/></label>
          <label><span>URL Path</span><input disabled={disabled} value={item.href} onChange={e=>onChange({...value,headerNav:value.headerNav.map((r,i)=>i===idx?{...r,href:e.target.value}:r)})}/></label>
          <label><span>i18n Key (optional)</span><input disabled={disabled} value={item.key??''} placeholder="e.g. nav.products" onChange={e=>onChange({...value,headerNav:value.headerNav.map((r,i)=>i===idx?{...r,key:e.target.value||undefined}:r)})}/></label>
          <div className="cc-cms-row-actions">
            <label className="inline-label"><input type="checkbox" disabled={disabled} checked={item.enabled!==false} onChange={e=>onChange({...value,headerNav:value.headerNav.map((r,i)=>i===idx?{...r,enabled:e.target.checked}:r)})}/> Visible</label>
            <button type="button" className="button secondary small" disabled={disabled||value.headerNav.length<=1} aria-label="Remove nav link" onClick={()=>onChange({...value,headerNav:value.headerNav.filter((_,i)=>i!==idx)})}><Trash2 size={14}/></button>
          </div>
        </div>
      </div>)}

      <div className="cc-cms-section-head" style={{marginTop:14}}>
        <h4>Services Dropdown Feature Links</h4>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||value.servicesDropdownExtras.length>=8}
          onClick={()=>onChange({...value,servicesDropdownExtras:[...value.servicesDropdownExtras,{title:'New Service Hub',description:'Short description shown in dropdown.',href:'/services'}]})}
        ><Plus size={14}/> Add Dropdown Item</button>
      </div>
      {value.servicesDropdownExtras.map((ex,idx)=><div key={idx} className="cc-cms-row-card">
        <div className="cc-cms-inline-grid">
          <label><span>Title</span><input disabled={disabled} value={ex.title} onChange={e=>onChange({...value,servicesDropdownExtras:value.servicesDropdownExtras.map((r,i)=>i===idx?{...r,title:e.target.value}:r)})}/></label>
          <label><span>URL</span><input disabled={disabled} value={ex.href} onChange={e=>onChange({...value,servicesDropdownExtras:value.servicesDropdownExtras.map((r,i)=>i===idx?{...r,href:e.target.value}:r)})}/></label>
          <label><span>Description</span><input disabled={disabled} value={ex.description} onChange={e=>onChange({...value,servicesDropdownExtras:value.servicesDropdownExtras.map((r,i)=>i===idx?{...r,description:e.target.value}:r)})}/></label>
          <div className="cc-cms-row-actions">
            <button type="button" className="button secondary small" disabled={disabled} aria-label="Remove dropdown link" onClick={()=>onChange({...value,servicesDropdownExtras:value.servicesDropdownExtras.filter((_,i)=>i!==idx)})}><Trash2 size={14}/></button>
          </div>
        </div>
      </div>)}
    </div>}

    {sub==='footer'&&<div className="cc-cms-stack">
      <div className="cc-cms-section-head">
        <h4>Mega-Footer Columns ({value.footerColumns.length})</h4>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||value.footerColumns.length>=6}
          onClick={()=>onChange({...value,footerColumns:[...value.footerColumns,{id:`col-${Date.now()}`,title:'New Column',links:[{label:'Services',href:'/services'}]}]})}
        ><Plus size={14}/> Add Column</button>
      </div>
      {value.footerColumns.map((col,cIdx)=><div key={col.id+cIdx} className="cc-cms-row-card">
        <div className="cc-cms-section-head">
          <label style={{flex:1}}><span>Column Heading</span><input disabled={disabled} value={col.title} onChange={e=>onChange({...value,footerColumns:value.footerColumns.map((c,i)=>i===cIdx?{...c,title:e.target.value}:c)})}/></label>
          <div className="actions">
            <button type="button" className="button secondary small" disabled={disabled||col.links.length>=12} onClick={()=>onChange({...value,footerColumns:value.footerColumns.map((c,i)=>i===cIdx?{...c,links:[...c.links,{label:'New Link',href:'/'}]}:c)})}><Plus size={13}/> Link</button>
            <button type="button" className="button secondary small" disabled={disabled||value.footerColumns.length<=1} aria-label="Remove column" onClick={()=>onChange({...value,footerColumns:value.footerColumns.filter((_,i)=>i!==cIdx)})}><Trash2 size={14}/></button>
          </div>
        </div>
        <div className="cc-cms-sublist">
          {col.links.map((lnk,lIdx)=><div key={lIdx} className="cc-cms-link-pair">
            <input disabled={disabled} aria-label="Footer link label" value={lnk.label} placeholder="Link label" onChange={e=>onChange({...value,footerColumns:value.footerColumns.map((c,i)=>i===cIdx?{...c,links:c.links.map((l,j)=>j===lIdx?{...l,label:e.target.value}:l)}:c)})}/>
            <input disabled={disabled} aria-label="Footer link URL" value={lnk.href} placeholder="/path" onChange={e=>onChange({...value,footerColumns:value.footerColumns.map((c,i)=>i===cIdx?{...c,links:c.links.map((l,j)=>j===lIdx?{...l,href:e.target.value}:l)}:c)})}/>
            <button type="button" className="button secondary small" disabled={disabled||col.links.length<=1} aria-label="Remove link" onClick={()=>onChange({...value,footerColumns:value.footerColumns.map((c,i)=>i===cIdx?{...c,links:c.links.filter((_,j)=>j!==lIdx)}:c)})}><Trash2 size={13}/></button>
          </div>)}
        </div>
      </div>)}
    </div>}

    {sub==='i18n'&&<div className="cc-cms-stack">
      <label className="cc-cms-search">
        <Search size={15} aria-hidden="true"/>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filter UI keys by key name, English, or Hindi label..."/>
      </label>
      <p className="muted" style={{fontSize:'.84rem',margin:0}}>Leave a field blank to inherit the built-in default translation. Non-empty overrides apply immediately across both SSR and client renders.</p>
      <div className="cc-cms-i18n-list">
        {filteredKeys.map(k=>{
          const def=STOREFRONT_DICTIONARY[k];
          const cur=value.i18nOverrides[k]??{};
          const updateOverride=(lang:'en'|'hi',nextText:string)=>{
            const nextMap={...value.i18nOverrides};
            const merged={...(nextMap[k]??{}),[lang]:nextText};
            if(!merged.en?.trim()&&!merged.hi?.trim()) {
              delete nextMap[k];
            } else {
              nextMap[k]={
                ...(merged.en?.trim()?{en:merged.en}:{}),
                ...(merged.hi?.trim()?{hi:merged.hi}:{}),
              };
            }
            onChange({...value,i18nOverrides:nextMap});
          };
          return <div key={k} className="cc-cms-row-card">
            <div className="cc-cms-i18n-key"><code>{k}</code></div>
            <div className="cc-cms-two-col">
              <label>
                <span>English (EN) · Default: {def.en}</span>
                <input disabled={disabled} value={cur.en??''} placeholder={def.en} onChange={e=>updateOverride('en',e.target.value)}/>
              </label>
              <label>
                <span>हिन्दी (HI) · Default: {def.hi}</span>
                <input disabled={disabled} value={cur.hi??''} placeholder={def.hi} onChange={e=>updateOverride('hi',e.target.value)}/>
              </label>
            </div>
          </div>;
        })}
      </div>
    </div>}
  </div>;
}

/* ── 2. Quick Commerce, Marketplace Network & Reconciliation Editor ── */
export function MarketplaceCatalogEditor({
  value,
  onChange,
  disabled,
}:{
  value:MarketplaceCatalogConfig;
  onChange:(next:MarketplaceCatalogConfig)=>void;
  disabled?:boolean;
}) {
  const [sub,setSub]=useState<'qc'|'channels'|'recon'|'counters'>('qc');
  const [segFilter,setSegFilter]=useState<'all'|'indian'|'quick-commerce'|'global'>('all');

  const visibleChannels=useMemo(
    ()=>value.networkChannels
      .map((item,idx)=>({item,idx}))
      .filter(({item})=>segFilter==='all'||item.segment===segFilter),
    [value.networkChannels,segFilter],
  );

  return <div className="cc-cms-editor">
    <div className="cc-cms-subtabs" role="tablist">
      <button type="button" role="tab" aria-selected={sub==='qc'} className={'cc-pill-mono'+(sub==='qc'?' is-active':'')} onClick={()=>setSub('qc')}>Quick Commerce ({value.quickCommercePlatforms.length})</button>
      <button type="button" role="tab" aria-selected={sub==='channels'} className={'cc-pill-mono'+(sub==='channels'?' is-active':'')} onClick={()=>setSub('channels')}>Network Channels ({value.networkChannels.length})</button>
      <button type="button" role="tab" aria-selected={sub==='recon'} className={'cc-pill-mono'+(sub==='recon'?' is-active':'')} onClick={()=>setSub('recon')}>Reconciliation ({value.reconciliationPillars.length})</button>
      <button type="button" role="tab" aria-selected={sub==='counters'} className={'cc-pill-mono'+(sub==='counters'?' is-active':'')} onClick={()=>setSub('counters')}>Impact Counters ({value.impactCounters.length})</button>
    </div>

    {sub==='qc'&&<div className="cc-cms-stack">
      <div className="cc-cms-section-head">
        <h4>Quick Commerce Platform Cards (/quick-commerce)</h4>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||value.quickCommercePlatforms.length>=16}
          onClick={()=>onChange({
            ...value,
            quickCommercePlatforms:[...value.quickCommercePlatforms,{
              id:`qc-${Date.now()}`,
              name:'New Quick Commerce Platform',
              deliveryPromise:'10–15 min hyperlocal delivery',
              onboardingWindow:'7–14 days onboarding',
              darkStoreModel:'Mother-hub staging + rapid PO replenishment',
              complianceFocus:'EAN barcode, shelf-life & MRP compliance',
              highlights:['Catalog onboarding & brand approval','Weekly PO scheduling from ZYNTEK bays'],
              calculatorHref:'/calculators',
              calculatorLabel:'Profit Calculator',
              warehouseHref:'/warehouse-booking',
            }],
          })}
        ><Plus size={14}/> Add Platform</button>
      </div>
      {value.quickCommercePlatforms.map((plat,idx)=><details key={plat.id+idx} className="cc-cms-accordion" open={idx===0}>
        <summary>
          <strong>{plat.name}</strong>
          <span className="muted">{plat.deliveryPromise} · {plat.onboardingWindow}</span>
        </summary>
        <div className="cc-cms-accordion-body">
          <div className="cc-cms-two-col">
            <label><span>Platform Name</span><input disabled={disabled} value={plat.name} onChange={e=>onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.map((p,i)=>i===idx?{...p,name:e.target.value}:p)})}/></label>
            <label><span>Delivery Promise</span><input disabled={disabled} value={plat.deliveryPromise} onChange={e=>onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.map((p,i)=>i===idx?{...p,deliveryPromise:e.target.value}:p)})}/></label>
            <label><span>Onboarding Window</span><input disabled={disabled} value={plat.onboardingWindow} onChange={e=>onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.map((p,i)=>i===idx?{...p,onboardingWindow:e.target.value}:p)})}/></label>
            <label><span>Calculator Label</span><input disabled={disabled} value={plat.calculatorLabel} onChange={e=>onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.map((p,i)=>i===idx?{...p,calculatorLabel:e.target.value}:p)})}/></label>
            <label><span>Calculator URL</span><input disabled={disabled} value={plat.calculatorHref} onChange={e=>onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.map((p,i)=>i===idx?{...p,calculatorHref:e.target.value}:p)})}/></label>
            <label><span>Warehouse CTA URL</span><input disabled={disabled} value={plat.warehouseHref} onChange={e=>onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.map((p,i)=>i===idx?{...p,warehouseHref:e.target.value}:p)})}/></label>
          </div>
          <label><span>Replenishment Model</span><input disabled={disabled} value={plat.darkStoreModel} onChange={e=>onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.map((p,i)=>i===idx?{...p,darkStoreModel:e.target.value}:p)})}/></label>
          <label><span>Catalog &amp; Compliance Focus</span><input disabled={disabled} value={plat.complianceFocus} onChange={e=>onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.map((p,i)=>i===idx?{...p,complianceFocus:e.target.value}:p)})}/></label>
          <label>
            <span>Highlights (one bullet per line)</span>
            <textarea
              rows={3}
              disabled={disabled}
              value={plat.highlights.join('\n')}
              onChange={e=>{
                const lines=e.target.value.split('\n').map(s=>s.trim()).filter(Boolean);
                onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.map((p,i)=>i===idx?{...p,highlights:lines.length?lines:['Full onboarding support']}:p)});
              }}
            />
          </label>
          <div className="actions">
            <button type="button" className="button secondary small" disabled={disabled||value.quickCommercePlatforms.length<=1} onClick={()=>onChange({...value,quickCommercePlatforms:value.quickCommercePlatforms.filter((_,i)=>i!==idx)})}><Trash2 size={14}/> Remove Platform</button>
          </div>
        </div>
      </details>)}

      <div className="cc-cms-section-head" style={{marginTop:14}}>
        <h4>3-Step Quick Commerce Workflow Pillars</h4>
      </div>
      {value.quickCommerceWorkflowPillars.map((pillar,idx)=><div key={pillar.step+idx} className="cc-cms-row-card">
        <div className="cc-cms-two-col">
          <label><span>Step Code</span><input disabled={disabled} value={pillar.step} onChange={e=>onChange({...value,quickCommerceWorkflowPillars:value.quickCommerceWorkflowPillars.map((p,i)=>i===idx?{...p,step:e.target.value}:p)})}/></label>
          <label><span>Title</span><input disabled={disabled} value={pillar.title} onChange={e=>onChange({...value,quickCommerceWorkflowPillars:value.quickCommerceWorkflowPillars.map((p,i)=>i===idx?{...p,title:e.target.value}:p)})}/></label>
        </div>
        <label><span>Detail</span><textarea rows={2} disabled={disabled} value={pillar.detail} onChange={e=>onChange({...value,quickCommerceWorkflowPillars:value.quickCommerceWorkflowPillars.map((p,i)=>i===idx?{...p,detail:e.target.value}:p)})}/></label>
      </div>)}
    </div>}

    {sub==='channels'&&<div className="cc-cms-stack">
      <div className="cc-cms-section-head">
        <div className="actions">
          {(['all','indian','quick-commerce','global'] as const).map(seg=><button key={seg} type="button" className={'cc-pill-mono'+(segFilter===seg?' is-active':'')} onClick={()=>setSegFilter(seg)}>{seg}</button>)}
        </div>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||value.networkChannels.length>=40}
          onClick={()=>onChange({
            ...value,
            networkChannels:[...value.networkChannels,{
              id:`ch-${Date.now()}`,
              name:'New Marketplace',
              segment:segFilter==='all'?'indian':segFilter,
              region:'Pan-India',
              specialty:'Multi-Category',
              serviceFocus:'Account ops, cataloging & fulfillment support',
              actionHref:'/marketplace-management',
              actionLabel:'Explore Ops',
            }],
          })}
        ><Plus size={14}/> Add Channel</button>
      </div>
      {visibleChannels.map(({item,idx})=><div key={item.id+idx} className="cc-cms-row-card">
        <div className="cc-cms-three-col">
          <label><span>Name</span><input disabled={disabled} value={item.name} onChange={e=>onChange({...value,networkChannels:value.networkChannels.map((c,i)=>i===idx?{...c,name:e.target.value}:c)})}/></label>
          <label><span>Segment</span><select disabled={disabled} value={item.segment} onChange={e=>onChange({...value,networkChannels:value.networkChannels.map((c,i)=>i===idx?{...c,segment:e.target.value as 'indian'|'quick-commerce'|'global'}:c)})}>
            <option value="indian">Indian Marketplaces</option>
            <option value="quick-commerce">Quick Commerce</option>
            <option value="global">Global &amp; UAE</option>
          </select></label>
          <label><span>Region</span><input disabled={disabled} value={item.region} onChange={e=>onChange({...value,networkChannels:value.networkChannels.map((c,i)=>i===idx?{...c,region:e.target.value}:c)})}/></label>
          <label><span>Specialty</span><input disabled={disabled} value={item.specialty} onChange={e=>onChange({...value,networkChannels:value.networkChannels.map((c,i)=>i===idx?{...c,specialty:e.target.value}:c)})}/></label>
          <label><span>Action Label</span><input disabled={disabled} value={item.actionLabel} onChange={e=>onChange({...value,networkChannels:value.networkChannels.map((c,i)=>i===idx?{...c,actionLabel:e.target.value}:c)})}/></label>
          <label><span>Action URL</span><input disabled={disabled} value={item.actionHref} onChange={e=>onChange({...value,networkChannels:value.networkChannels.map((c,i)=>i===idx?{...c,actionHref:e.target.value}:c)})}/></label>
        </div>
        <div className="cc-cms-two-col">
          <label><span>Service Focus</span><input disabled={disabled} value={item.serviceFocus} onChange={e=>onChange({...value,networkChannels:value.networkChannels.map((c,i)=>i===idx?{...c,serviceFocus:e.target.value}:c)})}/></label>
          <div className="cc-cms-row-actions">
            <label style={{flex:1}}><span>Calculator URL (optional)</span><input disabled={disabled} value={item.calculatorHref??''} placeholder="/calculators/..." onChange={e=>onChange({...value,networkChannels:value.networkChannels.map((c,i)=>i===idx?{...c,calculatorHref:e.target.value.trim()||undefined}:c)})}/></label>
            <button type="button" className="button secondary small" disabled={disabled||value.networkChannels.length<=1} aria-label="Remove channel" onClick={()=>onChange({...value,networkChannels:value.networkChannels.filter((_,i)=>i!==idx)})}><Trash2 size={14}/></button>
          </div>
        </div>
      </div>)}
    </div>}

    {sub==='recon'&&<div className="cc-cms-stack">
      <div className="cc-cms-section-head">
        <h4>Account Reconciliation Pillars (/reconciliation)</h4>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||value.reconciliationPillars.length>=12}
          onClick={()=>onChange({
            ...value,
            reconciliationPillars:[...value.reconciliationPillars,{
              id:`recon-${Date.now()}`,
              code:String(value.reconciliationPillars.length+1).padStart(2,'0'),
              title:'New Reconciliation Pillar',
              typicalLeakage:'1% – 2% of GMV',
              summary:'Describe how ZYNTEK audits and recovers discrepancies.',
              checks:['Automated weekly ledger audit'],
              fulfillmentLink:'Cross-checked against ZYNTEK warehouse logs.',
            }],
          })}
        ><Plus size={14}/> Add Pillar</button>
      </div>
      {value.reconciliationPillars.map((pillar,idx)=><details key={pillar.id+idx} className="cc-cms-accordion" open={idx===0}>
        <summary><strong>{pillar.code} · {pillar.title}</strong><span className="muted tabular-nums">{pillar.typicalLeakage}</span></summary>
        <div className="cc-cms-accordion-body">
          <div className="cc-cms-three-col">
            <label><span>Code</span><input disabled={disabled} value={pillar.code} onChange={e=>onChange({...value,reconciliationPillars:value.reconciliationPillars.map((p,i)=>i===idx?{...p,code:e.target.value}:p)})}/></label>
            <label><span>Title</span><input disabled={disabled} value={pillar.title} onChange={e=>onChange({...value,reconciliationPillars:value.reconciliationPillars.map((p,i)=>i===idx?{...p,title:e.target.value}:p)})}/></label>
            <label><span>Typical Leakage Badge</span><input disabled={disabled} value={pillar.typicalLeakage} onChange={e=>onChange({...value,reconciliationPillars:value.reconciliationPillars.map((p,i)=>i===idx?{...p,typicalLeakage:e.target.value}:p)})}/></label>
          </div>
          <label><span>Summary</span><textarea rows={2} disabled={disabled} value={pillar.summary} onChange={e=>onChange({...value,reconciliationPillars:value.reconciliationPillars.map((p,i)=>i===idx?{...p,summary:e.target.value}:p)})}/></label>
          <label><span>Checks (one per line)</span><textarea rows={3} disabled={disabled} value={pillar.checks.join('\n')} onChange={e=>{
            const checks=e.target.value.split('\n').map(s=>s.trim()).filter(Boolean);
            onChange({...value,reconciliationPillars:value.reconciliationPillars.map((p,i)=>i===idx?{...p,checks:checks.length?checks:['Audit check']}:p)});
          }}/></label>
          <label><span>3PL Evidence Link Note</span><input disabled={disabled} value={pillar.fulfillmentLink} onChange={e=>onChange({...value,reconciliationPillars:value.reconciliationPillars.map((p,i)=>i===idx?{...p,fulfillmentLink:e.target.value}:p)})}/></label>
          <div className="actions"><button type="button" className="button secondary small" disabled={disabled||value.reconciliationPillars.length<=1} onClick={()=>onChange({...value,reconciliationPillars:value.reconciliationPillars.filter((_,i)=>i!==idx)})}><Trash2 size={14}/> Remove Pillar</button></div>
        </div>
      </details>)}

      <div className="cc-cms-section-head" style={{marginTop:14}}><h4>Supported Reconciliation Channels</h4></div>
      {value.reconciliationPlatforms.map((rp,idx)=><div key={rp.id+idx} className="cc-cms-row-card">
        <div className="cc-cms-three-col">
          <label><span>Platform</span><input disabled={disabled} value={rp.name} onChange={e=>onChange({...value,reconciliationPlatforms:value.reconciliationPlatforms.map((p,i)=>i===idx?{...p,name:e.target.value}:p)})}/></label>
          <label><span>Settlement Cycle</span><input disabled={disabled} value={rp.settlementCycle} onChange={e=>onChange({...value,reconciliationPlatforms:value.reconciliationPlatforms.map((p,i)=>i===idx?{...p,settlementCycle:e.target.value}:p)})}/></label>
          <label><span>Calculator URL (optional)</span><input disabled={disabled} value={rp.calculatorHref??''} onChange={e=>onChange({...value,reconciliationPlatforms:value.reconciliationPlatforms.map((p,i)=>i===idx?{...p,calculatorHref:e.target.value.trim()||undefined}:p)})}/></label>
        </div>
        <label><span>Common Discrepancies</span><input disabled={disabled} value={rp.commonDiscrepancies} onChange={e=>onChange({...value,reconciliationPlatforms:value.reconciliationPlatforms.map((p,i)=>i===idx?{...p,commonDiscrepancies:e.target.value}:p)})}/></label>
      </div>)}
    </div>}

    {sub==='counters'&&<div className="cc-cms-stack">
      <div className="cc-cms-section-head"><h4>Network Impact Counters (Homepage Strip)</h4></div>
      {value.impactCounters.map((cnt,idx)=><div key={idx} className="cc-cms-row-card">
        <div className="cc-cms-three-col">
          <label><span>Numeric Value</span><input type="number" step="0.1" disabled={disabled} value={cnt.value} onChange={e=>onChange({...value,impactCounters:value.impactCounters.map((c,i)=>i===idx?{...c,value:Number(e.target.value)||0}:c)})}/></label>
          <label><span>Suffix (e.g. +, %, h)</span><input disabled={disabled} value={cnt.suffix} onChange={e=>onChange({...value,impactCounters:value.impactCounters.map((c,i)=>i===idx?{...c,suffix:e.target.value}:c)})}/></label>
          <label><span>Label</span><input disabled={disabled} value={cnt.label} onChange={e=>onChange({...value,impactCounters:value.impactCounters.map((c,i)=>i===idx?{...c,label:e.target.value}:c)})}/></label>
        </div>
      </div>)}
    </div>}
  </div>;
}

/* ── 3. Homepage Operations Slideshow & Fulfillment Walkthrough Editor ── */
export function HomeMediaWalkthroughEditor({
  value,
  media,
  onChange,
  disabled,
}:{
  value:HomeMediaWalkthroughConfig;
  media:CmsMediaOption[];
  onChange:(next:HomeMediaWalkthroughConfig)=>void;
  disabled?:boolean;
}) {
  const [sub,setSub]=useState<'hero'|'slides'|'walkthrough'>('hero');
  const heroSlides=value.heroSlides??[];
  const dupCounts=useMemo(()=>{
    const map=new Map<string,number>();
    for(const s of heroSlides){const k=s.src.trim().toLowerCase();map.set(k,(map.get(k)??0)+1);}
    for(const s of value.operationsSlides){const k=s.src.trim().toLowerCase();map.set(k,(map.get(k)??0)+1);}
    for(const w of value.walkthroughSteps){const k=w.image.trim().toLowerCase();map.set(k,(map.get(k)??0)+1);}
    return map;
  },[heroSlides,value.operationsSlides,value.walkthroughSteps]);

  return <div className="cc-cms-editor">
    <div className="cc-cms-subtabs" role="tablist">
      <button type="button" role="tab" aria-selected={sub==='hero'} className={'cc-pill-mono'+(sub==='hero'?' is-active':'')} onClick={()=>setSub('hero')}>Hero Banner ({heroSlides.length})</button>
      <button type="button" role="tab" aria-selected={sub==='slides'} className={'cc-pill-mono'+(sub==='slides'?' is-active':'')} onClick={()=>setSub('slides')}>Operations Slideshow ({value.operationsSlides.length})</button>
      <button type="button" role="tab" aria-selected={sub==='walkthrough'} className={'cc-pill-mono'+(sub==='walkthrough'?' is-active':'')} onClick={()=>setSub('walkthrough')}>Fulfillment Walkthrough ({value.walkthroughSteps.length} stages)</button>
    </div>

    {sub==='hero'&&<div className="cc-cms-stack">
      <div className="cc-cms-section-head">
        <h4>Homepage Top Split Hero Slides</h4>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||heroSlides.length>=8}
          onClick={()=>onChange({
            ...value,
            heroSlides:[...heroSlides,{
              id:`hero-slide-${Date.now()}`,
              src:media[0]?.src??'/photography/home-showcase/seller-dashboard.webp',
              alt:'ZYNTEK ecommerce & warehouse operations hero visual',
              eyebrow:'ZYNTEK Operations',
              title:'Scale across marketplaces & warehousing.',
              subtitle:'Manage listings, dark-store staging, reconciliation audits, and pallet bays in one hub.',
              highlights:['Dedicated marketplace account pod','10-minute bay hold lock','GST-compliant invoicing'],
              ctaLabel:'Book a Warehouse Slot',
              ctaHref:'/warehouse-booking',
              secondaryCtaLabel:'Talk to an Expert',
              secondaryCtaHref:'/contact',
            }],
          })}
        ><Plus size={14}/> Add Hero Slide</button>
      </div>
      {heroSlides.map((slide,idx)=><details key={slide.id+idx} className="cc-cms-accordion" open={idx===0}>
        <summary><strong>{String(idx+1).padStart(2,'0')} · {slide.eyebrow||slide.title||slide.id}</strong><span className="muted">{slide.ctaLabel||'Hero slide'}</span></summary>
        <div className="cc-cms-accordion-body">
          <CmsMediaPicker
            label="Hero Stage Photo"
            src={slide.src}
            alt={slide.alt}
            mediaKey={slide.mediaKey}
            media={media}
            duplicateCounts={dupCounts}
            disabled={disabled}
            onChange={patch=>onChange({...value,heroSlides:heroSlides.map((s,i)=>i===idx?{...s,src:patch.src,alt:patch.alt,mediaKey:patch.mediaKey}:s)})}
          />
          <div className="cc-cms-two-col">
            <label><span>Eyebrow</span><input disabled={disabled} value={slide.eyebrow??''} onChange={e=>onChange({...value,heroSlides:heroSlides.map((s,i)=>i===idx?{...s,eyebrow:e.target.value}:s)})}/></label>
            <label><span>Headline</span><input disabled={disabled} value={slide.title??''} onChange={e=>onChange({...value,heroSlides:heroSlides.map((s,i)=>i===idx?{...s,title:e.target.value}:s)})}/></label>
            <label><span>Primary CTA Label</span><input disabled={disabled} value={slide.ctaLabel??''} onChange={e=>onChange({...value,heroSlides:heroSlides.map((s,i)=>i===idx?{...s,ctaLabel:e.target.value||undefined}:s)})}/></label>
            <label><span>Primary CTA URL</span><input disabled={disabled} value={slide.ctaHref??''} onChange={e=>onChange({...value,heroSlides:heroSlides.map((s,i)=>i===idx?{...s,ctaHref:e.target.value||undefined}:s)})}/></label>
            <label><span>Secondary CTA Label</span><input disabled={disabled} value={slide.secondaryCtaLabel??''} onChange={e=>onChange({...value,heroSlides:heroSlides.map((s,i)=>i===idx?{...s,secondaryCtaLabel:e.target.value||undefined}:s)})}/></label>
            <label><span>Secondary CTA URL</span><input disabled={disabled} value={slide.secondaryCtaHref??''} onChange={e=>onChange({...value,heroSlides:heroSlides.map((s,i)=>i===idx?{...s,secondaryCtaHref:e.target.value||undefined}:s)})}/></label>
          </div>
          <label><span>Subtitle</span><input disabled={disabled} value={slide.subtitle??''} onChange={e=>onChange({...value,heroSlides:heroSlides.map((s,i)=>i===idx?{...s,subtitle:e.target.value}:s)})}/></label>
          <div className="cc-cms-three-col">
            {[0,1,2].map(hiIdx=><label key={hiIdx}>
              <span>Highlight {hiIdx+1}</span>
              <input
                disabled={disabled}
                value={slide.highlights?.[hiIdx]??''}
                onChange={e=>{
                  const padded=[0,1,2].map(i=>i===hiIdx?e.target.value:(slide.highlights?.[i]??''));
                  const compact=padded.filter(v=>v.length>0);
                  onChange({...value,heroSlides:heroSlides.map((s,i)=>i===idx?{...s,highlights:compact}:s)});
                }}
              />
            </label>)}
          </div>
          <div className="actions"><button type="button" className="button secondary small" disabled={disabled||heroSlides.length<=1} onClick={()=>onChange({...value,heroSlides:heroSlides.filter((_,i)=>i!==idx)})}><Trash2 size={14}/> Remove Slide</button></div>
        </div>
      </details>)}
    </div>}

    {sub==='slides'&&<div className="cc-cms-stack">
      <div className="cc-cms-section-head">
        <h4>“Inside ZYNTEK” Operations Slideshow</h4>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||value.operationsSlides.length>=16}
          onClick={()=>onChange({
            ...value,
            operationsSlides:[...value.operationsSlides,{
              id:`slide-${Date.now()}`,
              src:media[0]?.src??'/photography/warehouse-floor.webp',
              alt:'ZYNTEK warehouse operation stage',
              eyebrow:'Operations',
              title:'New Operations Frame',
              subtitle:'Describe this stage of ZYNTEK fulfillment.',
              ctaLabel:'Explore warehouses',
              ctaHref:'/warehouses',
            }],
          })}
        ><Plus size={14}/> Add Slide</button>
      </div>
      {value.operationsSlides.map((slide,idx)=><details key={slide.id+idx} className="cc-cms-accordion" open={idx===0}>
        <summary><strong>{String(idx+1).padStart(2,'0')} · {slide.title||slide.id}</strong><span className="muted">{slide.eyebrow}</span></summary>
        <div className="cc-cms-accordion-body">
          <CmsMediaPicker
            label="Slide Photo"
            src={slide.src}
            alt={slide.alt}
            mediaKey={slide.mediaKey}
            media={media}
            duplicateCounts={dupCounts}
            disabled={disabled}
            onChange={patch=>onChange({...value,operationsSlides:value.operationsSlides.map((s,i)=>i===idx?{...s,src:patch.src,alt:patch.alt,mediaKey:patch.mediaKey}:s)})}
          />
          <div className="cc-cms-two-col">
            <label><span>Eyebrow</span><input disabled={disabled} value={slide.eyebrow??''} onChange={e=>onChange({...value,operationsSlides:value.operationsSlides.map((s,i)=>i===idx?{...s,eyebrow:e.target.value}:s)})}/></label>
            <label><span>Headline</span><input disabled={disabled} value={slide.title??''} onChange={e=>onChange({...value,operationsSlides:value.operationsSlides.map((s,i)=>i===idx?{...s,title:e.target.value}:s)})}/></label>
            <label><span>CTA Button Label</span><input disabled={disabled} value={slide.ctaLabel??''} onChange={e=>onChange({...value,operationsSlides:value.operationsSlides.map((s,i)=>i===idx?{...s,ctaLabel:e.target.value||undefined}:s)})}/></label>
            <label><span>CTA URL</span><input disabled={disabled} value={slide.ctaHref??''} onChange={e=>onChange({...value,operationsSlides:value.operationsSlides.map((s,i)=>i===idx?{...s,ctaHref:e.target.value||undefined}:s)})}/></label>
          </div>
          <label><span>Subtitle</span><input disabled={disabled} value={slide.subtitle??''} onChange={e=>onChange({...value,operationsSlides:value.operationsSlides.map((s,i)=>i===idx?{...s,subtitle:e.target.value}:s)})}/></label>
          <div className="actions"><button type="button" className="button secondary small" disabled={disabled||value.operationsSlides.length<=1} onClick={()=>onChange({...value,operationsSlides:value.operationsSlides.filter((_,i)=>i!==idx)})}><Trash2 size={14}/> Remove Slide</button></div>
        </div>
      </details>)}
    </div>}

    {sub==='walkthrough'&&<div className="cc-cms-stack">
      <h4>Sticky Fulfillment Walkthrough Stages</h4>
      {value.walkthroughSteps.map((step,idx)=><details key={step.id+idx} className="cc-cms-accordion" open={idx===0}>
        <summary><strong>Step {step.num} · {step.title}</strong><span className="muted">{step.headline}</span></summary>
        <div className="cc-cms-accordion-body">
          <CmsMediaPicker
            label="Stage Visual"
            src={step.image}
            alt={step.alt}
            mediaKey={step.mediaKey}
            media={media}
            duplicateCounts={dupCounts}
            disabled={disabled}
            onChange={patch=>onChange({...value,walkthroughSteps:value.walkthroughSteps.map((s,i)=>i===idx?{...s,image:patch.src,alt:patch.alt,mediaKey:patch.mediaKey}:s)})}
          />
          <div className="cc-cms-three-col">
            <label><span>Step #</span><input disabled={disabled} value={step.num} onChange={e=>onChange({...value,walkthroughSteps:value.walkthroughSteps.map((s,i)=>i===idx?{...s,num:e.target.value}:s)})}/></label>
            <label><span>Stage Title</span><input disabled={disabled} value={step.title} onChange={e=>onChange({...value,walkthroughSteps:value.walkthroughSteps.map((s,i)=>i===idx?{...s,title:e.target.value}:s)})}/></label>
            <label><span>Icon</span><select disabled={disabled} value={step.icon} onChange={e=>onChange({...value,walkthroughSteps:value.walkthroughSteps.map((s,i)=>i===idx?{...s,icon:e.target.value as typeof step.icon}:s)})}>
              <option value="intake">QR Intake</option>
              <option value="qc">Quality Check</option>
              <option value="bay">Smart Bay</option>
              <option value="sync">Marketplace Sync</option>
              <option value="dispatch">Dispatch Truck</option>
            </select></label>
          </div>
          <label><span>Headline</span><input disabled={disabled} value={step.headline} onChange={e=>onChange({...value,walkthroughSteps:value.walkthroughSteps.map((s,i)=>i===idx?{...s,headline:e.target.value}:s)})}/></label>
          <label><span>Description</span><textarea rows={2} disabled={disabled} value={step.description} onChange={e=>onChange({...value,walkthroughSteps:value.walkthroughSteps.map((s,i)=>i===idx?{...s,description:e.target.value}:s)})}/></label>
          <div className="cc-cms-two-col">
            {step.metrics.map((m,mIdx)=><div key={mIdx} className="cc-cms-link-pair">
              <input disabled={disabled} value={m.label} placeholder="Metric label" onChange={e=>onChange({...value,walkthroughSteps:value.walkthroughSteps.map((s,i)=>i===idx?{...s,metrics:s.metrics.map((mt,j)=>j===mIdx?{...mt,label:e.target.value}:mt)}:s)})}/>
              <input disabled={disabled} value={m.value} placeholder="Metric value" onChange={e=>onChange({...value,walkthroughSteps:value.walkthroughSteps.map((s,i)=>i===idx?{...s,metrics:s.metrics.map((mt,j)=>j===mIdx?{...mt,value:e.target.value}:mt)}:s)})}/>
            </div>)}
          </div>
        </div>
      </details>)}
    </div>}
  </div>;
}

/* ── 4. Operations Tech Stack & Leadership Bar Editor ── */
export function TechStackLeadershipEditor({
  value,
  onChange,
  disabled,
}:{
  value:TechStackLeadershipConfig;
  onChange:(next:TechStackLeadershipConfig)=>void;
  disabled?:boolean;
}) {
  return <div className="cc-cms-editor">
    <h4>Operations &amp; Tech Stack Showcase Tabs (4 Modules)</h4>
    {value.techStackTabs.map((tab,idx)=><details key={tab.id} className="cc-cms-accordion" open={idx===0}>
      <summary><strong>{tab.label}</strong><span className="muted">{tab.headline}</span></summary>
      <div className="cc-cms-accordion-body">
        <div className="cc-cms-three-col">
          <label><span>Tab Label</span><input disabled={disabled} value={tab.label} onChange={e=>onChange({...value,techStackTabs:value.techStackTabs.map((t,i)=>i===idx?{...t,label:e.target.value}:t)})}/></label>
          <label><span>CTA Label</span><input disabled={disabled} value={tab.ctaLabel} onChange={e=>onChange({...value,techStackTabs:value.techStackTabs.map((t,i)=>i===idx?{...t,ctaLabel:e.target.value}:t)})}/></label>
          <label><span>CTA URL</span><input disabled={disabled} value={tab.ctaHref} onChange={e=>onChange({...value,techStackTabs:value.techStackTabs.map((t,i)=>i===idx?{...t,ctaHref:e.target.value}:t)})}/></label>
        </div>
        <label><span>Headline</span><input disabled={disabled} value={tab.headline} onChange={e=>onChange({...value,techStackTabs:value.techStackTabs.map((t,i)=>i===idx?{...t,headline:e.target.value}:t)})}/></label>
        <label><span>Summary</span><textarea rows={2} disabled={disabled} value={tab.summary} onChange={e=>onChange({...value,techStackTabs:value.techStackTabs.map((t,i)=>i===idx?{...t,summary:e.target.value}:t)})}/></label>
        <div className="cc-cms-sublist">
          {tab.capabilities.map((cap,cIdx)=><div key={cIdx} className="cc-cms-row-card">
            <div className="cc-cms-two-col">
              <label><span>Capability Name</span><input disabled={disabled} value={cap.name} onChange={e=>onChange({...value,techStackTabs:value.techStackTabs.map((t,i)=>i===idx?{...t,capabilities:t.capabilities.map((c,j)=>j===cIdx?{...c,name:e.target.value}:c)}:t)})}/></label>
              <label><span>Badge</span><input disabled={disabled} value={cap.badge} onChange={e=>onChange({...value,techStackTabs:value.techStackTabs.map((t,i)=>i===idx?{...t,capabilities:t.capabilities.map((c,j)=>j===cIdx?{...c,badge:e.target.value}:c)}:t)})}/></label>
            </div>
            <label><span>Detail</span><input disabled={disabled} value={cap.detail} onChange={e=>onChange({...value,techStackTabs:value.techStackTabs.map((t,i)=>i===idx?{...t,capabilities:t.capabilities.map((c,j)=>j===cIdx?{...c,detail:e.target.value}:c)}:t)})}/></label>
          </div>)}
        </div>
      </div>
    </details>)}

    <div className="cc-cms-row-card" style={{marginTop:14}}>
      <h4 style={{marginTop:0}}>Leadership &amp; Operations Credibility Bar</h4>
      <div className="cc-cms-two-col">
        <label><span>Kicker</span><input disabled={disabled} value={value.leadership.kicker} onChange={e=>onChange({...value,leadership:{...value.leadership,kicker:e.target.value}})}/></label>
        <label><span>Heading</span><input disabled={disabled} value={value.leadership.heading} onChange={e=>onChange({...value,leadership:{...value.leadership,heading:e.target.value}})}/></label>
      </div>
      <label><span>Body Copy</span><textarea rows={3} disabled={disabled} value={value.leadership.body} onChange={e=>onChange({...value,leadership:{...value.leadership,body:e.target.value}})}/></label>
      <div className="cc-cms-two-col">
        {value.leadership.highlights.map((hl,hIdx)=><div key={hIdx} className="cc-cms-link-pair">
          <input disabled={disabled} value={hl.title} placeholder="Highlight title" onChange={e=>onChange({...value,leadership:{...value.leadership,highlights:value.leadership.highlights.map((h,i)=>i===hIdx?{...h,title:e.target.value}:h)}})}/>
          <input disabled={disabled} value={hl.detail} placeholder="Highlight detail" onChange={e=>onChange({...value,leadership:{...value.leadership,highlights:value.leadership.highlights.map((h,i)=>i===hIdx?{...h,detail:e.target.value}:h)}})}/>
        </div>)}
      </div>
      <div className="cc-cms-two-col">
        <label><span>CTA Label</span><input disabled={disabled} value={value.leadership.ctaLabel} onChange={e=>onChange({...value,leadership:{...value.leadership,ctaLabel:e.target.value}})}/></label>
        <label><span>CTA URL</span><input disabled={disabled} value={value.leadership.ctaHref} onChange={e=>onChange({...value,leadership:{...value.leadership,ctaHref:e.target.value}})}/></label>
      </div>
    </div>
  </div>;
}

/* ── 5. Hub Network, Case Studies & Workflow Comparison Editor ── */
export function NetworkCasesWorkflowEditor({
  value,
  media,
  onChange,
  disabled,
}:{
  value:NetworkCasesWorkflowConfig;
  media:CmsMediaOption[];
  onChange:(next:NetworkCasesWorkflowConfig)=>void;
  disabled?:boolean;
}) {
  const [sub,setSub]=useState<'workflow'|'cases'|'hubs'>('workflow');
  const dupCounts=useMemo(()=>{
    const map=new Map<string,number>();
    for(const c of value.caseStudies){const k=c.imageSrc.trim().toLowerCase();map.set(k,(map.get(k)??0)+1);}
    return map;
  },[value.caseStudies]);

  return <div className="cc-cms-editor">
    <div className="cc-cms-subtabs" role="tablist">
      <button type="button" role="tab" aria-selected={sub==='workflow'} className={'cc-pill-mono'+(sub==='workflow'?' is-active':'')} onClick={()=>setSub('workflow')}>Self vs. ZYNTEK ({value.workflowComparisonRows.length})</button>
      <button type="button" role="tab" aria-selected={sub==='cases'} className={'cc-pill-mono'+(sub==='cases'?' is-active':'')} onClick={()=>setSub('cases')}>Brand Case Studies ({value.caseStudies.length})</button>
      <button type="button" role="tab" aria-selected={sub==='hubs'} className={'cc-pill-mono'+(sub==='hubs'?' is-active':'')} onClick={()=>setSub('hubs')}>Pin-Code Hubs ({value.hubs.length})</button>
    </div>

    {sub==='workflow'&&<div className="cc-cms-stack">
      <div className="cc-cms-section-head">
        <h4>Self-Managed vs. ZYNTEK Comparison Rows (/how-it-works)</h4>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||value.workflowComparisonRows.length>=12}
          onClick={()=>onChange({
            ...value,
            workflowComparisonRows:[...value.workflowComparisonRows,{
              dimension:'New Dimension',
              selfLabel:'Manual self-managed process',
              selfMetric:'Higher overhead',
              selfDetail:'Explain the risk or delay without 3PL.',
              zyntekLabel:'Structured ZYNTEK workflow',
              zyntekMetric:'SLA-backed',
              zyntekDetail:'Explain how ZYNTEK improves speed and accuracy.',
            }],
          })}
        ><Plus size={14}/> Add Row</button>
      </div>
      {value.workflowComparisonRows.map((row,idx)=><details key={row.dimension+idx} className="cc-cms-accordion" open={idx===0}>
        <summary><strong>{row.dimension}</strong><span className="muted tabular-nums">{row.zyntekMetric} vs. {row.selfMetric}</span></summary>
        <div className="cc-cms-accordion-body">
          <label><span>Dimension Name</span><input disabled={disabled} value={row.dimension} onChange={e=>onChange({...value,workflowComparisonRows:value.workflowComparisonRows.map((r,i)=>i===idx?{...r,dimension:e.target.value}:r)})}/></label>
          <div className="cc-cms-two-col">
            <label><span>ZYNTEK Headline</span><input disabled={disabled} value={row.zyntekLabel} onChange={e=>onChange({...value,workflowComparisonRows:value.workflowComparisonRows.map((r,i)=>i===idx?{...r,zyntekLabel:e.target.value}:r)})}/></label>
            <label><span>ZYNTEK Metric Badge</span><input disabled={disabled} value={row.zyntekMetric} onChange={e=>onChange({...value,workflowComparisonRows:value.workflowComparisonRows.map((r,i)=>i===idx?{...r,zyntekMetric:e.target.value}:r)})}/></label>
          </div>
          <label><span>ZYNTEK Detail</span><textarea rows={2} disabled={disabled} value={row.zyntekDetail} onChange={e=>onChange({...value,workflowComparisonRows:value.workflowComparisonRows.map((r,i)=>i===idx?{...r,zyntekDetail:e.target.value}:r)})}/></label>
          <div className="cc-cms-two-col">
            <label><span>Self-Managed Headline</span><input disabled={disabled} value={row.selfLabel} onChange={e=>onChange({...value,workflowComparisonRows:value.workflowComparisonRows.map((r,i)=>i===idx?{...r,selfLabel:e.target.value}:r)})}/></label>
            <label><span>Self-Managed Metric Badge</span><input disabled={disabled} value={row.selfMetric} onChange={e=>onChange({...value,workflowComparisonRows:value.workflowComparisonRows.map((r,i)=>i===idx?{...r,selfMetric:e.target.value}:r)})}/></label>
          </div>
          <label><span>Self-Managed Detail</span><textarea rows={2} disabled={disabled} value={row.selfDetail} onChange={e=>onChange({...value,workflowComparisonRows:value.workflowComparisonRows.map((r,i)=>i===idx?{...r,selfDetail:e.target.value}:r)})}/></label>
          <div className="actions"><button type="button" className="button secondary small" disabled={disabled||value.workflowComparisonRows.length<=1} onClick={()=>onChange({...value,workflowComparisonRows:value.workflowComparisonRows.filter((_,i)=>i!==idx)})}><Trash2 size={14}/> Remove Row</button></div>
        </div>
      </details>)}
    </div>}

    {sub==='cases'&&<div className="cc-cms-stack">
      <div className="cc-cms-section-head">
        <h4>Brand Impact Case Studies (/ &amp; /about)</h4>
        <button
          type="button"
          className="button secondary small"
          disabled={disabled||value.caseStudies.length>=16}
          onClick={()=>onChange({
            ...value,
            caseStudies:[...value.caseStudies,{
              id:`case-${Date.now()}`,
              platform:'Amazon',
              brandSector:'D2C & Marketplace Brand',
              title:'New Operational Outcome Case Study',
              summary:'Summary of measurable fulfillment or marketplace growth.',
              imageSrc:media[0]?.src??'/images/case-studies/case-amazon-electronics.webp',
              imageAlt:'Case study visual',
              stats:[{value:'99.8%',label:'On-time dispatch'},{value:'-30%',label:'Shipping cost'}],
              href:'/marketplace-management',
            }],
          })}
        ><Plus size={14}/> Add Case Study</button>
      </div>
      {value.caseStudies.map((cs,idx)=><details key={cs.id+idx} className="cc-cms-accordion" open={idx===0}>
        <summary><strong>{cs.title}</strong><span className="muted">{cs.platform} · {cs.brandSector}</span></summary>
        <div className="cc-cms-accordion-body">
          <CmsMediaPicker
            label="Case Study Image"
            src={cs.imageSrc}
            alt={cs.imageAlt}
            mediaKey={cs.mediaKey}
            media={media}
            duplicateCounts={dupCounts}
            disabled={disabled}
            onChange={patch=>onChange({...value,caseStudies:value.caseStudies.map((c,i)=>i===idx?{...c,imageSrc:patch.src,imageAlt:patch.alt,mediaKey:patch.mediaKey}:c)})}
          />
          <div className="cc-cms-three-col">
            <label><span>Platform</span><select disabled={disabled} value={cs.platform} onChange={e=>onChange({...value,caseStudies:value.caseStudies.map((c,i)=>i===idx?{...c,platform:e.target.value as typeof cs.platform}:c)})}>
              {(['Amazon','Flipkart','Meesho','Myntra & D2C','Warehousing'] as const).map(p=><option key={p} value={p}>{p}</option>)}
            </select></label>
            <label><span>Brand Sector</span><input disabled={disabled} value={cs.brandSector} onChange={e=>onChange({...value,caseStudies:value.caseStudies.map((c,i)=>i===idx?{...c,brandSector:e.target.value}:c)})}/></label>
            <label><span>Explore Link</span><input disabled={disabled} value={cs.href} onChange={e=>onChange({...value,caseStudies:value.caseStudies.map((c,i)=>i===idx?{...c,href:e.target.value}:c)})}/></label>
          </div>
          <label><span>Headline</span><input disabled={disabled} value={cs.title} onChange={e=>onChange({...value,caseStudies:value.caseStudies.map((c,i)=>i===idx?{...c,title:e.target.value}:c)})}/></label>
          <label><span>Summary</span><textarea rows={2} disabled={disabled} value={cs.summary} onChange={e=>onChange({...value,caseStudies:value.caseStudies.map((c,i)=>i===idx?{...c,summary:e.target.value}:c)})}/></label>
          <div className="cc-cms-three-col">
            {cs.stats.map((st,sIdx)=><div key={sIdx} className="cc-cms-link-pair">
              <input disabled={disabled} value={st.value} placeholder="99.8%" onChange={e=>onChange({...value,caseStudies:value.caseStudies.map((c,i)=>i===idx?{...c,stats:c.stats.map((s,j)=>j===sIdx?{...s,value:e.target.value}:s)}:c)})}/>
              <input disabled={disabled} value={st.label} placeholder="Metric" onChange={e=>onChange({...value,caseStudies:value.caseStudies.map((c,i)=>i===idx?{...c,stats:c.stats.map((s,j)=>j===sIdx?{...s,label:e.target.value}:s)}:c)})}/>
            </div>)}
          </div>
          <div className="actions"><button type="button" className="button secondary small" disabled={disabled||value.caseStudies.length<=1} onClick={()=>onChange({...value,caseStudies:value.caseStudies.filter((_,i)=>i!==idx)})}><Trash2 size={14}/> Remove Case Study</button></div>
        </div>
      </details>)}
    </div>}

    {sub==='hubs'&&<div className="cc-cms-stack">
      <h4>Pan-India Hub Network &amp; 2-Digit PIN Prefix Table</h4>
      {value.hubs.map((hub,idx)=><details key={hub.id+idx} className="cc-cms-accordion" open={idx===0}>
        <summary><strong>{hub.name}</strong><span className="muted tabular-nums">{hub.city}, {hub.state} · Cutoff {hub.cutoffTime}</span></summary>
        <div className="cc-cms-accordion-body">
          <div className="cc-cms-three-col">
            <label><span>Hub Name</span><input disabled={disabled} value={hub.name} onChange={e=>onChange({...value,hubs:value.hubs.map((h,i)=>i===idx?{...h,name:e.target.value}:h)})}/></label>
            <label><span>City</span><input disabled={disabled} value={hub.city} onChange={e=>onChange({...value,hubs:value.hubs.map((h,i)=>i===idx?{...h,city:e.target.value}:h)})}/></label>
            <label><span>State</span><input disabled={disabled} value={hub.state} onChange={e=>onChange({...value,hubs:value.hubs.map((h,i)=>i===idx?{...h,state:e.target.value}:h)})}/></label>
            <label><span>Same-Day Cutoff</span><input disabled={disabled} value={hub.cutoffTime} onChange={e=>onChange({...value,hubs:value.hubs.map((h,i)=>i===idx?{...h,cutoffTime:e.target.value}:h)})}/></label>
            <label><span>Default Open Bays</span><input type="number" min={0} disabled={disabled} value={hub.defaultOpenBays} onChange={e=>onChange({...value,hubs:value.hubs.map((h,i)=>i===idx?{...h,defaultOpenBays:Math.max(0,Number(e.target.value)||0)}:h)})}/></label>
            <label><span>Booking URL</span><input disabled={disabled} value={hub.bookingHref} onChange={e=>onChange({...value,hubs:value.hubs.map((h,i)=>i===idx?{...h,bookingHref:e.target.value}:h)})}/></label>
          </div>
          <label>
            <span>2-Digit PIN Prefixes (comma-separated, e.g. 80, 81, 82, 83)</span>
            <input
              disabled={disabled}
              value={hub.prefixes.join(', ')}
              onChange={e=>{
                const parsed=e.target.value.split(',').map(s=>s.trim()).filter(s=>/^\d{2}$/.test(s));
                onChange({...value,hubs:value.hubs.map((h,i)=>i===idx?{...h,prefixes:parsed.length?parsed:h.prefixes}:h)});
              }}
            />
          </label>
        </div>
      </details>)}
    </div>}
  </div>;
}

/* ── 6. Marketplace Readiness Grader Editor ── */
export function ReadinessGraderEditor({
  value,
  onChange,
  disabled,
}:{
  value:ReadinessGraderConfig;
  onChange:(next:ReadinessGraderConfig)=>void;
  disabled?:boolean;
}) {
  const totalWeight=value.pillars.reduce((s,p)=>s+(Number(p.weight)||0),0);

  return <div className="cc-cms-editor">
    <div className="cc-cms-row-card">
      <h4 style={{marginTop:0}}>Marketplaces, Thresholds &amp; Tier Summaries</h4>
      <label>
        <span>Selectable Marketplaces (comma-separated)</span>
        <input
          disabled={disabled}
          value={value.marketplaces.join(', ')}
          onChange={e=>{
            const list=e.target.value.split(',').map(s=>s.trim()).filter(Boolean);
            if(list.length)onChange({...value,marketplaces:list});
          }}
        />
      </label>
      <div className="cc-cms-three-col">
        <label><span>Leader Min Score (0–100)</span><input type="number" min={40} max={99} disabled={disabled} value={value.tierThresholds.leaderMin} onChange={e=>onChange({...value,tierThresholds:{...value.tierThresholds,leaderMin:Number(e.target.value)||80}})}/></label>
        <label><span>Scaling Min Score (0–100)</span><input type="number" min={10} max={90} disabled={disabled} value={value.tierThresholds.scalingMin} onChange={e=>onChange({...value,tierThresholds:{...value.tierThresholds,scalingMin:Number(e.target.value)||52}})}/></label>
        <div className="cc-cms-weight-note tabular-nums"><span>Total Pillar Weight</span><strong>{totalWeight} pts (auto-normalized to 100)</strong></div>
      </div>
      <div className="cc-cms-three-col">
        <label><span>Leader Summary</span><textarea rows={2} disabled={disabled} value={value.tierSummaries.leader} onChange={e=>onChange({...value,tierSummaries:{...value.tierSummaries,leader:e.target.value}})}/></label>
        <label><span>Scaling Summary</span><textarea rows={2} disabled={disabled} value={value.tierSummaries.scaling} onChange={e=>onChange({...value,tierSummaries:{...value.tierSummaries,scaling:e.target.value}})}/></label>
        <label><span>Foundation Summary</span><textarea rows={2} disabled={disabled} value={value.tierSummaries.foundation} onChange={e=>onChange({...value,tierSummaries:{...value.tierSummaries,foundation:e.target.value}})}/></label>
      </div>
    </div>

    <h4 style={{marginTop:14}}>5 Readiness Scoring Pillars</h4>
    {value.pillars.map((pillar,idx)=><details key={pillar.id} className="cc-cms-accordion" open={idx===0}>
      <summary><strong>{pillar.label}</strong><span className="muted tabular-nums">Weight: {pillar.weight}</span></summary>
      <div className="cc-cms-accordion-body">
        <div className="cc-cms-three-col">
          <label><span>Pillar Label</span><input disabled={disabled} value={pillar.label} onChange={e=>onChange({...value,pillars:value.pillars.map((p,i)=>i===idx?{...p,label:e.target.value}:p)})}/></label>
          <label><span>Weight</span><input type="number" min={1} max={100} disabled={disabled} value={pillar.weight} onChange={e=>onChange({...value,pillars:value.pillars.map((p,i)=>i===idx?{...p,weight:Math.max(1,Number(e.target.value)||1)}:p)})}/></label>
          <label><span>Recommended Service URL</span><input disabled={disabled} value={pillar.serviceHref} onChange={e=>onChange({...value,pillars:value.pillars.map((p,i)=>i===idx?{...p,serviceHref:e.target.value}:p)})}/></label>
        </div>
        <label><span>Quiz Question</span><input disabled={disabled} value={pillar.question} onChange={e=>onChange({...value,pillars:value.pillars.map((p,i)=>i===idx?{...p,question:e.target.value}:p)})}/></label>
        <div className="cc-cms-two-col">
          <label><span>Low Rating Hint (1/5)</span><input disabled={disabled} value={pillar.lowHint} onChange={e=>onChange({...value,pillars:value.pillars.map((p,i)=>i===idx?{...p,lowHint:e.target.value}:p)})}/></label>
          <label><span>High Rating Hint (5/5)</span><input disabled={disabled} value={pillar.highHint} onChange={e=>onChange({...value,pillars:value.pillars.map((p,i)=>i===idx?{...p,highHint:e.target.value}:p)})}/></label>
        </div>
        <label><span>Recommended Fix Title</span><input disabled={disabled} value={pillar.actionTitle} onChange={e=>onChange({...value,pillars:value.pillars.map((p,i)=>i===idx?{...p,actionTitle:e.target.value}:p)})}/></label>
        <label><span>Fix Detail Template (use &#123;&#123;marketplaces&#125;&#125; for selected channels)</span><textarea rows={2} disabled={disabled} value={pillar.actionDetailTemplate} onChange={e=>onChange({...value,pillars:value.pillars.map((p,i)=>i===idx?{...p,actionDetailTemplate:e.target.value}:p)})}/></label>
      </div>
    </details>)}
  </div>;
}

/* ── 7. Built-In Seller Playbooks & Print Checklists Editor ── */
export function SellerPlaybooksEditor({
  value,
  media,
  onChange,
  disabled,
}:{
  value:SellerPlaybooksConfig;
  media:CmsMediaOption[];
  onChange:(next:SellerPlaybooksConfig)=>void;
  disabled?:boolean;
}) {
  const dupCounts=useMemo(()=>{
    const map=new Map<string,number>();
    for(const pb of value.playbooks){const k=pb.imageSrc.trim().toLowerCase();map.set(k,(map.get(k)??0)+1);}
    return map;
  },[value.playbooks]);

  return <div className="cc-cms-editor">
    <div className="cc-cms-section-head">
      <h4>Built-In Playbooks &amp; Printable Checklists (/blog &amp; Checklist PDF)</h4>
      <button
        type="button"
        className="button secondary small"
        disabled={disabled||value.playbooks.length>=24}
        onClick={()=>onChange({
          ...value,
          playbooks:[...value.playbooks,{
            slug:`seller-playbook-${Date.now().toString().slice(-5)}`,
            title:'New Operational Seller Playbook',
            description:'Actionable standard operating procedure for Indian marketplace brands.',
            topic:'Warehousing',
            updatedDate:new Date().toISOString().slice(0,10),
            author:'ZYNTEK Operations Team',
            imageSrc:media[0]?.src??'/images/walkthrough/step-01-inbound-intake.webp',
            imageAlt:'Playbook cover visual',
            sections:[{id:'sec-1',heading:'1. Standard Operating Checklist',body:'Outline key operational standards and checkpoints.'}],
            checklistTitle:'Seller Execution Checklist',
            checklist:[{id:`chk-${Date.now()}`,label:'Verify packaging and barcode compliance',detail:'Audit cartons before vehicle dispatch.'}],
          }],
        })}
      ><Plus size={14}/> Add Playbook</button>
    </div>

    {value.playbooks.map((pb,idx)=><details key={pb.slug+idx} className="cc-cms-accordion" open={idx===0}>
      <summary><strong>{pb.title}</strong><span className="muted">{pb.topic} · {pb.checklist.length} checklist items</span></summary>
      <div className="cc-cms-accordion-body">
        <CmsMediaPicker
          label="Playbook Cover"
          src={pb.imageSrc}
          alt={pb.imageAlt}
          mediaKey={pb.mediaKey}
          media={media}
          duplicateCounts={dupCounts}
          disabled={disabled}
          onChange={patch=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,imageSrc:patch.src,imageAlt:patch.alt,mediaKey:patch.mediaKey}:p)})}
        />
        <div className="cc-cms-three-col">
          <label><span>Slug (URL)</span><input disabled={disabled} value={pb.slug} onChange={e=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,slug:e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'')}:p)})}/></label>
          <label><span>Topic</span><select disabled={disabled} value={pb.topic} onChange={e=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,topic:e.target.value as typeof pb.topic}:p)})}>
            {(['Amazon','Flipkart','Warehousing','GST & Compliance','Festive Prep'] as const).map(t=><option key={t} value={t}>{t}</option>)}
          </select></label>
          <label><span>Author</span><input disabled={disabled} value={pb.author} onChange={e=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,author:e.target.value}:p)})}/></label>
        </div>
        <label><span>Playbook Title</span><input disabled={disabled} value={pb.title} onChange={e=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,title:e.target.value}:p)})}/></label>
        <label><span>Description</span><textarea rows={2} disabled={disabled} value={pb.description} onChange={e=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,description:e.target.value}:p)})}/></label>

        <div className="cc-cms-section-head" style={{marginTop:10}}>
          <strong>Printable Checklist Items ({pb.checklist.length})</strong>
          <button type="button" className="button secondary small" disabled={disabled||pb.checklist.length>=30} onClick={()=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,checklist:[...p.checklist,{id:`chk-${Date.now()}`,label:'New checklist step',detail:'Add verification notes.'}]}:p)})}><Plus size={13}/> Add Checklist Item</button>
        </div>
        <label><span>Checklist Heading</span><input disabled={disabled} value={pb.checklistTitle} onChange={e=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,checklistTitle:e.target.value}:p)})}/></label>
        <div className="cc-cms-sublist">
          {pb.checklist.map((chk,cIdx)=><div key={chk.id+cIdx} className="cc-cms-link-pair">
            <input disabled={disabled} value={chk.label} placeholder="Checklist step label" onChange={e=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,checklist:p.checklist.map((c,j)=>j===cIdx?{...c,label:e.target.value}:c)}:p)})}/>
            <input disabled={disabled} value={chk.detail} placeholder="Detail / SOP note" onChange={e=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,checklist:p.checklist.map((c,j)=>j===cIdx?{...c,detail:e.target.value}:c)}:p)})}/>
            <button type="button" className="button secondary small" disabled={disabled||pb.checklist.length<=1} aria-label="Remove checklist item" onClick={()=>onChange({...value,playbooks:value.playbooks.map((p,i)=>i===idx?{...p,checklist:p.checklist.filter((_,j)=>j!==cIdx)}:p)})}><Trash2 size={13}/></button>
          </div>)}
        </div>
        <div className="actions" style={{marginTop:10}}><button type="button" className="button secondary small" disabled={disabled||value.playbooks.length<=1} onClick={()=>onChange({...value,playbooks:value.playbooks.filter((_,i)=>i!==idx)})}><Trash2 size={14}/> Remove Playbook</button></div>
      </div>
    </details>)}
  </div>;
}

/* ── 8. Global Default Dock Doors & Time Slots Editor ── */
export function DockDefaultsEditor({
  value,
  onChange,
  disabled,
}:{
  value:DockDefaultsConfig;
  onChange:(next:DockDefaultsConfig)=>void;
  disabled?:boolean;
}) {
  const [newDoor,setNewDoor]=useState('');
  const [newSlot,setNewSlot]=useState('20:00');

  function addDoor() {
    const clean=newDoor.trim();
    if(!clean||value.doors.includes(clean))return;
    onChange({...value,doors:[...value.doors,clean]});
    setNewDoor('');
  }

  function addSlot() {
    const clean=newSlot.trim();
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)||value.timeSlots.includes(clean))return;
    onChange({...value,timeSlots:[...value.timeSlots,clean].sort()});
  }

  return <div className="cc-cms-editor">
    <p className="notice" style={{marginTop:0}}>
      <strong>Precedence rule:</strong> Facilities with a custom per-warehouse dock list configured in the database always keep their own doors. These global defaults apply to all other warehouses and control valid booking time windows across Seller Hub, Customer Portal, and Admin Dock Timeline.
    </p>

    <div className="cc-cms-row-card">
      <h4 style={{marginTop:0}}>Default Loading Dock Doors ({value.doors.length})</h4>
      <div className="cc-cms-chip-wrap">
        {value.doors.map((door,idx)=><span key={door+idx} className="cc-cms-chip">
          <span>{door}</span>
          <button type="button" disabled={disabled||value.doors.length<=1} aria-label={`Remove ${door}`} onClick={()=>onChange({...value,doors:value.doors.filter((_,i)=>i!==idx)})}>×</button>
        </span>)}
      </div>
      <div className="cc-cms-link-pair" style={{marginTop:10}}>
        <input disabled={disabled} value={newDoor} onChange={e=>setNewDoor(e.target.value)} placeholder="e.g. Dock 5 (Cold Bay)"/>
        <button type="button" className="button secondary small" disabled={disabled||!newDoor.trim()} onClick={addDoor}><Plus size={14}/> Add Door</button>
      </div>
    </div>

    <div className="cc-cms-row-card" style={{marginTop:12}}>
      <div className="cc-cms-section-head">
        <h4>24-Hour Time Slots (IST · {value.timeSlots.length} windows)</h4>
        <label style={{width:'auto'}}>
          <span>Slot Step (minutes)</span>
          <input type="number" min={15} max={120} step={15} disabled={disabled} value={value.slotDurationMinutes} onChange={e=>onChange({...value,slotDurationMinutes:Math.max(15,Math.min(120,Number(e.target.value)||30))})} style={{width:96}}/>
        </label>
      </div>
      <div className="cc-cms-chip-wrap tabular-nums">
        {value.timeSlots.map((slot,idx)=><span key={slot+idx} className="cc-cms-chip">
          <span>{slot}</span>
          <button type="button" disabled={disabled||value.timeSlots.length<=1} aria-label={`Remove ${slot}`} onClick={()=>onChange({...value,timeSlots:value.timeSlots.filter((_,i)=>i!==idx)})}>×</button>
        </span>)}
      </div>
      <div className="cc-cms-link-pair" style={{marginTop:10}}>
        <input disabled={disabled} value={newSlot} onChange={e=>setNewSlot(e.target.value)} placeholder="HH:MM (e.g. 20:00)"/>
        <button type="button" className="button secondary small" disabled={disabled||!/^([01]\d|2[0-3]):[0-5]\d$/.test(newSlot.trim())} onClick={addSlot}><Plus size={14}/> Add Time Slot</button>
      </div>
    </div>
  </div>;
}
