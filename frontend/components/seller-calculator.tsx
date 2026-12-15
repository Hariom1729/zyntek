'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {m} from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Check,
  ChevronDown,
  Copy,
  Globe2,
  Package,
  RotateCcw,
  Search,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Warehouse,
  Zap,
} from 'lucide-react';
import {
  buildBreakdownCopyText,
  calculatePlatformProfit,
  CALCULATOR_GROUPS,
  CALCULATOR_PLATFORMS,
  CATEGORY_FEE_TABLE,
  computeMarketplaceShippingFee,
  formatCalculatorMoney,
  formatCalculatorPct,
  getCategoryCommissionForPlatform,
  getPlatformsByGroup,
  searchCategories,
  type CalculatorGroupId,
  type CalculatorPlatformConfig,
  type CategoryFeeEntry,
  type ShippingTier,
} from '@ml/analytics/seller-calculators';
import {useSafeReducedMotion} from './motion-primitives';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {pushToast} from './toast-provider';
import {FreeAuditTriggerButton} from './free-audit-modal';
import {mapPlatformSlugToAuditMarketplace} from '@shared/free-audit-constants';

function groupIcon(group:CalculatorGroupId) {
  if(group==='quick-commerce')return Zap;
  if(group==='global-uae')return Globe2;
  return ShoppingBag;
}

function parseNumericInput(raw:string):number {
  const cleaned=raw.replace(/[^0-9.]/g,'');
  if(!cleaned)return 0;
  const num=Number.parseFloat(cleaned);
  return Number.isFinite(num)&&num>=0?num:0;
}

export function SellerCalculatorsHub({
  platforms=CALCULATOR_PLATFORMS,
  categories=CATEGORY_FEE_TABLE,
}:{
  platforms?:readonly CalculatorPlatformConfig[];
  categories?:readonly CategoryFeeEntry[];
}={}) {
  const [activeGroup,setActiveGroup]=useState<'all'|CalculatorGroupId>('all');
  const [query,setQuery]=useState('');
  const [catQuery,setCatQuery]=useState('');
  const reduce=useSafeReducedMotion();

  const filteredPlatforms=useMemo(()=>{
    const q=query.trim().toLowerCase();
    return platforms.filter(p=>{
      if(activeGroup!=='all'&&p.group!==activeGroup)return false;
      if(!q)return true;
      return (
        p.name.toLowerCase().includes(q)
        ||p.shortName.toLowerCase().includes(q)
        ||p.tagline.toLowerCase().includes(q)
        ||p.currency.toLowerCase().includes(q)
        ||p.feeHighlights.some(h=>h.toLowerCase().includes(q))
      );
    });
  },[platforms,activeGroup,query]);

  const filteredCategories=useMemo(()=>{
    const q=catQuery.trim().toLowerCase();
    if(!q)return categories;
    return categories.filter(c=>c.name.toLowerCase().includes(q)||c.segment.toLowerCase().includes(q)||c.id.includes(q));
  },[categories,catQuery]);

  const tabs:Array<{id:'all'|CalculatorGroupId;label:string;count:number}>=[
    {id:'all',label:'All Platforms',count:platforms.length},
    ...CALCULATOR_GROUPS.map(g=>({
      id:g.id,
      label:g.label,
      count:platforms.filter(p=>p.group===g.id).length,
    })),
  ];

  return <div className="calc-hub-stack">
    {/* Filter & Search Bar */}
    <div className="panel calc-hub-toolbar">
      <div className="calc-group-tabs" role="tablist" aria-label="Calculator platform groups">
        {tabs.map(tab=>{
          const active=activeGroup===tab.id;
          return <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={'calc-group-tab'+(active?' is-active':'')}
            onClick={()=>setActiveGroup(tab.id)}
          >
            {active&&!reduce&&<m.span layoutId="calc-hub-tab-pill" className="calc-tab-pill" transition={{type:'spring',stiffness:460,damping:34}}/>}
            <span className="calc-tab-label">{tab.label} <em className="tabular-nums">{tab.count}</em></span>
          </button>;
        })}
      </div>

      <label className="calc-search-box">
        <Search size={16} aria-hidden="true"/>
        <input
          type="search"
          value={query}
          onChange={e=>setQuery(e.target.value)}
          placeholder="Search platform (Amazon, Blinkit, Noon, GST, AED)…"
          aria-label="Search seller calculators"
        />
      </label>
    </div>

    {/* Platform Cards */}
    {filteredPlatforms.length>0?<AnimatedCardGrid key={`${activeGroup}-${query}`} className="calc-platform-grid" disableParallax>
      {filteredPlatforms.map(platform=>{
        const Icon=groupIcon(platform.group);
        const groupLabel=CALCULATOR_GROUPS.find(g=>g.id===platform.group)?.label??'';
        return <AnimatedCard key={platform.slug} as="div" interactive={false} disableParallax className="calc-card-slot">
          <Link href={`/calculators/${platform.slug}`} className="panel layer-interactive calc-platform-card">
            <div className="calc-platform-card-head">
              <span className="calc-platform-icon" aria-hidden="true"><Icon size={18}/></span>
              <small className="card-meta-inline tabular-nums">
                {platform.currency} · {platform.defaultTaxRatePct}% {platform.currency==='AED'?'VAT':'GST'}
              </small>
            </div>
            <div className="calc-platform-card-body">
              {activeGroup==='all'&&<small className="card-meta-inline">{groupLabel}</small>}
              <h3>{platform.name} Calculator</h3>
              <p>{platform.tagline}</p>
            </div>
            <ul className="calc-highlight-list">
              {platform.feeHighlights.slice(0,3).map(h=><li key={h}>{h}</li>)}
            </ul>
            <span className="text-link calc-card-cta">
              Open calculator <ArrowUpRight size={15}/>
            </span>
          </Link>
        </AnimatedCard>;
      })}
    </AnimatedCardGrid>:<div className="panel calc-empty-state">
      <Calculator size={24}/>
      <h3>No calculators match &ldquo;{query}&rdquo;</h3>
      <p className="muted">Try searching for Amazon, Flipkart, Meesho, Blinkit, Zepto, Instamart, or Noon.</p>
      <button type="button" className="button secondary small" onClick={()=>{setQuery('');setActiveGroup('all');}}>
        Show all 11 calculators
      </button>
    </div>}

    {/* Contextual ZYNTEK Warehouse CTA Banner */}
    <div className="panel calc-cta-banner">
      <div className="calc-cta-copy">
        <h2>Lower your storage &amp; fulfillment fees with ZYNTEK Warehouses</h2>
        <p className="muted">Stage inventory closer to regional marketplaces and quick-commerce dark stores to cut National shipping slabs and dark-store aging fees.</p>
      </div>
      <Link href="/warehouse-booking" className="button calc-cta-btn">
        <Warehouse size={16}/> Explore Live Warehouse Slots <ArrowRight size={16}/>
      </Link>
    </div>

    {/* Searchable 42-Category Reference Commission Table */}
    <section className="panel calc-cat-directory" aria-labelledby="calc-cat-directory-title">
      <div className="calc-cat-directory-head">
        <div>
          <h2 id="calc-cat-directory-title">Search {CATEGORY_FEE_TABLE.length} Product Category Commission Rates</h2>
          <p className="muted">Indicative commission percentages auto-filled inside each platform calculator (editable on every screen).</p>
        </div>
        <label className="calc-search-box calc-cat-search">
          <Search size={15} aria-hidden="true"/>
          <input
            type="search"
            value={catQuery}
            onChange={e=>setCatQuery(e.target.value)}
            placeholder="Filter 42 categories (e.g. Apparel, Snacks, Skincare)…"
            aria-label="Filter product categories"
          />
        </label>
      </div>
      <div className="calc-table-scroll">
        <table className="calc-ref-table tabular-nums">
          <thead>
            <tr>
              <th>Category</th>
              <th>Segment</th>
              <th>Amazon / Flipkart</th>
              <th>Quick Commerce</th>
              <th>UAE (Amazon.ae / Noon)</th>
            </tr>
          </thead>
          <tbody>
            {filteredCategories.slice(0,16).map(cat=><tr key={cat.id}>
              <td><strong>{cat.name}</strong></td>
              <td className="muted">{cat.segment}</td>
              <td>{cat.indianCommissionPct}%</td>
              <td>{cat.quickCommerceCommissionPct}%</td>
              <td>{cat.uaeCommissionPct}%</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {filteredCategories.length>16&&<p className="muted calc-table-note tabular-nums">
        Showing 16 of {filteredCategories.length} categories — type above to filter all {CATEGORY_FEE_TABLE.length} categories or pick any category directly inside a platform calculator.
      </p>}
    </section>
  </div>;
}

export function SellerPlatformCalculator({
  platform,
  categories=CATEGORY_FEE_TABLE,
}:{
  platform:CalculatorPlatformConfig;
  categories?:readonly CategoryFeeEntry[];
}) {
  const d=platform.defaults;
  const [categoryId,setCategoryId]=useState<string>(d.categoryId);
  const [catSearch,setCatSearch]=useState('');
  const [catOpen,setCatOpen]=useState(false);

  const [sellingPrice,setSellingPrice]=useState<string>(String(d.sellingPrice));
  const [sourcingCost,setSourcingCost]=useState<string>(String(d.sourcingCost));
  const [commissionPct,setCommissionPct]=useState<string>(String(d.commissionPct));
  const [closingFee,setClosingFee]=useState<string>(String(d.closingFee));
  const [shippingTier,setShippingTier]=useState<ShippingTier>(d.shippingTier);
  const [weightGrams,setWeightGrams]=useState<string>(String(d.weightGrams));
  const [packagingStorageCost,setPackagingStorageCost]=useState<string>(String(d.packagingStorageCost));
  const [inwardingFee,setInwardingFee]=useState<string>(String(d.inwardingFee));
  const [storageFee,setStorageFee]=useState<string>(String(d.storageFee));
  const [fulfillmentFee,setFulfillmentFee]=useState<string>(String(d.fulfillmentFee));
  const [taxRatePct,setTaxRatePct]=useState<string>(String(d.taxRatePct));
  const [copied,setCopied]=useState(false);

  const comboRef=useRef<HTMLDivElement>(null);

  useEffect(()=>{
    if(!catOpen)return;
    const onOutside=(e:MouseEvent)=>{
      if(comboRef.current&&!comboRef.current.contains(e.target as Node))setCatOpen(false);
    };
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape')setCatOpen(false);
    };
    document.addEventListener('mousedown',onOutside);
    window.addEventListener('keydown',onKey);
    return ()=>{
      document.removeEventListener('mousedown',onOutside);
      window.removeEventListener('keydown',onKey);
    };
  },[catOpen]);

  const selectedCategory=useMemo(
    ()=>categories.find(c=>c.id===categoryId)??categories[0],
    [categories,categoryId],
  );

  const matchingCategories=useMemo(()=>{
    const q=catSearch.trim().toLowerCase();
    if(!q)return categories;
    return categories.filter(c=>c.name.toLowerCase().includes(q)||c.segment.toLowerCase().includes(q)||c.id.includes(q));
  },[categories,catSearch]);

  const handleSelectCategory=(id:string)=>{
    setCategoryId(id);
    const cat=categories.find(c=>c.id===id);
    const rate=cat
      ?(platform.slug==='meesho'?0
        :platform.slug==='ebay'?cat.ebayCommissionPct
        :platform.slug==='etsy'?cat.etsyCommissionPct
        :(platform.slug==='blinkit'||platform.slug==='zepto'||platform.slug==='swiggy-instamart')?cat.quickCommerceCommissionPct
        :(platform.slug==='amazon-uae'||platform.slug==='noon-uae')?cat.uaeCommissionPct
        :platform.slug==='jiomart'?Number(Math.max(4,cat.indianCommissionPct-2).toFixed(2))
        :cat.indianCommissionPct)
      :getCategoryCommissionForPlatform(id,platform.slug);
    setCommissionPct(String(rate));
    setCatOpen(false);
    setCatSearch('');
  };

  const resetDefaults=()=>{
    setCategoryId(d.categoryId);
    setCatSearch('');
    setSellingPrice(String(d.sellingPrice));
    setSourcingCost(String(d.sourcingCost));
    setCommissionPct(String(d.commissionPct));
    setClosingFee(String(d.closingFee));
    setShippingTier(d.shippingTier);
    setWeightGrams(String(d.weightGrams));
    setPackagingStorageCost(String(d.packagingStorageCost));
    setInwardingFee(String(d.inwardingFee));
    setStorageFee(String(d.storageFee));
    setFulfillmentFee(String(d.fulfillmentFee));
    setTaxRatePct(String(d.taxRatePct));
    pushToast({
      title:'Calculator reset',
      description:`Restored default ${platform.name} inputs.`,
      tone:'default',
      durationMs:2800,
    });
  };

  const result=useMemo(()=>calculatePlatformProfit(platform.slug,{
    sellingPrice:parseNumericInput(sellingPrice),
    sourcingCost:parseNumericInput(sourcingCost),
    commissionPct:parseNumericInput(commissionPct),
    closingFee:parseNumericInput(closingFee),
    shippingTier,
    weightGrams:parseNumericInput(weightGrams),
    packagingStorageCost:parseNumericInput(packagingStorageCost),
    inwardingFee:parseNumericInput(inwardingFee),
    storageFee:parseNumericInput(storageFee),
    fulfillmentFee:parseNumericInput(fulfillmentFee),
    taxRatePct:parseNumericInput(taxRatePct),
  }),[
    platform.slug,
    sellingPrice,
    sourcingCost,
    commissionPct,
    closingFee,
    shippingTier,
    weightGrams,
    packagingStorageCost,
    inwardingFee,
    storageFee,
    fulfillmentFee,
    taxRatePct,
  ]);

  const copyBreakdown=async()=>{
    const text=buildBreakdownCopyText(platform,result,selectedCategory.name);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      pushToast({
        title:'Breakdown copied',
        description:`${platform.name} profit & fee summary copied to clipboard.`,
        tone:'success',
        durationMs:3200,
      });
      window.setTimeout(()=>setCopied(false),2400);
    } catch {
      pushToast({
        title:'Could not copy automatically',
        description:'Clipboard access was blocked by the browser.',
        tone:'error',
      });
    }
  };

  const siblings=useMemo(()=>getPlatformsByGroup(platform.group),[platform.group]);
  const fmt=(v:number)=>formatCalculatorMoney(v,platform.currency);
  const weightNum=parseNumericInput(weightGrams);

  return <div className="calc-page-stack">
    {/* Sibling Platform Quick Switcher */}
    <div className="calc-switcher-bar" aria-label="Switch platform calculator">
      <Link href="/calculators" className="calc-switcher-pill">All Calculators</Link>
      {siblings.map(p=><Link
        key={p.slug}
        href={`/calculators/${p.slug}`}
        className={'calc-switcher-pill'+(p.slug===platform.slug?' is-active':'')}
        aria-current={p.slug===platform.slug?'page':undefined}
      >
        {p.shortName}
      </Link>)}
    </div>

    {/* Main 2-Column Calculator Workspace */}
    <div className="calc-workspace-grid">
      {/* Left: Inputs Panel */}
      <section className="panel calc-inputs-panel" aria-label={`${platform.name} fee inputs`}>
        <div className="calc-panel-head">
          <div>
            <h2>Pricing &amp; Fee Inputs</h2>
            <p className="muted">Every figure recalculates live as you type.</p>
          </div>
          <button type="button" className="button secondary small" onClick={resetDefaults}>
            <RotateCcw size={14}/> Reset Defaults
          </button>
        </div>

        {/* Searchable 42-Category Picker */}
        <div className="calc-field-block" ref={comboRef}>
          <span className="calc-field-label">Product Category <small className="muted">({CATEGORY_FEE_TABLE.length} presets · auto-fills commission)</small></span>
          <div className="calc-cat-picker">
            <button
              type="button"
              className="calc-cat-trigger"
              aria-expanded={catOpen}
              aria-haspopup="listbox"
              onClick={()=>setCatOpen(o=>!o)}
            >
              <span>
                <strong>{selectedCategory.name}</strong>
                <small className="muted"> · {selectedCategory.segment}</small>
              </span>
              <ChevronDown size={16} aria-hidden="true"/>
            </button>
            {catOpen&&<div className="calc-cat-popover">
              <label className="calc-cat-search-inner">
                <Search size={14} aria-hidden="true"/>
                <input
                  type="search"
                  autoFocus
                  value={catSearch}
                  onChange={e=>setCatSearch(e.target.value)}
                  placeholder="Type category or segment…"
                  aria-label="Search product category"
                />
              </label>
              <ul className="calc-cat-list" role="listbox" aria-label="Product categories">
                {matchingCategories.map(cat=>{
                  const rate=getCategoryCommissionForPlatform(cat.id,platform.slug);
                  const active=cat.id===categoryId;
                  return <li key={cat.id} role="option" aria-selected={active}>
                    <button type="button" className={'calc-cat-option'+(active?' is-selected':'')} onClick={()=>handleSelectCategory(cat.id)}>
                      <span>
                        <strong>{cat.name}</strong>
                        <small>{cat.segment}</small>
                      </span>
                      <em className="tabular-nums">{rate}%</em>
                    </button>
                  </li>;
                })}
                {matchingCategories.length===0&&<li className="calc-cat-empty muted">No matching categories. Edit Commission % directly below.</li>}
              </ul>
            </div>}
          </div>
        </div>

        {/* Primary Price & Sourcing Row */}
        <div className="calc-two-col">
          <label className="calc-input-group">
            <span>Selling Price ({platform.currency})</span>
            <div className="calc-num-wrap">
              <span className="calc-unit-prefix">{platform.currencySymbol.trim()}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                className="tabular-nums"
                value={sellingPrice}
                onChange={e=>setSellingPrice(e.target.value)}
              />
            </div>
          </label>
          <label className="calc-input-group">
            <span>Product Sourcing Cost ({platform.currency})</span>
            <div className="calc-num-wrap">
              <span className="calc-unit-prefix">{platform.currencySymbol.trim()}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                className="tabular-nums"
                value={sourcingCost}
                onChange={e=>setSourcingCost(e.target.value)}
              />
            </div>
          </label>
        </div>

        {/* Commission & Tax Row */}
        <div className="calc-two-col">
          <label className="calc-input-group">
            <span>{platform.commissionLabel}</span>
            <div className="calc-num-wrap">
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                inputMode="decimal"
                className="tabular-nums"
                value={commissionPct}
                onChange={e=>setCommissionPct(e.target.value)}
              />
              <span className="calc-unit-suffix">%</span>
            </div>
          </label>
          <label className="calc-input-group">
            <span>{platform.taxLabel} (%)</span>
            <div className="calc-num-wrap">
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                inputMode="decimal"
                className="tabular-nums"
                value={taxRatePct}
                onChange={e=>setTaxRatePct(e.target.value)}
              />
              <span className="calc-unit-suffix">%</span>
            </div>
          </label>
        </div>

        {/* Group-Specific Operational Fee Inputs */}
        {platform.group==='quick-commerce'&&<div className="calc-three-col">
          <label className="calc-input-group">
            <span>Inwarding Fee ({platform.currency})</span>
            <div className="calc-num-wrap">
              <span className="calc-unit-prefix">{platform.currencySymbol.trim()}</span>
              <input type="number" min="0" step="0.5" inputMode="decimal" className="tabular-nums" value={inwardingFee} onChange={e=>setInwardingFee(e.target.value)}/>
            </div>
          </label>
          <label className="calc-input-group">
            <span>Storage Fee ({platform.currency})</span>
            <div className="calc-num-wrap">
              <span className="calc-unit-prefix">{platform.currencySymbol.trim()}</span>
              <input type="number" min="0" step="0.5" inputMode="decimal" className="tabular-nums" value={storageFee} onChange={e=>setStorageFee(e.target.value)}/>
            </div>
          </label>
          <label className="calc-input-group">
            <span>Fulfillment Fee ({platform.currency})</span>
            <div className="calc-num-wrap">
              <span className="calc-unit-prefix">{platform.currencySymbol.trim()}</span>
              <input type="number" min="0" step="0.5" inputMode="decimal" className="tabular-nums" value={fulfillmentFee} onChange={e=>setFulfillmentFee(e.target.value)}/>
            </div>
          </label>
        </div>}

        {platform.group==='global-uae'&&<div className="calc-two-col">
          <label className="calc-input-group">
            <span>Fulfillment Fee ({platform.currency})</span>
            <div className="calc-num-wrap">
              <span className="calc-unit-prefix">AED</span>
              <input type="number" min="0" step="0.25" inputMode="decimal" className="tabular-nums" value={fulfillmentFee} onChange={e=>setFulfillmentFee(e.target.value)}/>
            </div>
          </label>
          <label className="calc-input-group">
            <span>Storage Fee ({platform.currency})</span>
            <div className="calc-num-wrap">
              <span className="calc-unit-prefix">AED</span>
              <input type="number" min="0" step="0.25" inputMode="decimal" className="tabular-nums" value={storageFee} onChange={e=>setStorageFee(e.target.value)}/>
            </div>
          </label>
        </div>}

        {platform.group==='indian-ecommerce'&&<>
          <div className="calc-two-col">
            <label className="calc-input-group">
              <span>Closing / Fixed Fee ({platform.currency})</span>
              <div className="calc-num-wrap">
                <span className="calc-unit-prefix">₹</span>
                <input type="number" min="0" step="1" inputMode="decimal" className="tabular-nums" value={closingFee} onChange={e=>setClosingFee(e.target.value)}/>
              </div>
            </label>
            <label className="calc-input-group">
              <span>Packaging / Storage Cost ({platform.currency})</span>
              <div className="calc-num-wrap">
                <span className="calc-unit-prefix">₹</span>
                <input type="number" min="0" step="1" inputMode="decimal" className="tabular-nums" value={packagingStorageCost} onChange={e=>setPackagingStorageCost(e.target.value)}/>
              </div>
            </label>
          </div>

          <div className="calc-shipping-box">
            <div className="calc-shipping-head">
              <span className="calc-field-label"><Package size={14}/> Shipping Tier &amp; Weight</span>
              <strong className="tabular-nums">{fmt(computeMarketplaceShippingFee(platform,shippingTier,weightNum))}</strong>
            </div>
            <div className="calc-shipping-controls">
              <div className="calc-tier-group" role="radiogroup" aria-label="Shipping tier">
                {(['local','regional','national'] as const).map(tier=><button
                  key={tier}
                  type="button"
                  role="radio"
                  aria-checked={shippingTier===tier}
                  className={'calc-tier-btn'+(shippingTier===tier?' is-active':'')}
                  onClick={()=>setShippingTier(tier)}
                >
                  {tier.charAt(0).toUpperCase()+tier.slice(1)}
                </button>)}
              </div>
              <label className="calc-num-wrap calc-weight-input">
                <input
                  type="number"
                  min="50"
                  step="50"
                  inputMode="numeric"
                  aria-label="Shipment weight in grams"
                  className="tabular-nums"
                  value={weightGrams}
                  onChange={e=>setWeightGrams(e.target.value)}
                />
                <span className="calc-unit-suffix">grams</span>
              </label>
            </div>
          </div>
        </>}
      </section>

      {/* Right: Sticky Live Breakdown Panel */}
      <aside className="panel calc-results-panel" aria-live="polite" aria-label="Live profit and fee summary">
        <div className="calc-panel-head">
          <div>
            <h2>{platform.name} Breakdown</h2>
          </div>
          <button type="button" className="button secondary small" onClick={()=>void copyBreakdown()}>
            {copied?<><Check size={14}/> Copied</>:<><Copy size={14}/> Copy Breakdown</>}
          </button>
        </div>

        {/* 4 Core KPI Tiles */}
        <div className="calc-kpi-grid tabular-nums">
          <div className="calc-kpi-card">
            <span>Estimated Payout</span>
            <strong>{fmt(result.estimatedPayout)}</strong>
            <small>Selling Price − Total Fees</small>
          </div>
          <div className={'calc-kpi-card '+(result.isLoss?'is-loss':'is-profit')}>
            <span>Net Profit {result.isLoss?'(Loss)':''}</span>
            <strong>
              {result.isLoss?<TrendingDown size={17} aria-hidden="true"/>:<TrendingUp size={17} aria-hidden="true"/>}
              {fmt(result.netProfit)}
            </strong>
            <small>After fees &amp; product cost</small>
          </div>
          <div className="calc-kpi-card">
            <span>Profit Margin</span>
            <strong>{formatCalculatorPct(result.profitMarginPct)}</strong>
            <small>Net Profit ÷ Selling Price</small>
          </div>
          <div className="calc-kpi-card">
            <span>Return on Investment</span>
            <strong>{formatCalculatorPct(result.roiPct)}</strong>
            <small>Net Profit ÷ Total Cost</small>
          </div>
        </div>

        {/* Itemized Fee Table */}
        <div className="calc-breakdown-list tabular-nums">
          <div className="calc-breakdown-row is-header">
            <span>Selling Price</span>
            <strong>{fmt(result.sellingPrice)}</strong>
          </div>
          {result.lines.map(line=><div key={line.key} className={'calc-breakdown-row is-'+line.kind}>
            <div>
              <span>{line.label}</span>
              <small>{line.hint}</small>
            </div>
            <strong>−{fmt(line.amount)}</strong>
          </div>)}
          <div className="calc-breakdown-row is-total">
            <div>
              <span>Total Platform Fees</span>
              <small>Includes {result.taxRatePct}% {platform.currency==='AED'?'VAT':'GST'} on fees</small>
            </div>
            <strong>{fmt(result.totalFees)}</strong>
          </div>
          <div className="calc-breakeven-note">
            <span>Break-even selling price:</span>
            <strong>{fmt(result.breakEvenPrice)}</strong>
          </div>
        </div>

        {/* Contextual ZYNTEK Warehouse CTA */}
        <div className="calc-zyntek-cta-card">
          <p>Want to shrink shipping zones and dark-store storage overhead?</p>
          <Link href="/warehouse-booking" className="button calc-zyntek-cta-link">
            Lower your storage &amp; fulfillment fees with ZYNTEK Warehouses <ArrowRight size={16}/>
          </Link>
          <FreeAuditTriggerButton
            className="button secondary small calc-zyntek-cta-link"
            options={{
              marketplaces:mapPlatformSlugToAuditMarketplace(platform.slug)?[mapPlatformSlugToAuditMarketplace(platform.slug)!]:['Amazon'],
              auditType:'Fee & Settlement Reconciliation Audit',
              heading:`Free 48-Hour ${platform.name} Fee & Margin Audit`,
              sourcePage:`/calculators/${platform.slug}`,
            }}
          >
            Get Free 48-Hour {platform.shortName} Account Audit
          </FreeAuditTriggerButton>
        </div>
      </aside>
    </div>

    {/* Formula Guide */}
    <section className="calc-section-block" aria-labelledby="calc-formula-title">
      <div className="calc-section-head">
        <h2 id="calc-formula-title">{platform.name} Fee &amp; Profit Formula Guide</h2>
      </div>
      <AnimatedCardGrid className="calc-formula-grid" disableParallax>
        {platform.formulaSteps.map((step,idx)=><AnimatedCard key={step.label} className="panel calc-formula-card" disableParallax>
          <span className="calc-formula-step tabular-nums">0{idx+1}</span>
          <h3>{step.label}</h3>
          <code className="calc-formula-expr">{step.expression}</code>
          <p className="muted">{step.note}</p>
        </AnimatedCard>)}
      </AnimatedCardGrid>
    </section>

    {/* Platform FAQs */}
    <section className="calc-section-block" aria-labelledby="calc-faq-title">
      <div className="calc-section-head">
        <h2 id="calc-faq-title">{platform.name} Seller Fee Questions</h2>
      </div>
      <div className="faq-list">
        {platform.faqs.map(faq=><details key={faq.question}>
          <summary>{faq.question}<ChevronDown size={18}/></summary>
          <p>{faq.answer}</p>
        </details>)}
      </div>
    </section>
  </div>;
}
