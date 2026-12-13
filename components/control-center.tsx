'use client';

import {useMemo,useState} from 'react';
import {motion} from 'framer-motion';
import {Globe,History,Layers3,LayoutGrid,Package,Percent,SlidersHorizontal,Wallet,Warehouse} from 'lucide-react';
import type {ControlCenterData} from '@/lib/control-center';
import type {SiteConfig} from '@/lib/site-config-shared';
import {GlobalPricingManager} from './control-center-global-pricing';
import {BulkPricingManager} from './control-center-bulk-pricing';
import {ProductsManager,ServicesManager} from './control-center-catalogue';
import {ControlCenterPayoutsManager} from './control-center-payouts';
import {WarehouseControlManager} from './control-center-warehouse';
import {AuditTrailPanel,StorefrontManager} from './control-center-storefront';
import {SiteModulesCmsManager} from './control-center-cms-modules';
import {InfoTip} from './dashboard-clarity';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';

type TabId='global-pricing'|'seller-payouts'|'services'|'products'|'warehouses'|'bulk-pricing'|'storefront'|'cms-modules'|'audit';

const TABS:{id:TabId;label:string;icon:typeof Layers3}[]=[
  {id:'global-pricing',label:'Global Pricing & GST',icon:Percent},
  {id:'seller-payouts',label:'Seller Payouts',icon:Wallet},
  {id:'services',label:'Services & Packages',icon:Layers3},
  {id:'products',label:'Products & Variants',icon:Package},
  {id:'warehouses',label:'Warehouse Pricing & Slots',icon:Warehouse},
  {id:'bulk-pricing',label:'Bulk Price & GST',icon:SlidersHorizontal},
  {id:'storefront',label:'Storefront & Content',icon:Globe},
  {id:'cms-modules',label:'Site Modules CMS',icon:LayoutGrid},
  {id:'audit',label:'Audit Trail',icon:History},
];

export function ControlCenter({initial,initialTab}:{initial:ControlCenterData;initialTab?:string}) {
  const visibleTabs=TABS.filter(t=>t.id!=='seller-payouts'||initial.permissions.payment);
  const defaultTab:TabId=visibleTabs.some(t=>t.id===initialTab)?(initialTab as TabId):'global-pricing';
  const [tab,setTab]=useState<TabId>(defaultTab);
  const [revisionCount,setRevisionCount]=useState(0);
  const [siteConfig,setSiteConfig]=useState<SiteConfig>(initial.siteConfig);

  const productCategories=useMemo(
    ()=>[...new Set(initial.products.map(p=>String(p.category||'').trim()).filter(Boolean))].sort(),
    [initial.products],
  );
  const serviceGroups=useMemo(()=>initial.groups.map(g=>g.key),[initial.groups]);
  const warehouseKeys=useMemo(()=>initial.warehouses.map(w=>({key:w.key,title:w.title})),[initial.warehouses]);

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
    <AnimatedCardGrid variant="portal" disableParallax className="cc-summary">
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Published services <InfoTip tipKey="admin.cc.liveEdit"/></span><Layers3 size={15}/></div>
        <p className="ops-value">{publishedServices}</p>
        <p className="ops-kpi-note">{initial.groups.length} featured categories</p>
      </AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Published products <InfoTip tipKey="admin.cc.liveEdit"/></span><Package size={15}/></div>
        <p className="ops-value">{publishedProducts}</p>
        <p className="ops-kpi-note">{initial.products.length} total SKUs</p>
      </AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Warehouse positions <InfoTip tipKey="admin.wh.states"/></span><Warehouse size={15}/></div>
        <p className="ops-value">{totalUnits}</p>
        <p className="ops-kpi-note">{initial.warehouses.length} facilities</p>
      </AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Active promo codes <InfoTip tipKey="admin.rbac.audit"/></span><Globe size={15}/></div>
        <p className="ops-value">{activeCoupons}</p>
        <p className="ops-kpi-note">{revisionCount>0?`${revisionCount} session save(s)`:`${initial.audits.length} audit logs`}</p>
      </AnimatedCard>
    </AnimatedCardGrid>

    <div className="cc-tabs" role="tablist" aria-label="Control Center sections">
      {visibleTabs.map(item=>{
        const Icon=item.icon;
        const active=tab===item.id;
        return <button key={item.id} type="button" role="tab" aria-selected={active} className="glide-tab" onClick={()=>selectTab(item.id)}>
          {active&&<motion.span layoutId="cc-tab-pill" className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
          <span className="glide-label"><Icon size={15} aria-hidden="true"/> {item.label}</span>
        </button>;
      })}
    </div>

    {tab==='global-pricing'&&<GlobalPricingManager
      initialConfig={siteConfig}
      canEdit={initial.permissions.settings}
      onSaved={next=>{setSiteConfig(next);setRevisionCount(c=>c+1);}}/>}

    {tab==='seller-payouts'&&<ControlCenterPayoutsManager
      canEdit={initial.permissions.payment}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='services'&&<ServicesManager
      initialServices={initial.services}
      groups={initial.groups}
      media={initial.media}
      globalGstPct={siteConfig.tax.defaultServiceGstPct}
      canEdit={initial.permissions.service}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='products'&&<ProductsManager
      initialProducts={initial.products}
      media={initial.media}
      globalGstPct={siteConfig.tax.defaultProductGstPct}
      globalShippingInr={siteConfig.commerce.defaultShippingFeeInr}
      canEdit={initial.permissions.product}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='warehouses'&&<WarehouseControlManager
      initialWarehouses={initial.warehouses}
      globalTaxPct={siteConfig.tax.defaultWarehouseGstPct}
      globalDepositPercent={siteConfig.commerce.defaultDepositPercent}
      standardAddonsList={siteConfig.calculators.standardWarehouseAddons}
      canEdit={initial.permissions.warehouse}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='bulk-pricing'&&<BulkPricingManager
      initialBatches={initial.bulkBatches}
      productCategories={productCategories}
      serviceGroups={serviceGroups}
      warehouseKeys={warehouseKeys}
      canEdit={initial.permissions.product||initial.permissions.service||initial.permissions.warehouse||initial.permissions.settings}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='storefront'&&<StorefrontManager
      initialWebsite={initial.website}
      initialSiteConfig={siteConfig}
      initialCategories={initial.categories}
      defaultGroups={initial.groups}
      initialCoupons={initial.coupons}
      initialFaqs={initial.faqs}
      initialTestimonials={initial.testimonials}
      initialLegal={initial.legal}
      permissions={initial.permissions}
      onSiteConfigSaved={next=>{setSiteConfig(next);setRevisionCount(c=>c+1);}}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='cms-modules'&&<SiteModulesCmsManager
      media={initial.media}
      canEditSettings={initial.permissions.settings}
      canEditWarehouse={initial.permissions.warehouse}
      onMutated={()=>setRevisionCount(c=>c+1)}/>}

    {tab==='audit'&&<AuditTrailPanel audits={initial.audits}/>}
  </div>;
}
