'use client';

import {useState} from 'react';
import {motion} from 'framer-motion';
import {Globe,History,Layers3,Package,Warehouse} from 'lucide-react';
import type {ControlCenterData} from '@/lib/control-center';
import {ProductsManager,ServicesManager} from './control-center-catalogue';
import {WarehouseControlManager} from './control-center-warehouse';
import {AuditTrailPanel,StorefrontManager} from './control-center-storefront';
import {InfoTip} from './dashboard-clarity';

type TabId='services'|'products'|'warehouses'|'storefront'|'audit';

const TABS:{id:TabId;label:string;icon:typeof Layers3}[]=[
  {id:'services',label:'Services & Packages',icon:Layers3},
  {id:'products',label:'Products & Variants',icon:Package},
  {id:'warehouses',label:'Warehouse Pricing & Slots',icon:Warehouse},
  {id:'storefront',label:'Storefront & Content',icon:Globe},
  {id:'audit',label:'Audit Trail',icon:History},
];

export function ControlCenter({initial,initialTab}:{initial:ControlCenterData;initialTab?:string}) {
  const defaultTab:TabId=TABS.some(t=>t.id===initialTab)?(initialTab as TabId):'services';
  const [tab,setTab]=useState<TabId>(defaultTab);
  const [revisionCount,setRevisionCount]=useState(0);

  function selectTab(next:TabId) {
    setTab(next);
    if(typeof window!=='undefined'){
      const url=new URL(window.location.href);
      url.searchParams.set('tab',next);
      window.history.replaceState(null,'',url.toString());
    }
  }

  const publishedServices=initial.services.filter(s=>s.published!==false).length;
  const publishedProducts=initial.products.filter(p=>p.published!==false).length;
  const totalUnits=initial.warehouses.reduce((sum,w)=>sum+w.units.length,0);
  const activeCoupons=initial.coupons.filter(c=>c.published).length;

  return <div className="cc-root">
    <div className="cc-summary">
      <article className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Published services <InfoTip tipKey="admin.cc.liveEdit"/></span><Layers3 size={15}/></div>
        <p className="ops-value">{publishedServices}</p>
        <p className="ops-kpi-note">{initial.groups.length} featured categories</p>
      </article>
      <article className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Published products <InfoTip tipKey="admin.cc.liveEdit"/></span><Package size={15}/></div>
        <p className="ops-value">{publishedProducts}</p>
        <p className="ops-kpi-note">{initial.products.length} total SKUs</p>
      </article>
      <article className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Warehouse positions <InfoTip tipKey="admin.wh.states"/></span><Warehouse size={15}/></div>
        <p className="ops-value">{totalUnits}</p>
        <p className="ops-kpi-note">{initial.warehouses.length} facilities</p>
      </article>
      <article className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Active promo codes <InfoTip tipKey="admin.rbac.audit"/></span><Globe size={15}/></div>
        <p className="ops-value">{activeCoupons}</p>
        <p className="ops-kpi-note">{revisionCount>0?`${revisionCount} session save(s)`:`${initial.audits.length} audit logs`}</p>
      </article>
    </div>

    <div className="cc-tabs" role="tablist" aria-label="Control Center sections">
      {TABS.map(item=>{
        const Icon=item.icon;
        const active=tab===item.id;
        return <button key={item.id} type="button" role="tab" aria-selected={active} className="glide-tab" onClick={()=>selectTab(item.id)}>
          {active&&<motion.span layoutId="cc-tab-pill" className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
          <span className="glide-label"><Icon size={15} aria-hidden="true"/> {item.label}</span>
        </button>;
      })}
    </div>

    {tab==='services'&&<ServicesManager
      initialServices={initial.services}
      groups={initial.groups}
      media={initial.media}
      canEdit={initial.permissions.service}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='products'&&<ProductsManager
      initialProducts={initial.products}
      media={initial.media}
      canEdit={initial.permissions.product}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='warehouses'&&<WarehouseControlManager
      initialWarehouses={initial.warehouses}
      canEdit={initial.permissions.warehouse}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='storefront'&&<StorefrontManager
      initialWebsite={initial.website}
      initialCoupons={initial.coupons}
      initialFaqs={initial.faqs}
      initialTestimonials={initial.testimonials}
      initialLegal={initial.legal}
      permissions={initial.permissions}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='audit'&&<AuditTrailPanel audits={initial.audits}/>}
  </div>;
}
