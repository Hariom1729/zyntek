'use client';

import {useEffect,useId,useMemo,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {Box,Check,Layers,RotateCw,ShoppingBag} from 'lucide-react';
import {
  calculatePalletStack,
  CARTON_PRESETS,
  parseCartonDimensionsFromSpec,
  STANDARD_PALLET_MM,
  type PalletStackResult,
} from '@/lib/pallet-stacking';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {pushToast} from './toast-provider';

const PalletStackCanvas=dynamic(
  ()=>import('./pallet-previewer-3d').then(m=>m.PalletStackCanvas),
  {
    ssr:false,
    loading:()=><div className="sf-pallet-canvas-shell" style={{minHeight:280}} aria-busy="true" role="status">
      <div className="sf-pallet-canvas skeleton-shimmer" style={{minHeight:280}}/>
      <span className="sr-only">Loading 3D pallet preview…</span>
    </div>,
  },
);

export type CrossSellProduct={
  key:string;
  title:string;
  category?:string;
  priceInr:number|null;
  imageSrc?:string;
  imageAlt?:string;
};

export function PalletPreviewer({
  initialSpec,
  productTitle,
  crossSellProducts=[],
}: {
  initialSpec?:string;
  productTitle?:string;
  crossSellProducts?:readonly CrossSellProduct[];
}) {
  const detected=useMemo(()=>parseCartonDimensionsFromSpec(initialSpec),[initialSpec]);
  const [lengthMm,setLengthMm]=useState(detected?.lengthMm??CARTON_PRESETS[0].lengthMm);
  const [widthMm,setWidthMm]=useState(detected?.widthMm??CARTON_PRESETS[0].widthMm);
  const [heightMm,setHeightMm]=useState(detected?.heightMm??CARTON_PRESETS[0].heightMm);
  const [maxStackHeightMm,setMaxStackHeightMm]=useState<number>(STANDARD_PALLET_MM.defaultMaxStackHeight);
  const [addedKey,setAddedKey]=useState('');
  const [stageVisible,setStageVisible]=useState(false);
  const stageRef=useRef<HTMLDivElement>(null);
  const headingId=useId();

  useEffect(()=>{
    const el=stageRef.current;
    if(!el||stageVisible)return;
    if(typeof IntersectionObserver==='undefined'){setStageVisible(true);return;}
    const obs=new IntersectionObserver(([entry])=>{
      if(entry?.isIntersecting){setStageVisible(true);obs.disconnect();}
    },{rootMargin:'220px'});
    obs.observe(el);
    return()=>obs.disconnect();
  },[stageVisible]);

  const stack=useMemo(()=>calculatePalletStack({
    boxLengthMm:lengthMm,
    boxWidthMm:widthMm,
    boxHeightMm:heightMm,
    maxStackHeightMm,
  }),[lengthMm,widthMm,heightMm,maxStackHeightMm]);

  function addPackagingToCart(item:CrossSellProduct) {
    try {
      const parsed=JSON.parse(localStorage.getItem('zyntekCart')??'[]');
      const cart:Array<{product:string;quantity:number}>=Array.isArray(parsed)?parsed:[];
      const existing=cart.find(row=>row.product===item.key);
      if(existing)existing.quantity+=1;
      else cart.push({product:item.key,quantity:1});
      localStorage.setItem('zyntekCart',JSON.stringify(cart));
      window.dispatchEvent(new CustomEvent('zyntek-cart-updated'));
      setAddedKey(item.key);
      pushToast({title:'Added to cart',description:`${item.title} queued for checkout.`});
    } catch { /* ignore storage restrictions */ }
  }

  return <section className="sf-pallet-section" aria-labelledby={headingId}>
    <div className="sf-section-head">
      <div>
        <h2 id={headingId}>{productTitle?`Pallet Fit & Stacking Preview · ${productTitle}`:'Interactive 3D Pallet & Carton Stacking Previewer'}</h2>
        <p className="sf-lead">Automatically compares 0° vs 90° carton orientation on a standard 1200 × 1000 mm warehouse pallet up to your configured stack height.</p>
      </div>
    </div>

    <div className="sf-pallet-grid">
      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-pallet-controls">
        <div className="sf-pallet-presets">
          <span>Carton Presets</span>
          <div className="sf-pallet-preset-row">
            {CARTON_PRESETS.map(preset=>(
              <button
                key={preset.id}
                type="button"
                className="sf-chip-btn"
                onClick={()=>{
                  setLengthMm(preset.lengthMm);
                  setWidthMm(preset.widthMm);
                  setHeightMm(preset.heightMm);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="sf-pallet-inputs tabular-nums">
          <label>
            Length (mm)
            <input type="number" min={50} max={2000} value={lengthMm} onChange={e=>setLengthMm(Number(e.target.value)||100)}/>
          </label>
          <label>
            Width (mm)
            <input type="number" min={50} max={2000} value={widthMm} onChange={e=>setWidthMm(Number(e.target.value)||100)}/>
          </label>
          <label>
            Height (mm)
            <input type="number" min={40} max={1800} value={heightMm} onChange={e=>setHeightMm(Number(e.target.value)||100)}/>
          </label>
          <label>
            Max Stack Height (mm)
            <input type="number" min={300} max={2400} step={50} value={maxStackHeightMm} onChange={e=>setMaxStackHeightMm(Number(e.target.value)||1500)}/>
          </label>
        </div>

        <dl className="sf-pallet-metrics tabular-nums">
          <div>
            <dt><RotateCw size={13}/> Optimal Rotation</dt>
            <dd>{stack.orientationDeg}° ({stack.cols} × {stack.rows})</dd>
          </div>
          <div>
            <dt><Layers size={13}/> Units / Layer</dt>
            <dd>{stack.unitsPerLayer} boxes</dd>
          </div>
          <div>
            <dt>Max Layers</dt>
            <dd>{stack.maxLayers} tiers</dd>
          </div>
          <div>
            <dt>Total Units / Pallet</dt>
            <dd><strong>{stack.totalUnits}</strong></dd>
          </div>
          <div>
            <dt>Deck Utilization</dt>
            <dd>{stack.surfaceUtilizationPct}%</dd>
          </div>
          <div>
            <dt>Total Stack Height</dt>
            <dd>{stack.totalHeightWithPalletMm} mm</dd>
          </div>
        </dl>

        <div className="actions">
          <Link href="/warehouse-booking" className="button small">
            Book Pallet Space at This Spec
          </Link>
        </div>
      </AnimatedCard>

      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-pallet-stage-card">
        <div ref={stageRef} style={{minHeight:280}}>
          {stageVisible?<PalletStackCanvas result={stack}/>:<div className="sf-pallet-canvas-shell" style={{minHeight:280}}><div className="sf-pallet-canvas skeleton-shimmer" style={{minHeight:280}}/></div>}
        </div>
      </AnimatedCard>
    </div>

    {crossSellProducts.length>0&&(
      <div className="sf-cross-sell">
        <div className="sf-cross-sell-head">
          <strong>Compatible Packaging &amp; Barcoding Supplies</strong>
          <Link href="/products" className="text-link">View full catalogue</Link>
        </div>
        <AnimatedCardGrid className="sf-cross-sell-grid" disableParallax>
          {crossSellProducts.slice(0,4).map(item=>(
            <AnimatedCard key={item.key} as="div" className="sf-cross-sell-card" disableParallax>
              {item.imageSrc&&<img src={item.imageSrc} alt={item.imageAlt||item.title} loading="lazy"/>}
              <div className="sf-cross-sell-copy">
                <small>{item.category||'Packaging'}</small>
                <Link href={'/products/'+item.key}><strong>{item.title}</strong></Link>
                {item.priceInr!=null&&(
                  <span className="tabular-nums">
                    {new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(item.priceInr)}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="button secondary small"
                onClick={()=>addPackagingToCart(item)}
              >
                {addedKey===item.key?<><Check size={14}/> Added</>:<><ShoppingBag size={14}/> Add to Cart</>}
              </button>
            </AnimatedCard>
          ))}
        </AnimatedCardGrid>
      </div>
    )}
  </section>;
}
