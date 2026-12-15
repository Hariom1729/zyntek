'use client';

import {useMemo,useState} from 'react';
import {ArrowUpRight,Calculator,Landmark,Percent,Plus,RotateCcw,Save,SlidersHorizontal,Trash2,Truck} from 'lucide-react';
import {computeSellerItemSplit} from '@shared/marketplace-payouts-shared';
import {
  computeGstPreview,
  computeOrderShippingPaise,
  DEFAULT_SITE_CONFIG,
  extractStateCodeFromGstin,
  type SiteConfig,
} from '@shared/site-config-shared';
import {inr,rupees} from '@shared/space-utils';
import {post,Status,useJob} from './interactive';
import {pushToast} from './toast-provider';
import {InfoTip} from './dashboard-clarity';

type SimMode='product'|'warehouse'|'saas'|'marketplace';

export function GlobalPricingManager({
  initialConfig,
  canEdit,
  onSaved,
}:{
  initialConfig:SiteConfig;
  canEdit:boolean;
  onSaved:(next:SiteConfig)=>void;
}) {
  const [cfg,setCfg]=useState<SiteConfig>(initialConfig);
  const [simMode,setSimMode]=useState<SimMode>('product');
  const [simAmountInr,setSimAmountInr]=useState(2500);
  const [simInterState,setSimInterState]=useState(false);
  const [simUseDeposit,setSimUseDeposit]=useState(true);
  const [calcOpen,setCalcOpen]=useState(false);
  const [newCatName,setNewCatName]=useState('');
  const [newCatRate,setNewCatRate]=useState('10');
  const job=useJob();

  const preview=useMemo(()=>{
    const basePaise=Math.max(100,Math.round((Number(simAmountInr)||0)*100));
    const merchantState=extractStateCodeFromGstin(cfg.tax.merchantGstin,cfg.tax.merchantStateCode);
    const customerState=simInterState?(merchantState==='27'?'29':'27'):merchantState;
    if(simMode==='product') {
      const shipCalc=computeOrderShippingPaise(
        [Math.round(cfg.commerce.defaultShippingFeeInr*100)],
        basePaise,
        cfg,
      );
      const gst=computeGstPreview(basePaise+shipCalc.shippingPaise,cfg.tax.defaultProductGstPct,merchantState,customerState);
      return {
        label:'Product Order Preview',
        sacOrHsn:`HSN ${cfg.tax.defaultProductHsnCode}`,
        basePaise,
        shippingPaise:shipCalc.shippingPaise,
        freeShippingApplied:shipCalc.freeShippingApplied,
        depositPaise:0,
        gst,
      };
    }
    if(simMode==='warehouse') {
      const gst=computeGstPreview(basePaise,cfg.tax.defaultWarehouseGstPct,merchantState,customerState);
      const depPct=cfg.commerce.defaultDepositPercent;
      const depositPaise=simUseDeposit&&depPct<100?Math.round((gst.grandTotalPaise*depPct)/100):gst.grandTotalPaise;
      return {
        label:'Warehouse Booking Preview',
        sacOrHsn:`SAC ${cfg.tax.defaultWarehouseSacCode}`,
        basePaise,
        shippingPaise:0,
        freeShippingApplied:false,
        depositPaise,
        gst,
      };
    }
    if(simMode==='marketplace') {
      const mkt=cfg.marketplace??DEFAULT_SITE_CONFIG.marketplace;
      const split=computeSellerItemSplit({
        sellerUserId:'preview-seller',
        grossPaise:basePaise,
        commissionRateBps:Math.round(mkt.defaultCommissionPct*100),
        commissionGstPct:mkt.commissionGstPct,
        tcsEnabled:mkt.tcsEnabled,
        tcsPct:mkt.tcsPct,
      });
      const gst=computeGstPreview(basePaise,cfg.tax.defaultProductGstPct,merchantState,customerState);
      return {
        label:'Seller Split Preview',
        sacOrHsn:`SAC ${cfg.tax.defaultServiceSacCode}`,
        basePaise,
        shippingPaise:0,
        freeShippingApplied:false,
        depositPaise:0,
        split,
        gst,
      };
    }
    const gst=computeGstPreview(basePaise,cfg.tax.defaultSaasGstPct,merchantState,customerState);
    return {
      label:'SaaS Statement Preview',
      sacOrHsn:`SAC ${cfg.tax.defaultServiceSacCode}`,
      basePaise,
      shippingPaise:0,
      freeShippingApplied:false,
      depositPaise:0,
      gst,
    };
  },[cfg,simMode,simAmountInr,simInterState,simUseDeposit]);

  async function saveGlobalConfig() {
    if(!canEdit)return;
    await job.run(async()=>{
      const saved=await post('admin/site-config',{data:cfg,partial:false}) as SiteConfig;
      setCfg(saved);
      onSaved(saved);
      pushToast({
        title:'Global pricing & GST published',
        description:`Product ${saved.tax.defaultProductGstPct}% · Service ${saved.tax.defaultServiceGstPct}% · Warehouse ${saved.tax.defaultWarehouseGstPct}%`,
        tone:'success',
        action:{label:'View Live ↗',href:'/products'},
      });
      return 'Global pricing, GST, shipping, and calculator settings saved and published live.';
    });
  }

  return <section className="cc-section">
    <div className="cc-section-head">
      <div>
        <h3>Global Tax, GST, Shipping &amp; Calculator Defaults <InfoTip tipKey="admin.cc.liveEdit"/></h3>
        <p className="muted">Changes apply immediately to new quotes, checkout totals, and calculators. Already-paid historical invoices stay permanently locked to their captured snapshot.</p>
      </div>
      <div className="actions">
        <a className="button secondary small cc-live-link" href="/products" target="_blank" rel="noreferrer">Products <ArrowUpRight size={13}/></a>
        <a className="button secondary small cc-live-link" href="/calculators/amazon-india" target="_blank" rel="noreferrer">Calculators <ArrowUpRight size={13}/></a>
        <a className="button secondary small cc-live-link" href="/fulfillment" target="_blank" rel="noreferrer">Fulfillment <ArrowUpRight size={13}/></a>
        <button type="button" className="button" disabled={!canEdit||job.busy} onClick={saveGlobalConfig}>
          <Save size={15}/> {job.busy?'Saving…':'Save & Publish Live'}
        </button>
      </div>
    </div>
    <Status job={job}/>

    <div className="cc-global-grid">
      <div className="cc-global-forms">
        {/* Card 1: Global GST & Tax Identity */}
        <div className="ops-card cc-card-form">
          <div className="cc-card-head">
            <div>
              <h4><Percent size={15} aria-hidden="true"/> Global GST / VAT &amp; Invoice Identity</h4>
              <small className="muted">Inherited by any product, service, or warehouse whose item GST is blank. Explicit 0% stays tax-exempt.</small>
            </div>
          </div>
          <div className="split">
            <label>Default Product GST (%)
              <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
                value={cfg.tax.defaultProductGstPct}
                onChange={e=>setCfg(c=>({...c,tax:{...c.tax,defaultProductGstPct:Math.max(0,Math.min(100,Number(e.target.value)||0))}}))}/>
            </label>
            <label>Default Service GST (%)
              <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
                value={cfg.tax.defaultServiceGstPct}
                onChange={e=>setCfg(c=>({...c,tax:{...c.tax,defaultServiceGstPct:Math.max(0,Math.min(100,Number(e.target.value)||0))}}))}/>
            </label>
            <label>Default Warehouse GST (%)
              <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
                value={cfg.tax.defaultWarehouseGstPct}
                onChange={e=>setCfg(c=>({...c,tax:{...c.tax,defaultWarehouseGstPct:Math.max(0,Math.min(100,Number(e.target.value)||0))}}))}/>
            </label>
            <label>SaaS Billing GST (%)
              <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
                value={cfg.tax.defaultSaasGstPct}
                onChange={e=>setCfg(c=>({...c,tax:{...c.tax,defaultSaasGstPct:Math.max(0,Math.min(100,Number(e.target.value)||0))}}))}/>
            </label>
            <label>UAE Calculator VAT (%)
              <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
                value={cfg.tax.uaeVatPct}
                onChange={e=>setCfg(c=>({...c,tax:{...c.tax,uaeVatPct:Math.max(0,Math.min(100,Number(e.target.value)||0))}}))}/>
            </label>
            <label>Merchant GSTIN
              <input disabled={!canEdit} className="tabular-nums"
                value={cfg.tax.merchantGstin}
                onChange={e=>{
                  const gstin=e.target.value.toUpperCase();
                  setCfg(c=>({...c,tax:{...c.tax,merchantGstin:gstin,merchantStateCode:extractStateCodeFromGstin(gstin,c.tax.merchantStateCode)}}));
                }}/>
            </label>
            <label>Warehouse SAC Code
              <input disabled={!canEdit} className="tabular-nums"
                value={cfg.tax.defaultWarehouseSacCode}
                onChange={e=>setCfg(c=>({...c,tax:{...c.tax,defaultWarehouseSacCode:e.target.value}}))}/>
            </label>
            <label>Product Default HSN Code
              <input disabled={!canEdit} className="tabular-nums"
                value={cfg.tax.defaultProductHsnCode}
                onChange={e=>setCfg(c=>({...c,tax:{...c.tax,defaultProductHsnCode:e.target.value}}))}/>
            </label>
            <label>Merchant Legal Name
              <input disabled={!canEdit} value={cfg.tax.merchantLegalName}
                onChange={e=>setCfg(c=>({...c,tax:{...c.tax,merchantLegalName:e.target.value}}))}/>
            </label>
            <label>Supplier Registered Address
              <input disabled={!canEdit} value={cfg.tax.merchantAddress}
                onChange={e=>setCfg(c=>({...c,tax:{...c.tax,merchantAddress:e.target.value}}))}/>
            </label>
          </div>
        </div>

        {/* Card 2: Shipping, Security Deposit & Billing Cycles */}
        <div className="ops-card cc-card-form">
          <div className="cc-card-head">
            <div>
              <h4><Truck size={15} aria-hidden="true"/> Shipping, Security Deposits &amp; Billing-Cycle Discounts</h4>
              <small className="muted">Controls cart shipping thresholds, default warehouse deposit %, and storefront commitment discounts.</small>
            </div>
          </div>
          <div className="split">
            <label>Default Product Shipping Fee (₹)
              <input type="number" min="0" step="1" disabled={!canEdit} className="tabular-nums"
                value={cfg.commerce.defaultShippingFeeInr}
                onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,defaultShippingFeeInr:Math.max(0,Number(e.target.value)||0)}}))}/>
            </label>
            <label>Free Shipping Threshold (₹ · 0 disables)
              <input type="number" min="0" step="50" disabled={!canEdit} className="tabular-nums"
                value={cfg.commerce.freeShippingThresholdInr}
                onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,freeShippingThresholdInr:Math.max(0,Number(e.target.value)||0)}}))}/>
            </label>
            <label>Default Warehouse Deposit (%)
              <input type="number" min="1" max="100" step="1" disabled={!canEdit} className="tabular-nums"
                value={cfg.commerce.defaultDepositPercent}
                onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,defaultDepositPercent:Math.max(1,Math.min(100,Number(e.target.value)||30))}}))}/>
            </label>
            <label>Minimum Online Checkout (₹)
              <input type="number" min="1" step="1" disabled={!canEdit} className="tabular-nums"
                value={cfg.commerce.minCheckoutAmountInr}
                onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,minCheckoutAmountInr:Math.max(1,Number(e.target.value)||1)}}))}/>
            </label>
          </div>

          <h5 className="cc-subhead">Storefront Billing-Cycle Discounts</h5>
          <div className="cc-inline-rows">
            {cfg.commerce.billingCycles.map((bc,idx)=><div key={bc.id} className="split" style={{alignItems:'end'}}>
              <label>Label<input disabled={!canEdit} value={bc.label} onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,billingCycles:c.commerce.billingCycles.map((x,i)=>i===idx?{...x,label:e.target.value}:x)}}))}/></label>
              <label>Months<input type="number" min="1" max="36" disabled={!canEdit} className="tabular-nums" value={bc.months} onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,billingCycles:c.commerce.billingCycles.map((x,i)=>i===idx?{...x,months:Math.max(1,Number(e.target.value)||1)}:x)}}))}/></label>
              <label>Discount (%)<input type="number" min="0" max="80" step="1" disabled={!canEdit} className="tabular-nums" value={bc.discountPct} onChange={e=>{
                const pct=Math.max(0,Math.min(80,Number(e.target.value)||0));
                setCfg(c=>({...c,commerce:{...c.commerce,billingCycles:c.commerce.billingCycles.map((x,i)=>i===idx?{...x,discountPct:pct,badge:pct>0?`-${pct}%`:''}:x)}}));
              }}/></label>
              <label>Badge<input disabled={!canEdit} value={bc.badge} onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,billingCycles:c.commerce.billingCycles.map((x,i)=>i===idx?{...x,badge:e.target.value}:x)}}))}/></label>
            </div>)}
          </div>

          <h5 className="cc-subhead">Homepage Plan Anchor Rates</h5>
          <div className="cc-inline-rows">
            {cfg.commerce.billingShowcasePlans.map((plan,idx)=><div key={plan.key} className="split" style={{alignItems:'end'}}>
              <label>Plan Title<input disabled={!canEdit} value={plan.title} onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,billingShowcasePlans:c.commerce.billingShowcasePlans.map((p,i)=>i===idx?{...p,title:e.target.value}:p)}}))}/></label>
              <label>Monthly Base (₹)<input type="number" min="0" step="100" disabled={!canEdit} className="tabular-nums" value={plan.monthlyInr} onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,billingShowcasePlans:c.commerce.billingShowcasePlans.map((p,i)=>i===idx?{...p,monthlyInr:Math.max(0,Number(e.target.value)||0)}:p)}}))}/></label>
              <label>Link<input disabled={!canEdit} value={plan.href} onChange={e=>setCfg(c=>({...c,commerce:{...c.commerce,billingShowcasePlans:c.commerce.billingShowcasePlans.map((p,i)=>i===idx?{...p,href:e.target.value}:p)}}))}/></label>
            </div>)}
          </div>
        </div>

        {/* Card 3: Interactive Calculators & Add-Ons Accordion */}
        <div className="ops-card cc-card-form">
          <button type="button" className="cc-accordion-trigger" aria-expanded={calcOpen} onClick={()=>setCalcOpen(v=>!v)}>
            <span><SlidersHorizontal size={15} aria-hidden="true"/> Interactive Calculator Rates &amp; Standard Warehouse Add-Ons</span>
            <small className="muted">{calcOpen?'Hide details':'Expand to edit Fulfillment, ROI, Seller Calculators & 10 Add-Ons'}</small>
          </button>

          {calcOpen&&<div className="cc-accordion-body">
            <h5 className="cc-subhead">Fulfillment Bundle Configurator (/fulfillment &amp; /services)</h5>
            <div className="split">
              <label>Base Pick &amp; Pack Fee (₹/order)
                <input type="number" min="0" step="1" disabled={!canEdit} className="tabular-nums"
                  value={cfg.calculators.fulfillmentBundle.basePickFeeInr}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,fulfillmentBundle:{...c.calculators.fulfillmentBundle,basePickFeeInr:Math.max(0,Number(e.target.value)||0)}}}))}/>
              </label>
              <label>Bundle GST Override (% · blank inherits Service GST {cfg.tax.defaultServiceGstPct}%)
                <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
                  placeholder={`Global (${cfg.tax.defaultServiceGstPct}%)`}
                  value={cfg.calculators.fulfillmentBundle.gstRatePct??''}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,fulfillmentBundle:{...c.calculators.fulfillmentBundle,gstRatePct:e.target.value===''?null:Math.max(0,Math.min(100,Number(e.target.value)||0))}}}))}/>
              </label>
              <label>Volumetric Aisle Buffer (%)
                <input type="number" min="0" max="100" step="1" disabled={!canEdit} className="tabular-nums"
                  value={cfg.calculators.volumetricBufferPct}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,volumetricBufferPct:Math.max(0,Math.min(100,Number(e.target.value)||0))}}))}/>
              </label>
            </div>
            <div className="cc-inline-rows">
              {cfg.calculators.fulfillmentBundle.modules.map((mod,idx)=><div key={mod.id} className="split" style={{alignItems:'end'}}>
                <label>Module<input disabled={!canEdit} value={mod.title} onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,fulfillmentBundle:{...c.calculators.fulfillmentBundle,modules:c.calculators.fulfillmentBundle.modules.map((m,i)=>i===idx?{...m,title:e.target.value}:m)}}}))}/></label>
                <label>Rate (₹)<input type="number" min="0" step="0.5" disabled={!canEdit} className="tabular-nums" value={mod.ratePerUnitInr} onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,fulfillmentBundle:{...c.calculators.fulfillmentBundle,modules:c.calculators.fulfillmentBundle.modules.map((m,i)=>i===idx?{...m,ratePerUnitInr:Math.max(0,Number(e.target.value)||0)}:m)}}}))}/></label>
              </div>)}
            </div>

            <h5 className="cc-subhead">Seller Profit Calculators (/calculators/*)</h5>
            <div className="split">
              <label>India Calculator GST Override (% · blank inherits {cfg.tax.defaultServiceGstPct}%)
                <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
                  placeholder={`Global (${cfg.tax.defaultServiceGstPct}%)`}
                  value={cfg.calculators.sellerCalculators.indiaGstPct??''}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,sellerCalculators:{...c.calculators.sellerCalculators,indiaGstPct:e.target.value===''?null:Math.max(0,Math.min(100,Number(e.target.value)||0))}}}))}/>
              </label>
              <label>UAE Calculator VAT Override (% · blank inherits {cfg.tax.uaeVatPct}%)
                <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
                  placeholder={`Global (${cfg.tax.uaeVatPct}%)`}
                  value={cfg.calculators.sellerCalculators.uaeVatPct??''}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,sellerCalculators:{...c.calculators.sellerCalculators,uaeVatPct:e.target.value===''?null:Math.max(0,Math.min(100,Number(e.target.value)||0))}}}))}/>
              </label>
              <label>Local 500g Base (₹)
                <input type="number" min="0" step="1" disabled={!canEdit} className="tabular-nums"
                  value={cfg.calculators.sellerCalculators.shippingSlabs.local.base500g}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,sellerCalculators:{...c.calculators.sellerCalculators,shippingSlabs:{...c.calculators.sellerCalculators.shippingSlabs,local:{...c.calculators.sellerCalculators.shippingSlabs.local,base500g:Math.max(0,Number(e.target.value)||0)}}}}}))}/>
              </label>
              <label>Regional 500g Base (₹)
                <input type="number" min="0" step="1" disabled={!canEdit} className="tabular-nums"
                  value={cfg.calculators.sellerCalculators.shippingSlabs.regional.base500g}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,sellerCalculators:{...c.calculators.sellerCalculators,shippingSlabs:{...c.calculators.sellerCalculators.shippingSlabs,regional:{...c.calculators.sellerCalculators.shippingSlabs.regional,base500g:Math.max(0,Number(e.target.value)||0)}}}}}))}/>
              </label>
              <label>National 500g Base (₹)
                <input type="number" min="0" step="1" disabled={!canEdit} className="tabular-nums"
                  value={cfg.calculators.sellerCalculators.shippingSlabs.national.base500g}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,sellerCalculators:{...c.calculators.sellerCalculators,shippingSlabs:{...c.calculators.sellerCalculators.shippingSlabs,national:{...c.calculators.sellerCalculators.shippingSlabs.national,base500g:Math.max(0,Number(e.target.value)||0)}}}}}))}/>
              </label>
            </div>

            <h5 className="cc-subhead">3PL ROI Savings Calculator Assumptions</h5>
            <div className="split">
              <label>ZYNTEK Bay Rate (₹/mo)
                <input type="number" min="0" step="100" disabled={!canEdit} className="tabular-nums"
                  value={cfg.calculators.savingsModel.zyntekBayMonthlyInr}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,savingsModel:{...c.calculators.savingsModel,zyntekBayMonthlyInr:Math.max(0,Number(e.target.value)||0)}}}))}/>
              </label>
              <label>Pick &amp; Pack Low Vol (₹/order)
                <input type="number" min="0" step="1" disabled={!canEdit} className="tabular-nums"
                  value={cfg.calculators.savingsModel.zyntekPickPackTierLowInr}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,savingsModel:{...c.calculators.savingsModel,zyntekPickPackTierLowInr:Math.max(0,Number(e.target.value)||0)}}}))}/>
              </label>
              <label>Pick &amp; Pack Mid Vol (₹/order)
                <input type="number" min="0" step="1" disabled={!canEdit} className="tabular-nums"
                  value={cfg.calculators.savingsModel.zyntekPickPackTierMidInr}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,savingsModel:{...c.calculators.savingsModel,zyntekPickPackTierMidInr:Math.max(0,Number(e.target.value)||0)}}}))}/>
              </label>
              <label>Pick &amp; Pack High Vol (₹/order)
                <input type="number" min="0" step="1" disabled={!canEdit} className="tabular-nums"
                  value={cfg.calculators.savingsModel.zyntekPickPackTierHighInr}
                  onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,savingsModel:{...c.calculators.savingsModel,zyntekPickPackTierHighInr:Math.max(0,Number(e.target.value)||0)}}}))}/>
              </label>
            </div>

            <div className="cc-subhead-row">
              <h5 className="cc-subhead">Standard Warehouse Add-On Defaults ({cfg.calculators.standardWarehouseAddons.length})</h5>
              <button type="button" className="button secondary small" disabled={!canEdit}
                onClick={()=>setCfg(c=>({...c,calculators:{...c.calculators,standardWarehouseAddons:[...c.calculators.standardWarehouseAddons,{key:'addon-'+Date.now().toString().slice(-4),title:'New Add-On',price:100}]}}))}>
                <Plus size={13}/> Add Default Add-On
              </button>
            </div>
            <div className="cc-inline-rows">
              {cfg.calculators.standardWarehouseAddons.map((addon,idx)=><div key={addon.key+idx} className="split" style={{alignItems:'end'}}>
                <label>Title<input disabled={!canEdit} value={addon.title} onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,standardWarehouseAddons:c.calculators.standardWarehouseAddons.map((a,i)=>i===idx?{...a,title:e.target.value}:a)}}))}/></label>
                <label>Default Price (₹)<input type="number" min="0" step="5" disabled={!canEdit} className="tabular-nums" value={addon.price} onChange={e=>setCfg(c=>({...c,calculators:{...c.calculators,standardWarehouseAddons:c.calculators.standardWarehouseAddons.map((a,i)=>i===idx?{...a,price:Math.max(0,Number(e.target.value)||0)}:a)}}))}/></label>
                <button type="button" className="button secondary small" disabled={!canEdit} aria-label="Remove add-on"
                  onClick={()=>setCfg(c=>({...c,calculators:{...c.calculators,standardWarehouseAddons:c.calculators.standardWarehouseAddons.filter((_,i)=>i!==idx)}}))}>
                  <Trash2 size={13}/>
                </button>
              </div>)}
            </div>

            <div style={{marginTop:12}}>
              <button type="button" className="button secondary small" disabled={!canEdit}
                onClick={()=>setCfg(c=>({...c,calculators:DEFAULT_SITE_CONFIG.calculators}))}>
                <RotateCcw size={13}/> Reset Calculator Defaults
              </button>
            </div>
          </div>}
        </div>

        {/* Card 5: Marketplace Commission, TCS & Escrow Rules */}
        <div className="ops-card cc-card-form">
          <div className="cc-card-head">
            <h4><Landmark size={15} aria-hidden="true"/> Marketplace Commission, TCS &amp; Escrow</h4>
            <small className="muted">Applies to seller-owned product sales</small>
          </div>
          <div className="split">
            <label>Default Commission (%)
              <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums"
                value={cfg.marketplace.defaultCommissionPct}
                onChange={e=>setCfg(c=>({...c,marketplace:{...c.marketplace,defaultCommissionPct:Math.max(0,Math.min(100,Number(e.target.value)||0))}}))}/>
            </label>
            <label>Commission GST (%)
              <input type="number" min="0" max="100" step="0.5" disabled={!canEdit} className="tabular-nums"
                value={cfg.marketplace.commissionGstPct}
                onChange={e=>setCfg(c=>({...c,marketplace:{...c.marketplace,commissionGstPct:Math.max(0,Math.min(100,Number(e.target.value)||0))}}))}/>
            </label>
            <label>Return Hold Window (Days)
              <input type="number" min="0" max="60" step="1" disabled={!canEdit} className="tabular-nums"
                value={cfg.marketplace.returnHoldDays}
                onChange={e=>setCfg(c=>({...c,marketplace:{...c.marketplace,returnHoldDays:Math.max(0,Math.min(60,Math.round(Number(e.target.value)||0)))}}))}/>
            </label>
            <label>Payout Rail Mode
              <select disabled={!canEdit} value={cfg.marketplace.payoutRailMode}
                onChange={e=>setCfg(c=>({...c,marketplace:{...c.marketplace,payoutRailMode:e.target.value as 'MANUAL_LEDGER'|'RAZORPAY_ROUTE'}}))}>
                <option value="MANUAL_LEDGER">Manual Settlement Ledger (NEFT/UTR)</option>
                <option value="RAZORPAY_ROUTE">Hybrid Razorpay Route + Ledger</option>
              </select>
            </label>
          </div>
          <div className="split" style={{marginTop:10}}>
            <label className="inline-label">
              <input type="checkbox" disabled={!canEdit} checked={cfg.marketplace.tcsEnabled}
                onChange={e=>setCfg(c=>({...c,marketplace:{...c.marketplace,tcsEnabled:e.target.checked}}))}/>
              <span>Deduct Sec. 52 CGST TCS</span>
            </label>
            <label>TCS Rate (%)
              <input type="number" min="0" max="5" step="0.1" disabled={!canEdit||!cfg.marketplace.tcsEnabled} className="tabular-nums"
                value={cfg.marketplace.tcsPct}
                onChange={e=>setCfg(c=>({...c,marketplace:{...c.marketplace,tcsPct:Math.max(0,Math.min(5,Number(e.target.value)||0))}}))}/>
            </label>
          </div>

          <h5 className="cc-subhead">Category Commission Overrides</h5>
          <div className="cc-inline-rows">
            {Object.entries(cfg.marketplace.categoryCommissionOverrides).map(([cat,pct])=>(
              <div key={cat} className="split" style={{alignItems:'end'}}>
                <label>Category<input readOnly value={cat}/></label>
                <label>Commission (%)
                  <input type="number" min="0" max="100" step="0.1" disabled={!canEdit} className="tabular-nums" value={pct}
                    onChange={e=>setCfg(c=>({...c,marketplace:{...c.marketplace,categoryCommissionOverrides:{...c.marketplace.categoryCommissionOverrides,[cat]:Math.max(0,Math.min(100,Number(e.target.value)||0))}}}))}/>
                </label>
                <button type="button" className="button secondary small" disabled={!canEdit} aria-label={`Remove ${cat} override`}
                  onClick={()=>setCfg(c=>{const next={...c.marketplace.categoryCommissionOverrides};delete next[cat];return {...c,marketplace:{...c.marketplace,categoryCommissionOverrides:next}};})}>
                  <Trash2 size={13}/>
                </button>
              </div>
            ))}
            {canEdit&&<div className="split" style={{alignItems:'end'}}>
              <label>New Category Name<input value={newCatName} onChange={e=>setNewCatName(e.target.value)} placeholder="e.g. Packaging Supplies"/></label>
              <label>Rate (%)<input type="number" min="0" max="100" step="0.1" className="tabular-nums" value={newCatRate} onChange={e=>setNewCatRate(e.target.value)}/></label>
              <button type="button" className="button secondary small" disabled={!newCatName.trim()}
                onClick={()=>{
                  const cat=newCatName.trim();
                  const pct=Math.max(0,Math.min(100,Number(newCatRate)||0));
                  setCfg(c=>({...c,marketplace:{...c.marketplace,categoryCommissionOverrides:{...c.marketplace.categoryCommissionOverrides,[cat]:pct}}}));
                  setNewCatName('');
                }}>
                <Plus size={13}/> Add Category Rule
              </button>
            </div>}
          </div>
        </div>
      </div>

      {/* Live Tax Preview Simulator */}
      <aside className="ops-card cc-sim-panel" aria-live="polite">
        <div className="cc-sim-head">
          <h4><Calculator size={14} aria-hidden="true" style={{verticalAlign:'middle',marginRight:6}}/>{preview.label}</h4>
          <p className="muted">Verify exact CGST/SGST vs IGST, shipping thresholds, and deposit math before publishing.</p>
        </div>

        <div className="cc-sim-tabs" role="tablist" aria-label="Simulation scenario">
          {([['product','Product'],['warehouse','Warehouse'],['saas','SaaS'],['marketplace','Seller Split']] as const).map(([id,label])=>(
            <button key={id} type="button" role="tab" aria-selected={simMode===id}
              className={'cc-sim-tab'+(simMode===id?' is-active':'')}
              onClick={()=>setSimMode(id)}>{label}</button>
          ))}
        </div>

        <div className="cc-sim-inputs">
          <label>Sample Taxable Amount (₹)
            <input type="number" min="10" step="100" className="tabular-nums" value={simAmountInr}
              onChange={e=>setSimAmountInr(Math.max(10,Number(e.target.value)||0))}/>
          </label>
          <label className="inline-label">
            <input type="checkbox" checked={simInterState} onChange={e=>setSimInterState(e.target.checked)}/>
            <span>Inter-state buyer (IGST instead of CGST + SGST)</span>
          </label>
          {simMode==='warehouse'&&<label className="inline-label">
            <input type="checkbox" checked={simUseDeposit} onChange={e=>setSimUseDeposit(e.target.checked)}/>
            <span>Apply {cfg.commerce.defaultDepositPercent}% booking deposit</span>
          </label>}
        </div>

        <dl className="cc-sim-breakdown tabular-nums">
          <div><dt>Tax Code</dt><dd>{preview.sacOrHsn}</dd></div>
          <div><dt>Base Subtotal</dt><dd>{inr(preview.basePaise)}</dd></div>
          {simMode==='product'&&<div>
            <dt>Shipping {preview.freeShippingApplied?'(Free threshold met)':''}</dt>
            <dd>{preview.freeShippingApplied?'₹0.00':inr(preview.shippingPaise)}</dd>
          </div>}
          {simMode==='marketplace'&&'split'in preview&&preview.split?(
            <>
              <div><dt>Commission ({(preview.split.commissionRateBps/100).toFixed(1)}%)</dt><dd>-{inr(preview.split.commissionPaise)}</dd></div>
              <div><dt>Commission GST ({cfg.marketplace.commissionGstPct}%)</dt><dd>-{inr(preview.split.commissionGstPaise)}</dd></div>
              {cfg.marketplace.tcsEnabled&&<div><dt>TCS Sec. 52 ({cfg.marketplace.tcsPct}%)</dt><dd>-{inr(preview.split.tcsPaise)}</dd></div>}
              <div className="cc-sim-total">
                <dt>Net Seller Payout</dt>
                <dd>{inr(preview.split.sellerNetPaise)}</dd>
              </div>
            </>
          ):preview.gst.mode==='IGST'?(
            <div><dt>IGST ({preview.gst.ratePct}%)</dt><dd>{inr(preview.gst.igstPaise)}</dd></div>
          ):(
            <>
              <div><dt>CGST ({preview.gst.halfRatePct}%)</dt><dd>{inr(preview.gst.cgstPaise)}</dd></div>
              <div><dt>SGST ({preview.gst.halfRatePct}%)</dt><dd>{inr(preview.gst.sgstPaise)}</dd></div>
            </>
          )}
          {simMode!=='marketplace'&&<div className="cc-sim-total">
            <dt>Grand Total (incl. GST)</dt>
            <dd>{inr(preview.gst.grandTotalPaise)}</dd>
          </div>}
          {simMode==='warehouse'&&simUseDeposit&&cfg.commerce.defaultDepositPercent<100&&(
            <div><dt>Payable Now ({cfg.commerce.defaultDepositPercent}% deposit)</dt><dd>{inr(preview.depositPaise)}</dd></div>
          )}
        </dl>

        <div className="cc-sim-foot">
          <small className="muted">Supplier State Code: <strong className="tabular-nums">{preview.gst.merchantState}</strong> · Buyer State: <strong className="tabular-nums">{preview.gst.customerState}</strong> · Min Order: <strong className="tabular-nums">{rupees(cfg.commerce.minCheckoutAmountInr)}</strong></small>
        </div>
      </aside>
    </div>
  </section>;
}
