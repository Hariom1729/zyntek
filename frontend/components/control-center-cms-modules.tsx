'use client';

import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight,CheckCircle2,Loader2,RotateCcw,Save} from 'lucide-react';
import {
  cloneCmsModule,
  type CmsModuleAdminItem,
  type CmsModuleKey,
  type CmsModuleMap,
} from '@shared/cms-modules-shared';
import {
  DockDefaultsEditor,
  HomeMediaWalkthroughEditor,
  MarketplaceCatalogEditor,
  NavigationI18nEditor,
  NetworkCasesWorkflowEditor,
  ReadinessGraderEditor,
  SellerPlaybooksEditor,
  TechStackLeadershipEditor,
  type CmsMediaOption,
} from './control-center-cms-editors';
import {pushToast} from './toast-provider';

export function SiteModulesCmsManager({
  media,
  canEditSettings,
  canEditWarehouse,
  onMutated,
}:{
  media:CmsMediaOption[];
  canEditSettings:boolean;
  canEditWarehouse:boolean;
  onMutated:()=>void;
}) {
  const [modules,setModules]=useState<CmsModuleAdminItem[]>([]);
  const [activeKey,setActiveKey]=useState<CmsModuleKey>('navigation_i18n');
  const [drafts,setDrafts]=useState<Partial<CmsModuleMap>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<'save'|'reset'|''>('');
  const [error,setError]=useState('');
  const [statusMessage,setStatusMessage]=useState('');

  useEffect(()=>{
    let mounted=true;
    setLoading(true);
    setError('');
    fetch('/api/admin/cms-modules',{cache:'no-store'})
      .then(async res=>{
        const json=await res.json().catch(()=>null);
        if(!res.ok||!json?.modules)throw new Error(json?.error??'Failed to load CMS modules.');
        return json.modules as CmsModuleAdminItem[];
      })
      .then(items=>{
        if(!mounted)return;
        setModules(items);
        const initialDrafts:Partial<CmsModuleMap>={};
        for(const item of items) {
          (initialDrafts as Record<string,unknown>)[item.key]=cloneCmsModule(item.data);
        }
        setDrafts(initialDrafts);
        if(items.length&&!items.some(m=>m.key===activeKey)) {
          setActiveKey(items[0].key);
        }
      })
      .catch(err=>{
        if(mounted)setError((err as Error).message);
      })
      .finally(()=>{
        if(mounted)setLoading(false);
      });
    return ()=>{mounted=false;};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  const activeModule=useMemo(
    ()=>modules.find(m=>m.key===activeKey)??modules[0],
    [modules,activeKey],
  );

  const canEditActive=activeModule
    ?(activeModule.key==='dock_defaults'?(canEditWarehouse||canEditSettings):canEditSettings)
    :false;

  const activeDraft=activeModule
    ?(drafts[activeModule.key]??activeModule.data)
    :null;

  function setDraftFor<K extends CmsModuleKey>(key:K,next:CmsModuleMap[K]) {
    setDrafts(cur=>({...cur,[key]:next}));
    setStatusMessage('');
  }

  async function saveActive() {
    if(!activeModule||!activeDraft)return;
    setBusy('save');
    setError('');
    setStatusMessage('');
    try {
      const res=await fetch(`/api/admin/cms-modules/${encodeURIComponent(activeModule.key)}`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({data:activeDraft}),
      });
      const json=await res.json().catch(()=>null);
      if(!res.ok||!json?.key)throw new Error(json?.error??'Could not save module.');
      const updated=json as CmsModuleAdminItem;
      setModules(cur=>cur.map(m=>m.key===updated.key?updated:m));
      setDraftFor(updated.key,cloneCmsModule(updated.data));
      setStatusMessage(`Published live changes for ${updated.label}.`);
      pushToast({title:'CMS module published',description:`${updated.label} is live on the storefront.`});
      onMutated();
    } catch(err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function resetActive() {
    if(!activeModule)return;
    setBusy('reset');
    setError('');
    setStatusMessage('');
    try {
      const res=await fetch(`/api/admin/cms-modules/${encodeURIComponent(activeModule.key)}/reset`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({}),
      });
      const json=await res.json().catch(()=>null);
      if(!res.ok||!json?.key)throw new Error(json?.error??'Could not reset module.');
      const updated=json as CmsModuleAdminItem;
      setModules(cur=>cur.map(m=>m.key===updated.key?updated:m));
      setDraftFor(updated.key,cloneCmsModule(updated.data));
      setStatusMessage(`Restored ${updated.label} to built-in defaults.`);
      pushToast({title:'Section reset to default',description:`${updated.label} restored cleanly.`});
      onMutated();
    } catch(err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  if(loading) {
    return <div className="ops-card cc-cms-loading" role="status" aria-live="polite">
      <Loader2 size={18} className="spin" aria-hidden="true"/> Loading 8 storefront &amp; operations CMS modules…
    </div>;
  }

  return <section className="cc-cms-shell" aria-label="Site Modules CMS">
    <div className="cc-cms-nav-grid" role="tablist" aria-label="Storefront CMS modules">
      {modules.map(mod=>{
        const selected=activeModule?.key===mod.key;
        return <button
          key={mod.key}
          type="button"
          role="tab"
          aria-selected={selected}
          data-cms-module={mod.key}
          className={'ops-card cc-cms-nav-card'+(selected?' is-active':'')}
          onClick={()=>{setActiveKey(mod.key);setError('');setStatusMessage('');}}
        >
          <div className="cc-cms-nav-top">
            <strong>{mod.shortLabel}</strong>
            <span className={'cc-pill-mono'+(mod.isCustomized?' is-active':'')}>
              {mod.isCustomized?'Customized':'Default'}
            </span>
          </div>
          <small className="muted">{mod.label}</small>
        </button>;
      })}
    </div>

    {activeModule&&activeDraft&&<div className="ops-card cc-cms-workspace">
      <header className="cc-cms-workspace-head">
        <div>
          <div className="cc-cms-title-row">
            <h3>{activeModule.label}</h3>
            <span className={'cc-pill-mono'+(activeModule.isCustomized?' is-active':'')}>
              {activeModule.isCustomized?'Live DB Override':'Built-In Default'}
            </span>
          </div>
          <p className="muted" style={{margin:'4px 0 0'}}>{activeModule.description}</p>
        </div>

        <div className="cc-cms-toolbar">
          <Link href={activeModule.liveHref} target="_blank" rel="noreferrer" className="button secondary small">
            {activeModule.liveLabel} <ArrowUpRight size={14}/>
          </Link>
          <button
            type="button"
            className="button secondary small"
            data-cms-reset={activeModule.key}
            disabled={!canEditActive||busy!==''}
            onClick={()=>void resetActive()}
          >
            {busy==='reset'?<Loader2 size={14} className="spin"/>:<RotateCcw size={14}/>}
            Reset Section to Default
          </button>
          <button
            type="button"
            className="button small"
            data-cms-save={activeModule.key}
            disabled={!canEditActive||busy!==''}
            onClick={()=>void saveActive()}
          >
            {busy==='save'?<Loader2 size={14} className="spin"/>:<Save size={14}/>}
            Save &amp; Publish
          </button>
        </div>
      </header>

      {error&&<p className="form-error" role="alert">{error}</p>}
      {statusMessage&&<p className="notice cc-cms-success" role="status"><CheckCircle2 size={15} aria-hidden="true"/> {statusMessage}</p>}

      {activeModule.key==='navigation_i18n'&&<NavigationI18nEditor
        value={activeDraft as CmsModuleMap['navigation_i18n']}
        disabled={!canEditActive}
        onChange={next=>setDraftFor('navigation_i18n',next)}
      />}
      {activeModule.key==='marketplace_catalog'&&<MarketplaceCatalogEditor
        value={activeDraft as CmsModuleMap['marketplace_catalog']}
        disabled={!canEditActive}
        onChange={next=>setDraftFor('marketplace_catalog',next)}
      />}
      {activeModule.key==='home_media_walkthrough'&&<HomeMediaWalkthroughEditor
        value={activeDraft as CmsModuleMap['home_media_walkthrough']}
        media={media}
        disabled={!canEditActive}
        onChange={next=>setDraftFor('home_media_walkthrough',next)}
      />}
      {activeModule.key==='tech_stack_leadership'&&<TechStackLeadershipEditor
        value={activeDraft as CmsModuleMap['tech_stack_leadership']}
        disabled={!canEditActive}
        onChange={next=>setDraftFor('tech_stack_leadership',next)}
      />}
      {activeModule.key==='network_cases_workflow'&&<NetworkCasesWorkflowEditor
        value={activeDraft as CmsModuleMap['network_cases_workflow']}
        media={media}
        disabled={!canEditActive}
        onChange={next=>setDraftFor('network_cases_workflow',next)}
      />}
      {activeModule.key==='readiness_grader'&&<ReadinessGraderEditor
        value={activeDraft as CmsModuleMap['readiness_grader']}
        disabled={!canEditActive}
        onChange={next=>setDraftFor('readiness_grader',next)}
      />}
      {activeModule.key==='seller_playbooks'&&<SellerPlaybooksEditor
        value={activeDraft as CmsModuleMap['seller_playbooks']}
        media={media}
        disabled={!canEditActive}
        onChange={next=>setDraftFor('seller_playbooks',next)}
      />}
      {activeModule.key==='dock_defaults'&&<DockDefaultsEditor
        value={activeDraft as CmsModuleMap['dock_defaults']}
        disabled={!canEditActive}
        onChange={next=>setDraftFor('dock_defaults',next)}
      />}
    </div>}
  </section>;
}
