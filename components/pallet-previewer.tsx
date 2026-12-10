'use client';

import {useEffect,useId,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import * as THREE from 'three';
import {Box,Check,Layers,RotateCw,ShoppingBag} from 'lucide-react';
import {
  calculatePalletStack,
  CARTON_PRESETS,
  generateStackedBoxPositions,
  parseCartonDimensionsFromSpec,
  STANDARD_PALLET_MM,
  type PalletStackResult,
} from '@/lib/pallet-stacking';
import {canInitializeWarehouseWebGL,canLoadWarehouseScene} from '@/lib/warehouse-hero-policy';
import {AnimatedCard} from './animated-card';
import {pushToast} from './toast-provider';

export type CrossSellProduct={
  key:string;
  title:string;
  category?:string;
  priceInr:number|null;
  imageSrc?:string;
  imageAlt?:string;
};

function StackingSvgFallback({result}:{result:PalletStackResult}) {
  const {cols,rows,maxLayers,palletMm,boxFootprintMm}=result;
  const padX=24,padY=20,planW=172,planH=144;
  const cellW=(planW/palletMm.length)*boxFootprintMm.length;
  const cellH=(planH/palletMm.width)*boxFootprintMm.width;

  return <div className="sf-pallet-svg-wrap">
    <svg viewBox="0 0 430 190" className="sf-pallet-svg" role="img" aria-label={`2D pallet diagram showing ${result.unitsPerLayer} boxes per layer and ${maxLayers} vertical layers`}>
      <rect x="8" y="8" width="212" height="174" rx="10" className="sf-bp-bg"/>
      <text x="24" y="24" className="sf-bp-text">TOP VIEW ({palletMm.length} × {palletMm.width} mm)</text>
      <rect x={padX} y={padY+12} width={planW} height={planH} rx="4" className="sf-bp-block"/>
      {Array.from({length:rows}).map((_,r)=>Array.from({length:cols}).map((__,c)=>(
        <rect
          key={`t-${r}-${c}`}
          x={padX+2+c*cellW}
          y={padY+14+r*cellH}
          width={Math.max(4,cellW-3)}
          height={Math.max(4,cellH-3)}
          rx="2"
          className="sf-bp-accent-box"
        />
      )))}
      <rect x="230" y="8" width="192" height="174" rx="10" className="sf-bp-bg"/>
      <text x="244" y="24" className="sf-bp-text">SIDE STACK ({maxLayers} LAYERS)</text>
      <rect x="252" y="158" width="148" height="14" rx="2" className="sf-bp-accent"/>
      {Array.from({length:Math.min(maxLayers,9)}).map((_,l)=>{
        const layerH=Math.min(18,118/Math.max(1,Math.min(maxLayers,9)));
        return <rect
          key={`s-${l}`}
          x="262"
          y={156-(l+1)*layerH}
          width="128"
          height={Math.max(4,layerH-2)}
          rx="2"
          className="sf-bp-accent-box"
        />;
      })}
    </svg>
  </div>;
}

function PalletStackCanvas({result}:{result:PalletStackResult}) {
  const hostRef=useRef<HTMLDivElement>(null);
  const [webglReady,setWebglReady]=useState<boolean|null>(null);

  useEffect(()=>{
    if(typeof window==='undefined')return;
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
    const nav=navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string};deviceMemory?:number};
    const allowed=canLoadWarehouseScene({
      reducedMotion:reduced,
      saveData:nav.connection?.saveData,
      connection:nav.connection?.effectiveType,
      memory:nav.deviceMemory,
      cores:nav.hardwareConcurrency,
    });
    if(!allowed){setWebglReady(false);return;}
    const probe=document.createElement('canvas');
    setWebglReady(canInitializeWarehouseWebGL(probe));
  },[]);

  useEffect(()=>{
    if(webglReady!==true)return;
    const container=hostRef.current;
    if(!container)return;

    const scene=new THREE.Scene();
    const camera=new THREE.PerspectiveCamera(42,Math.max(1,container.clientWidth)/Math.max(1,container.clientHeight),0.1,40);

    let renderer:THREE.WebGLRenderer;
    try{
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
    }catch{
      try{
        renderer=new THREE.WebGLRenderer({antialias:false,alpha:true});
      }catch{
        setWebglReady(false);
        return;
      }
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.setSize(container.clientWidth,container.clientHeight);
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    container.innerHTML='';
    container.appendChild(renderer.domElement);

    const ambient=new THREE.AmbientLight(0xffffff,1.15);
    const keyLight=new THREE.DirectionalLight(0xffffff,1.25);
    keyLight.position.set(2.5,3.8,2.6);
    const fillLight=new THREE.DirectionalLight(0xeef2ff,0.55);
    fillLight.position.set(-2.2,1.6,-2.0);
    scene.add(ambient,keyLight,fillLight);

    const group=new THREE.Group();
    scene.add(group);

    // Wooden pallet deck (natural warm wood color preserved in both themes)
    const pLenM=result.palletMm.length*0.001;
    const pWidM=result.palletMm.width*0.001;
    const deckH=result.palletMm.deckHeight*0.001;

    const palletGeo=new THREE.BoxGeometry(pLenM,deckH,pWidM);
    const palletMat=new THREE.MeshStandardMaterial({color:0xc9a370,roughness:0.78});
    const palletMesh=new THREE.Mesh(palletGeo,palletMat);
    palletMesh.position.y=deckH/2;
    group.add(palletMesh);

    const runnerGeo=new THREE.BoxGeometry(pLenM,0.03,pWidM);
    const runnerMat=new THREE.MeshStandardMaterial({color:0x8a6539,roughness:0.86});
    const runnerMesh=new THREE.Mesh(runnerGeo,runnerMat);
    runnerMesh.position.y=0.015;
    group.add(runnerMesh);

    const instances=generateStackedBoxPositions(result,480);
    let boxGeo:THREE.BoxGeometry|null=null;
    let boxMat:THREE.MeshStandardMaterial|null=null;
    let instancedMesh:THREE.InstancedMesh|null=null;

    if(instances.length>0) {
      const bL=result.boxFootprintMm.length*0.001-0.008;
      const bH=result.boxFootprintMm.height*0.001-0.006;
      const bW=result.boxFootprintMm.width*0.001-0.008;
      boxGeo=new THREE.BoxGeometry(Math.max(0.02,bL),Math.max(0.02,bH),Math.max(0.02,bW));
      boxMat=new THREE.MeshStandardMaterial({color:0xd8b48a,roughness:0.68,metalness:0.04});
      const instanced=new THREE.InstancedMesh(boxGeo,boxMat,instances.length);
      instancedMesh=instanced;
      const dummy=new THREE.Object3D();
      const tint=new THREE.Color();
      instances.forEach((pos,idx)=>{
        dummy.position.set(pos.x,pos.y,pos.z);
        dummy.updateMatrix();
        instanced.setMatrixAt(idx,dummy.matrix);
        tint.setHex(pos.layer%2===0?0xd8b48a:0xcba478);
        instanced.setColorAt(idx,tint);
      });
      instanced.instanceMatrix.needsUpdate=true;
      if(instanced.instanceColor)instanced.instanceColor.needsUpdate=true;
      group.add(instanced);
    }

    const totalHm=result.totalHeightWithPalletMm*0.001;
    group.position.y=-Math.min(0.85,totalHm*0.42);

    let yaw=0.68;
    let pitch=0.48;
    let dragging=false;
    let lastX=0;
    let lastY=0;

    const updateCamera=()=>{
      const dist=2.35;
      camera.position.set(
        dist*Math.sin(yaw)*Math.cos(pitch),
        dist*Math.sin(pitch)+0.15,
        dist*Math.cos(yaw)*Math.cos(pitch),
      );
      camera.lookAt(0,0,0);
      renderer.render(scene,camera);
    };
    updateCamera();

    const onPointerDown=(e:PointerEvent)=>{dragging=true;lastX=e.clientX;lastY=e.clientY;};
    const onPointerMove=(e:PointerEvent)=>{
      if(!dragging)return;
      const dx=e.clientX-lastX;
      const dy=e.clientY-lastY;
      lastX=e.clientX;
      lastY=e.clientY;
      yaw-=dx*0.009;
      pitch=Math.max(0.14,Math.min(1.15,pitch+dy*0.007));
      updateCamera();
    };
    const onPointerUp=()=>{dragging=false;};

    const onContextLost=(event:Event)=>{
      event.preventDefault();
      setWebglReady(false);
    };
    const dom=renderer.domElement;
    dom.style.touchAction='none';
    dom.addEventListener('pointerdown',onPointerDown);
    dom.addEventListener('webglcontextlost',onContextLost);
    window.addEventListener('pointermove',onPointerMove);
    window.addEventListener('pointerup',onPointerUp);

    const observer=new ResizeObserver(()=>{
      if(!container)return;
      const w=Math.max(1,container.clientWidth);
      const h=Math.max(1,container.clientHeight);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      renderer.setSize(w,h);
      updateCamera();
    });
    observer.observe(container);

    return ()=>{
      observer.disconnect();
      dom.removeEventListener('pointerdown',onPointerDown);
      dom.removeEventListener('webglcontextlost',onContextLost);
      window.removeEventListener('pointermove',onPointerMove);
      window.removeEventListener('pointerup',onPointerUp);
      instancedMesh?.dispose();
      palletGeo.dispose();
      palletMat.dispose();
      runnerGeo.dispose();
      runnerMat.dispose();
      boxGeo?.dispose();
      boxMat?.dispose();
      renderer.dispose();
      container.innerHTML='';
    };
  },[webglReady,result]);

  if(webglReady===false) {
    return <StackingSvgFallback result={result}/>;
  }

  return <div className="sf-pallet-canvas-shell">
    <div ref={hostRef} className="sf-pallet-canvas" aria-label="Interactive 3D pallet carton stack preview"/>
    <span className="sf-pallet-drag-hint">Drag to inspect 3D stack ({result.orientationDeg}° optimal fit)</span>
  </div>;
}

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
  const headingId=useId();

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
        <span className="kicker"><Box size={13} aria-hidden="true"/> Pallet Load Simulator</span>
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
        <PalletStackCanvas result={stack}/>
      </AnimatedCard>
    </div>

    {crossSellProducts.length>0&&(
      <div className="sf-cross-sell">
        <div className="sf-cross-sell-head">
          <strong>Compatible Packaging &amp; Barcoding Supplies</strong>
          <Link href="/products" className="text-link">View full catalogue</Link>
        </div>
        <div className="sf-cross-sell-grid">
          {crossSellProducts.slice(0,4).map(item=>(
            <div key={item.key} className="sf-cross-sell-card">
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
            </div>
          ))}
        </div>
      </div>
    )}
  </section>;
}
