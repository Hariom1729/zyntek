'use client';

import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {Box,Check,Clock3,Compass,Eye,Layers,Lock,MapPin,Maximize2,RotateCcw,ShieldAlert,X} from 'lucide-react';
import {cubicFeet,inr,palletFillCount,projectLayoutUnitTo3D,resolveUnitHierarchy,squareFeet,statusLabel,typeLabel,type Layout,type Position,type PositionInventory,type Selection,type UnitState} from '@/lib/space-shared';

export type WarehouseBooking3DProps={
  warehouse:string;
  title:string;
  layout:Layout;
  states:Record<string,UnitState>;
  occupancy?:Record<string,PositionInventory>;
  selectedCodes:string[];
  visibleCodes?:Set<string>;
  focusedCode?:string;
  dates?:{start:string;end:string};
  billing?:Selection['billing'];
  mini?:boolean;
  locked?:boolean;
  onSelectUnit?:(code:string)=>void;
  onInspectCode?:(code:string)=>void;
};

type HoveredUnit={
  code:string;
  x:number;
  y:number;
};

type UnitVisualGroup={
  unit:Position;
  box:ReturnType<typeof projectLayoutUnitTo3D>;
  group:THREE.Group;
  hitbox:THREE.Mesh;
  stockGroup:THREE.Group;
  floorMat:THREE.MeshStandardMaterial;
  beaconMesh:THREE.Mesh;
  beaconMat:THREE.MeshBasicMaterial;
  frameMat:THREE.LineBasicMaterial;
  barrierGroup:THREE.Group;
  heldEnvelope:THREE.Mesh;
  selectedPin:THREE.Group;
};

type CameraGoal={
  startPos:THREE.Vector3;
  startTarget:THREE.Vector3;
  endPos:THREE.Vector3;
  endTarget:THREE.Vector3;
  startedAt:number;
  duration:number;
};

const WORLD_SCALE=0.04;
const money=(rupees:number)=>inr(Math.round(rupees*100));

function makeSignTexture(label:string,dark:boolean,accent='#4f46e5') {
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=112;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle=dark?'rgba(14,14,14,0.88)':'rgba(255,255,255,0.92)';
  ctx.strokeStyle=dark?'rgba(255,255,255,0.28)':accent;
  ctx.lineWidth=4;
  ctx.beginPath();
  ctx.roundRect(8,10,496,92,20);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle=dark?'#ffffff':'#111827';
  ctx.font='700 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillText(label.slice(0,26),256,57);
  const texture=new THREE.CanvasTexture(canvas);
  texture.needsUpdate=true;
  return texture;
}

function makeStripeTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=128;
  canvas.height=128;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  ctx.fillStyle='#1f2937';
  ctx.fillRect(0,0,128,128);
  ctx.fillStyle='#f59e0b';
  for(let i=-128;i<256;i+=32){
    ctx.beginPath();
    ctx.moveTo(i,0);
    ctx.lineTo(i+16,0);
    ctx.lineTo(i+144,128);
    ctx.lineTo(i+128,128);
    ctx.closePath();
    ctx.fill();
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.wrapS=THREE.RepeatWrapping;
  texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(2,1);
  return texture;
}

export function WarehouseBooking3D({
  title,layout,states,occupancy,selectedCodes,visibleCodes,focusedCode,dates,billing='daily',
  mini=false,locked=false,onSelectUnit,onInspectCode,
}:WarehouseBooking3DProps) {
  const hostRef=useRef<HTMLDivElement>(null);
  const canvasWrapRef=useRef<HTMLDivElement>(null);

  const [hovered,setHovered]=useState<HoveredUnit|null>(null);
  const [inspectedCode,setInspectedCode]=useState<string>('');
  const [vacantOnlyView,setVacantOnlyView]=useState(false);
  const [activeZone,setActiveZone]=useState<string>('overview');
  const [announcement,setAnnouncement]=useState('');
  const [darkTheme,setDarkTheme]=useState(false);

  const statesRef=useRef(states);
  const occupancyRef=useRef(occupancy);
  const selectedRef=useRef(selectedCodes);
  const visibleRef=useRef(visibleCodes);
  const vacantOnlyRef=useRef(vacantOnlyView);
  const lockedRef=useRef(locked);
  const onSelectRef=useRef(onSelectUnit);
  const onInspectRef=useRef(onInspectCode);

  statesRef.current=states;
  occupancyRef.current=occupancy;
  selectedRef.current=selectedCodes;
  visibleRef.current=visibleCodes;
  vacantOnlyRef.current=vacantOnlyView;
  lockedRef.current=locked;
  onSelectRef.current=onSelectUnit;
  onInspectRef.current=onInspectCode;

  const sceneApiRef=useRef<{
    focusUnit:(code:string)=>void;
    focusArea:(kindOrLabel:string)=>void;
    resetView:()=>void;
    zoomBy:(factor:number)=>void;
    syncVisuals:()=>void;
    updateTheme:(dark:boolean)=>void;
  }|null>(null);

  const zoneTargets=useMemo(()=>{
    const seen=new Map<string,{label:string;kind:'zone'|'loading'}>();
    for(const area of layout.areas){
      if(area.kind==='zone'||area.kind==='loading'){
        const shortLabel=area.label.split('·')[0].trim();
        if(!seen.has(shortLabel))seen.set(shortLabel,{label:shortLabel,kind:area.kind});
      }
    }
    if(!seen.size){
      for(const unit of layout.units){
        const zone=resolveUnitHierarchy(layout,unit).zone;
        if(zone&&!seen.has(zone))seen.set(zone,{label:zone,kind:'zone'});
      }
    }
    return [...seen.values()].slice(0,6);
  },[layout]);

  const unitByCode=useMemo(()=>new Map(layout.units.map(unit=>[unit.code,unit])),[layout.units]);

  const activePinnedCode=useMemo(()=>{
    if(focusedCode&&unitByCode.has(focusedCode))return focusedCode;
    if(inspectedCode&&unitByCode.has(inspectedCode))return inspectedCode;
    if(selectedCodes.length){
      const last=selectedCodes[selectedCodes.length-1];
      if(unitByCode.has(last))return last;
    }
    return '';
  },[focusedCode,inspectedCode,selectedCodes,unitByCode]);

  const getUnitState=useCallback((unit:Position):UnitState=>{
    return states[unit.code]??(unit.state==='open'?'unavailable':unit.state);
  },[states]);

  const getUnitInventory=useCallback((unit:Position,state:UnitState):PositionInventory=>{
    const existing=occupancy?.[unit.code];
    if(existing)return existing;
    const h=resolveUnitHierarchy(layout,unit);
    return {
      storedUnits:0,
      capacityUnits:Math.max(1,unit.capacity),
      unitLabel:unit.unitLabel?.trim()||'units',
      occupancyRatio:0,
      zone:h.zone,
      rack:h.rack,
      aisle:h.aisle,
      level:h.level,
    };
  },[layout,occupancy]);

  const isUnitSelectable=useCallback((unit:Position,state:UnitState)=>{
    if(locked)return false;
    if(selectedCodes.includes(unit.code))return true;
    return state==='available'&&(billing!=='daily'||unit.daily!==null||!!layout.typeRules?.some(r=>r.type===unit.type&&r.daily!==null));
  },[locked,selectedCodes,billing,layout.typeRules]);

  // Watch data-theme changes cleanly on html element.
  useEffect(()=>{
    const root=document.documentElement;
    const sync=()=>setDarkTheme(root.getAttribute('data-theme')==='dark');
    sync();
    const observer=new MutationObserver(sync);
    observer.observe(root,{attributes:true,attributeFilter:['data-theme']});
    return ()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    sceneApiRef.current?.updateTheme(darkTheme);
  },[darkTheme]);

  // Build Three.js world once per layout change; live SSE state/selection updates happen in-place!
  useEffect(()=>{
    const container=canvasWrapRef.current;
    if(!container)return;

    const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.06;
    renderer.domElement.className='warehouse-3d-canvas';
    renderer.domElement.setAttribute('aria-label',`${title} 3D warehouse scene`);
    container.innerHTML='';
    container.appendChild(renderer.domElement);

    const isDarkInitially=document.documentElement.getAttribute('data-theme')==='dark';
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(isDarkInitially?0x111318:0xe9eef6);
    scene.fog=new THREE.FogExp2(isDarkInitially?0x111318:0xe9eef6,0.0085);

    const worldWidth=Math.max(12,layout.width*WORLD_SCALE);
    const worldDepth=Math.max(10,layout.height*WORLD_SCALE);
    const maxSpan=Math.max(worldWidth,worldDepth);

    const camera=new THREE.PerspectiveCamera(42,Math.max(1,container.clientWidth)/Math.max(1,container.clientHeight),0.2,Math.max(240,maxSpan*6));
    const controls=new OrbitControls(camera,renderer.domElement);
    controls.enableDamping=true;
    controls.dampingFactor=0.07;
    controls.maxPolarAngle=Math.PI/2.08;
    controls.minPolarAngle=0.14;
    controls.minDistance=Math.max(2.6,maxSpan*0.12);
    controls.maxDistance=maxSpan*2.35;
    controls.screenSpacePanning=false;

    // Studio natural lighting
    const hemiLight=new THREE.HemisphereLight(0xf8fafc,0x475569,1.05);
    scene.add(hemiLight);

    const sunLight=new THREE.DirectionalLight(0xffffff,1.35);
    sunLight.position.set(maxSpan*0.55,maxSpan*0.72,maxSpan*0.48);
    sunLight.castShadow=true;
    sunLight.shadow.mapSize.set(2048,2048);
    sunLight.shadow.camera.near=1;
    sunLight.shadow.camera.far=maxSpan*3.2;
    const shadowHalf=maxSpan*0.65;
    sunLight.shadow.camera.left=-shadowHalf;
    sunLight.shadow.camera.right=shadowHalf;
    sunLight.shadow.camera.top=shadowHalf;
    sunLight.shadow.camera.bottom=-shadowHalf;
    sunLight.shadow.bias=-0.0006;
    scene.add(sunLight);

    const fillLight=new THREE.DirectionalLight(0xdbeafe,0.45);
    fillLight.position.set(-maxSpan*0.5,maxSpan*0.35,-maxSpan*0.45);
    scene.add(fillLight);

    // Disposable resource registry
    const disposables:{geometries:Set<THREE.BufferGeometry>;materials:Set<THREE.Material>;textures:Set<THREE.Texture>}={
      geometries:new Set(),materials:new Set(),textures:new Set(),
    };
    const trackGeo=<T extends THREE.BufferGeometry>(g:T)=>{disposables.geometries.add(g);return g;};
    const trackMat=<T extends THREE.Material>(m:T)=>{disposables.materials.add(m);return m;};
    const trackTex=<T extends THREE.Texture|null>(t:T)=>{if(t)disposables.textures.add(t);return t;};

    // Shared geometries & materials
    const unitBoxGeo=trackGeo(new THREE.BoxGeometry(1,1,1));
    const ringGeo=trackGeo(new THREE.RingGeometry(0.24,0.34,24));
    const beaconBeamGeo=trackGeo(new THREE.CylinderGeometry(0.12,0.22,1,16,1,true));
    const pinConeGeo=trackGeo(new THREE.ConeGeometry(0.2,0.45,4));
    const stripeTex=trackTex(makeStripeTexture());

    const concreteMat=trackMat(new THREE.MeshStandardMaterial({color:isDarkInitially?0x1b1f26:0xdce2ec,roughness:0.88,metalness:0.05}));
    const apronMat=trackMat(new THREE.MeshStandardMaterial({color:isDarkInitially?0x14161b:0xcad2df,roughness:0.9,metalness:0.05}));
    const steelMat=trackMat(new THREE.MeshStandardMaterial({color:0x475569,roughness:0.42,metalness:0.65}));
    const beamMat=trackMat(new THREE.MeshStandardMaterial({color:0x64748b,roughness:0.48,metalness:0.5}));
    const shelfDeckMat=trackMat(new THREE.MeshStandardMaterial({color:0x334155,roughness:0.75,metalness:0.2}));
    const woodMat=trackMat(new THREE.MeshStandardMaterial({color:0xa17349,roughness:0.82,metalness:0.02}));
    const kraftMat=trackMat(new THREE.MeshStandardMaterial({color:0xc9935b,roughness:0.78,metalness:0.02}));
    const wrapMat=trackMat(new THREE.MeshStandardMaterial({color:0xe2e8f0,roughness:0.55,metalness:0.05}));
    const dockDoorMat=trackMat(new THREE.MeshStandardMaterial({color:0x334155,roughness:0.45,metalness:0.55}));
    const dockBumperMat=trackMat(new THREE.MeshStandardMaterial({color:0xf59e0b,roughness:0.6,metalness:0.1}));
    const barrierMat=trackMat(new THREE.MeshStandardMaterial({map:stripeTex??undefined,color:stripeTex?0xffffff:0xf59e0b,roughness:0.65}));
    const heldEnvelopeMat=trackMat(new THREE.MeshStandardMaterial({color:0xf59e0b,transparent:true,opacity:0.22,depthWrite:false,roughness:0.4}));

    const world=new THREE.Group();
    scene.add(world);

    // Floor slab + grid
    const slab=new THREE.Mesh(unitBoxGeo,concreteMat);
    slab.position.set(0,-0.16,0);
    slab.scale.set(worldWidth,0.32,worldDepth);
    slab.receiveShadow=true;
    world.add(slab);

    const apron=new THREE.Mesh(unitBoxGeo,apronMat);
    apron.position.set(0,-0.34,0);
    apron.scale.set(worldWidth+1.2,0.22,worldDepth+1.2);
    apron.receiveShadow=true;
    world.add(apron);

    const grid=new THREE.GridHelper(Math.ceil(maxSpan),Math.max(12,Math.round(maxSpan/2)),isDarkInitially?0x333842:0x94a3b8,isDarkInitially?0x232730:0xcbd5e1);
    grid.position.y=0.008;
    grid.scale.set(worldWidth/Math.ceil(maxSpan),1,worldDepth/Math.ceil(maxSpan));
    world.add(grid);

    // Floor areas & architectural markers (zones, aisles, loading docks, entrance, emergency)
    const signSprites:{sprite:THREE.Sprite;label:string;accent:string}[]=[];
    const loadingCenters:THREE.Vector3[]=[];
    const zoneCenters=new Map<string,THREE.Vector3>();

    const halfW=layout.width/2,halfH=layout.height/2;
    for(const area of layout.areas){
      const ax=(area.x+area.w/2-halfW)*WORLD_SCALE;
      const az=(area.y+area.h/2-halfH)*WORLD_SCALE;
      const aw=Math.max(0.8,area.w*WORLD_SCALE);
      const ad=Math.max(0.8,area.h*WORLD_SCALE);
      const areaColor=new THREE.Color(area.color||'#dde2fd');

      const padMat=trackMat(new THREE.MeshStandardMaterial({
        color:area.kind==='aisle'?(isDarkInitially?0x262a33:0xe2e8f0):areaColor,
        roughness:0.86,
        metalness:0.04,
        transparent:area.kind!=='aisle',
        opacity:area.kind==='aisle'?1:0.42,
      }));
      const pad=new THREE.Mesh(unitBoxGeo,padMat);
      pad.position.set(ax,area.kind==='aisle'?0.018:0.012,az);
      pad.scale.set(aw,0.02,ad);
      pad.rotation.y=-(area.rotation*Math.PI)/180;
      pad.receiveShadow=true;
      world.add(pad);

      if(area.kind==='aisle'){
        // Crisp center aisle safety stripe
        const stripeMat=trackMat(new THREE.MeshBasicMaterial({color:0x94a3b8}));
        const horiz=aw>=ad;
        const lane=new THREE.Mesh(unitBoxGeo,stripeMat);
        lane.position.set(ax,0.029,az);
        lane.scale.set(horiz?aw*0.92:0.06,0.005,horiz?0.06:ad*0.92);
        lane.rotation.y=pad.rotation.y;
        world.add(lane);
      }

      if(area.kind==='loading'){
        loadingCenters.push(new THREE.Vector3(ax,0.1,az));
        // Architectural roll-up loading bay doors along closest perimeter side
        const nearRight=ax>=worldWidth*0.18;
        const nearBottom=az>=worldDepth*0.18;
        const doorX=nearRight?ax+aw*0.44:ax;
        const doorZ=nearRight?az:(nearBottom?az+ad*0.44:az-ad*0.44);
        const bayCount=Math.max(1,Math.min(3,Math.floor((nearRight?ad:aw)/3.2)));
        for(let b=0;b<bayCount;b++){
          const offset=(b-(bayCount-1)/2)*2.6;
          const bx=nearRight?doorX:doorX+offset;
          const bz=nearRight?doorZ+offset:doorZ;
          const door=new THREE.Mesh(unitBoxGeo,dockDoorMat);
          door.position.set(bx,1.55,bz);
          door.scale.set(nearRight?0.22:1.9,3.1,nearRight?1.9:0.22);
          door.castShadow=true;
          world.add(door);

          const bumper=new THREE.Mesh(unitBoxGeo,dockBumperMat);
          bumper.position.set(nearRight?bx-0.16:bx,0.22,nearRight?bz:bz-0.16);
          bumper.scale.set(nearRight?0.12:2.05,0.26,nearRight?2.05:0.12);
          world.add(bumper);
        }
      }

      if(area.kind==='entrance'||area.kind==='emergency'){
        const frameColor=area.kind==='emergency'?0xef4444:0x4f46e5;
        const portalMat=trackMat(new THREE.MeshStandardMaterial({color:frameColor,roughness:0.45,metalness:0.35}));
        const lintel=new THREE.Mesh(unitBoxGeo,portalMat);
        lintel.position.set(ax,2.25,az);
        lintel.scale.set(Math.min(aw*0.65,2.4),0.2,0.24);
        world.add(lintel);
      }

      const shortLabel=area.label.split('·')[0].trim();
      if(area.kind==='zone'||area.kind==='loading')zoneCenters.set(shortLabel,new THREE.Vector3(ax,0,az));

      if(['zone','loading','entrance','emergency'].includes(area.kind)){
        const accent=area.kind==='emergency'?'#dc2626':area.kind==='loading'?'#d97706':'#4f46e5';
        const tex=trackTex(makeSignTexture(shortLabel,isDarkInitially,accent));
        if(tex){
          const spriteMat=trackMat(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));
          const sprite=new THREE.Sprite(spriteMat);
          sprite.position.set(ax,area.kind==='zone'?4.35:2.95,az);
          sprite.scale.set(3.2,0.7,1);
          sprite.renderOrder=4;
          world.add(sprite);
          signSprites.push({sprite,label:shortLabel,accent});
        }
      }
    }

    // Build interactive rack bays for each StoragePosition
    const unitVisuals:UnitVisualGroup[]=[];
    const visualByCode=new Map<string,UnitVisualGroup>();
    const pickTargets:THREE.Mesh[]=[];

    const boxGeoEdges=trackGeo(new THREE.EdgesGeometry(unitBoxGeo));

    for(const unit of layout.units){
      const box=projectLayoutUnitTo3D(layout,unit,WORLD_SCALE);
      const bayGroup=new THREE.Group();
      bayGroup.position.set(box.cx,0,box.cz);
      bayGroup.rotation.y=box.rotationRad;
      world.add(bayGroup);

      // Rack uprights (4 posts)
      const ux=box.width/2-0.05,uz=box.depth/2-0.05;
      for(const px of [-ux,ux])for(const pz of [-uz,uz]){
        const post=new THREE.Mesh(unitBoxGeo,steelMat);
        post.position.set(px,box.height/2,pz);
        post.scale.set(0.08,box.height,0.08);
        post.castShadow=true;
        bayGroup.add(post);
      }
      // Cross beams & decks per tier
      const tierStep=(box.height-0.35)/Math.max(1,box.tiers);
      for(let t=0;t<=box.tiers;t++){
        const ty=0.18+t*tierStep;
        for(const pz of [-uz,uz]){
          const rail=new THREE.Mesh(unitBoxGeo,beamMat);
          rail.position.set(0,ty,pz);
          rail.scale.set(box.width,0.065,0.065);
          bayGroup.add(rail);
        }
        if(t<box.tiers){
          const deck=new THREE.Mesh(unitBoxGeo,shelfDeckMat);
          deck.position.set(0,ty-0.02,0);
          deck.scale.set(box.width-0.08,0.035,box.depth-0.08);
          deck.receiveShadow=true;
          bayGroup.add(deck);
        }
      }

      // Floor indicator pad
      const floorMat=trackMat(new THREE.MeshStandardMaterial({
        color:0x10b981,roughness:0.6,metalness:0.1,transparent:true,opacity:0.35,
      }));
      const floorPad=new THREE.Mesh(unitBoxGeo,floorMat);
      floorPad.position.set(0,0.035,0);
      floorPad.scale.set(box.width*0.95,0.03,box.depth*0.95);
      bayGroup.add(floorPad);

      // Crisp wireframe outline
      const frameMat=trackMat(new THREE.LineBasicMaterial({color:0x10b981,transparent:true,opacity:0.85}));
      const outline=new THREE.LineSegments(boxGeoEdges,frameMat);
      outline.position.set(0,box.height/2,0);
      outline.scale.set(box.width*1.02,box.height*1.01,box.depth*1.02);
      bayGroup.add(outline);

      // Availability beacon ring at bay front/floor
      const beaconMat=trackMat(new THREE.MeshBasicMaterial({color:0x10b981,side:THREE.DoubleSide,transparent:true,opacity:0.85}));
      const beaconMesh=new THREE.Mesh(ringGeo,beaconMat);
      beaconMesh.rotation.x=-Math.PI/2;
      beaconMesh.position.set(0,0.075,box.depth*0.32);
      beaconMesh.scale.setScalar(Math.min(0.95,box.width*0.55));
      bayGroup.add(beaconMesh);

      // Proportional stock stack container
      const stockGroup=new THREE.Group();
      bayGroup.add(stockGroup);
      const slotsPerRow=2;
      const rows=Math.min(3,Math.max(2,box.tiers));
      for(let s=0;s<6;s++){
        const tier=Math.floor(s/slotsPerRow)%rows;
        const col=s%slotsPerRow;
        const slotY=0.22+tier*tierStep;
        const slotX=(col===0?-0.22:0.22)*box.width;
        const palletGroup=new THREE.Group();
        palletGroup.position.set(slotX,slotY,0);
        const pw=box.width*0.38,pd=box.depth*0.66,ch=Math.min(tierStep*0.64,0.68);
        const palletMesh=new THREE.Mesh(unitBoxGeo,woodMat);
        palletMesh.position.set(0,0.04,0);
        palletMesh.scale.set(pw,0.08,pd);
        palletMesh.castShadow=true;
        palletGroup.add(palletMesh);

        const cartonMesh=new THREE.Mesh(unitBoxGeo,(s%3===1)?wrapMat:kraftMat);
        cartonMesh.position.set(0,0.08+ch/2,0);
        cartonMesh.scale.set(pw*0.92,ch,pd*0.92);
        cartonMesh.castShadow=true;
        palletGroup.add(cartonMesh);
        palletGroup.visible=false;
        stockGroup.add(palletGroup);
      }

      // Held translucent barrier
      const heldEnvelope=new THREE.Mesh(unitBoxGeo,heldEnvelopeMat);
      heldEnvelope.position.set(0,box.height/2,0);
      heldEnvelope.scale.set(box.width*0.94,box.height*0.94,box.depth*0.94);
      heldEnvelope.visible=false;
      bayGroup.add(heldEnvelope);

      // Maintenance / Reserved barrier stripes
      const barrierGroup=new THREE.Group();
      const bar=new THREE.Mesh(unitBoxGeo,barrierMat);
      bar.position.set(0,0.72,box.depth*0.48);
      bar.scale.set(box.width*0.92,0.16,0.05);
      barrierGroup.add(bar);
      barrierGroup.visible=false;
      bayGroup.add(barrierGroup);

      // Selected holographic beam + pin
      const selectedPin=new THREE.Group();
      const beamMatLocal=trackMat(new THREE.MeshBasicMaterial({color:0x6366f1,transparent:true,opacity:0.22,depthWrite:false,side:THREE.DoubleSide}));
      const beam=new THREE.Mesh(beaconBeamGeo,beamMatLocal);
      beam.position.set(0,box.height*0.6,0);
      beam.scale.set(box.width*0.65,box.height*1.1,box.depth*0.65);
      selectedPin.add(beam);
      const pinHeadMat=trackMat(new THREE.MeshStandardMaterial({color:0x6366f1,emissive:0x4f46e5,emissiveIntensity:0.5,roughness:0.25}));
      const pin=new THREE.Mesh(pinConeGeo,pinHeadMat);
      pin.rotation.x=Math.PI;
      pin.position.set(0,box.height+0.7,0);
      selectedPin.add(pin);
      selectedPin.visible=false;
      bayGroup.add(selectedPin);

      // Invisible raycast hitbox
      const hitMat=trackMat(new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
      const hitbox=new THREE.Mesh(unitBoxGeo,hitMat);
      hitbox.position.set(0,box.height/2,0);
      hitbox.scale.set(box.width*1.04,box.height*1.04,box.depth*1.04);
      hitbox.userData={unitCode:unit.code};
      bayGroup.add(hitbox);
      pickTargets.push(hitbox);

      const entry:UnitVisualGroup={
        unit,box,group:bayGroup,hitbox,stockGroup,floorMat,beaconMesh,beaconMat,frameMat,barrierGroup,heldEnvelope,selectedPin,
      };
      unitVisuals.push(entry);
      visualByCode.set(unit.code,entry);
    }

    // Hover outline box
    const hoverMat=trackMat(new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.95}));
    const hoverOutline=new THREE.LineSegments(boxGeoEdges,hoverMat);
    hoverOutline.visible=false;
    world.add(hoverOutline);

    // Dock-to-selected floor navigation guide line
    const routeGeo=trackGeo(new THREE.BufferGeometry());
    const routeMat=trackMat(new THREE.LineDashedMaterial({color:0x4f46e5,dashSize:0.45,gapSize:0.25,transparent:true,opacity:0.9}));
    const routeLine=new THREE.Line(routeGeo,routeMat);
    routeLine.visible=false;
    world.add(routeLine);

    // Fit camera cleanly to facility Box3
    const worldBounds=new THREE.Box3().setFromObject(world);
    const center=worldBounds.getCenter(new THREE.Vector3());
    const size=worldBounds.getSize(new THREE.Vector3());
    const fitDistance=Math.max(size.x,size.z)*1.12;
    const overviewTarget=new THREE.Vector3(center.x,0.6,center.z);
    const overviewPosition=new THREE.Vector3(center.x+fitDistance*0.58,fitDistance*0.64,center.z+fitDistance*0.72);

    camera.position.copy(overviewPosition);
    controls.target.copy(overviewTarget);
    controls.update();

    let animGoal:CameraGoal|null=null;
    function glideTo(endPos:THREE.Vector3,endTarget:THREE.Vector3,duration=500){
      animGoal={
        startPos:camera.position.clone(),
        startTarget:controls.target.clone(),
        endPos,
        endTarget,
        startedAt:performance.now(),
        duration,
      };
    }

    function syncVisuals(){
      const currStates=statesRef.current;
      const currOcc=occupancyRef.current;
      const currSelected=new Set(selectedRef.current);
      const currVisible=visibleRef.current;
      const onlyVacant=vacantOnlyRef.current;

      let pinnedGroup:UnitVisualGroup|undefined;

      for(const v of unitVisuals){
        const state:UnitState=currStates[v.unit.code]??(v.unit.state==='open'?'unavailable':v.unit.state);
        const isSelected=currSelected.has(v.unit.code);
        const matchesFilter=!currVisible||currVisible.has(v.unit.code)||isSelected;
        const dimForVacantFilter=onlyVacant&&state!=='available'&&!isSelected;
        v.group.visible=matchesFilter;

        const inv=currOcc?.[v.unit.code];
        const stored=inv?.storedUnits??0;
        const cap=inv?.capacityUnits??Math.max(1,v.unit.capacity);
        const fillCount=stored>0?palletFillCount(stored,cap,6):(state==='occupied'?3:0);

        v.stockGroup.children.forEach((child,idx)=>{
          child.visible=idx<fillCount&&!dimForVacantFilter;
        });

        v.beaconMesh.visible=false;
        v.barrierGroup.visible=false;
        v.heldEnvelope.visible=false;
        v.selectedPin.visible=false;

        if(isSelected){
          pinnedGroup=v;
          v.floorMat.color.setHex(0x4f46e5);
          v.floorMat.opacity=0.62;
          v.frameMat.color.setHex(0x6366f1);
          v.frameMat.opacity=1;
          v.beaconMesh.visible=true;
          v.beaconMat.color.setHex(0x818cf8);
          v.selectedPin.visible=true;
        }else if(state==='available'){
          v.floorMat.color.setHex(0x10b981);
          v.floorMat.opacity=onlyVacant?0.58:0.34;
          v.frameMat.color.setHex(0x10b981);
          v.frameMat.opacity=onlyVacant?1:0.8;
          v.beaconMesh.visible=true;
          v.beaconMat.color.setHex(0x34d399);
        }else if(state==='held'){
          v.floorMat.color.setHex(0xf59e0b);
          v.floorMat.opacity=dimForVacantFilter?0.08:0.35;
          v.frameMat.color.setHex(0xf59e0b);
          v.frameMat.opacity=dimForVacantFilter?0.18:0.85;
          v.heldEnvelope.visible=!dimForVacantFilter;
        }else if(state==='occupied'){
          v.floorMat.color.setHex(0xef4444);
          v.floorMat.opacity=dimForVacantFilter?0.06:0.28;
          v.frameMat.color.setHex(0xef4444);
          v.frameMat.opacity=dimForVacantFilter?0.15:0.55;
        }else{
          v.floorMat.color.setHex(0x64748b);
          v.floorMat.opacity=dimForVacantFilter?0.06:0.28;
          v.frameMat.color.setHex(0x64748b);
          v.frameMat.opacity=dimForVacantFilter?0.15:0.6;
          v.barrierGroup.visible=!dimForVacantFilter;
        }
      }

      // Draw dock path line to pinned/last selected slot if loading dock exists
      if(pinnedGroup&&loadingCenters.length){
        const startPt=loadingCenters[0];
        const endPt=new THREE.Vector3(pinnedGroup.box.cx,0.1,pinnedGroup.box.cz);
        const midPt=new THREE.Vector3(startPt.x,0.1,endPt.z);
        routeLine.geometry.setFromPoints([startPt,midPt,endPt]);
        routeLine.computeLineDistances();
        routeLine.visible=true;
      }else{
        routeLine.visible=false;
      }
    }

    syncVisuals();

    // Pointer raycasting for hover & click
    const raycaster=new THREE.Raycaster();
    const pointer=new THREE.Vector2();
    let downPos:{x:number;y:number}|null=null;
    let hoveredCode='';

    const pick=(clientX:number,clientY:number)=>{
      const rect=renderer.domElement.getBoundingClientRect();
      if(!rect.width||!rect.height)return null;
      pointer.x=((clientX-rect.left)/rect.width)*2-1;
      pointer.y=-((clientY-rect.top)/rect.height)*2+1;
      raycaster.setFromCamera(pointer,camera);
      const hits=raycaster.intersectObjects(pickTargets.filter(m=>m.parent?.visible),false);
      const code=hits[0]?.object.userData?.unitCode as string|undefined;
      return code?{code,offsetX:clientX-rect.left,offsetY:clientY-rect.top}:null;
    };

    const onPointerMove=(event:PointerEvent)=>{
      const hit=pick(event.clientX,event.clientY);
      if(!hit){
        if(hoveredCode){
          hoveredCode='';
          hoverOutline.visible=false;
          renderer.domElement.style.cursor='grab';
          setHovered(null);
        }
        return;
      }
      if(hoveredCode!==hit.code){
        hoveredCode=hit.code;
        const v=visualByCode.get(hit.code);
        if(v){
          hoverOutline.position.set(v.box.cx,v.box.height/2,v.box.cz);
          hoverOutline.rotation.y=v.box.rotationRad;
          hoverOutline.scale.set(v.box.width*1.08,v.box.height*1.05,v.box.depth*1.08);
          hoverOutline.visible=true;
        }
      }
      renderer.domElement.style.cursor='pointer';
      setHovered({code:hit.code,x:hit.offsetX,y:hit.offsetY});
    };

    const onPointerDown=(event:PointerEvent)=>{
      animGoal=null; // user interaction cancels automatic camera glide
      if(event.button===0)downPos={x:event.clientX,y:event.clientY};
    };

    const onPointerUp=(event:PointerEvent)=>{
      if(event.button!==0||!downPos)return;
      const moved=Math.hypot(event.clientX-downPos.x,event.clientY-downPos.y);
      downPos=null;
      if(moved>6)return; // dragged to orbit
      const hit=pick(event.clientX,event.clientY);
      if(!hit)return;
      setInspectedCode(hit.code);
      onInspectRef.current?.(hit.code);
      sceneApiRef.current?.focusUnit(hit.code);
      if(!lockedRef.current)onSelectRef.current?.(hit.code);
      const st=statesRef.current[hit.code]??'available';
      setAnnouncement(`${hit.code} (${statusLabel[st]}) selected in 3D view.`);
    };

    const onPointerLeave=()=>{
      hoveredCode='';
      hoverOutline.visible=false;
      setHovered(null);
    };

    renderer.domElement.addEventListener('pointermove',onPointerMove);
    renderer.domElement.addEventListener('pointerdown',onPointerDown);
    renderer.domElement.addEventListener('pointerup',onPointerUp);
    renderer.domElement.addEventListener('pointerleave',onPointerLeave);

    sceneApiRef.current={
      focusUnit(code:string){
        const v=visualByCode.get(code);
        if(!v)return;
        const dist=Math.max(5.4,Math.max(v.box.width,v.box.depth)*3.2);
        const endTarget=new THREE.Vector3(v.box.cx,v.box.height*0.42,v.box.cz);
        const endPos=new THREE.Vector3(v.box.cx+dist*0.72,Math.max(3.6,v.box.height*1.35),v.box.cz+dist*0.92);
        glideTo(endPos,endTarget,500);
      },
      focusArea(label:string){
        const targetVec=zoneCenters.get(label);
        if(!targetVec)return;
        const dist=Math.max(9.5,maxSpan*0.42);
        const endTarget=new THREE.Vector3(targetVec.x,0.6,targetVec.z);
        const endPos=new THREE.Vector3(targetVec.x+dist*0.58,dist*0.66,targetVec.z+dist*0.74);
        glideTo(endPos,endTarget,500);
      },
      resetView(){
        glideTo(overviewPosition.clone(),overviewTarget.clone(),500);
      },
      zoomBy(factor:number){
        const offset=camera.position.clone().sub(controls.target);
        const nextLen=THREE.MathUtils.clamp(offset.length()*factor,controls.minDistance,controls.maxDistance);
        offset.setLength(nextLen);
        glideTo(controls.target.clone().add(offset),controls.target.clone(),260);
      },
      syncVisuals,
      updateTheme(dark:boolean){
        scene.background=new THREE.Color(dark?0x111318:0xe9eef6);
        if(scene.fog instanceof THREE.FogExp2)scene.fog.color.setHex(dark?0x111318:0xe9eef6);
        concreteMat.color.setHex(dark?0x1b1f26:0xdce2ec);
        apronMat.color.setHex(dark?0x14161b:0xcad2df);
        hoverMat.color.setHex(dark?0xffffff:0x111827);
        for(const item of signSprites){
          const nextTex=trackTex(makeSignTexture(item.label,dark,item.accent));
          if(nextTex&&item.sprite.material instanceof THREE.SpriteMaterial){
            const prev=item.sprite.material.map;
            item.sprite.material.map=nextTex;
            item.sprite.material.needsUpdate=true;
            if(prev){disposables.textures.delete(prev);prev.dispose();}
          }
        }
      },
    };

    const resize=()=>{
      const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      renderer.setSize(w,h,false);
    };
    resize();
    const resizeObserver=new ResizeObserver(resize);
    resizeObserver.observe(container);

    let rafId=0;
    const renderLoop=(now:number)=>{
      rafId=requestAnimationFrame(renderLoop);
      if(animGoal){
        const raw=Math.min(1,(now-animGoal.startedAt)/animGoal.duration);
        const eased=1-Math.pow(1-raw,3);
        camera.position.lerpVectors(animGoal.startPos,animGoal.endPos,eased);
        controls.target.lerpVectors(animGoal.startTarget,animGoal.endTarget,eased);
        if(raw>=1)animGoal=null;
      }
      // Subtle beacon animation on available / selected slots
      const pulse=1+Math.sin(now*0.004)*0.12;
      const hoverBob=Math.sin(now*0.0045)*0.12;
      for(const v of unitVisuals){
        if(v.beaconMesh.visible){
          const base=Math.min(0.95,v.box.width*0.52);
          v.beaconMesh.scale.setScalar(base*pulse);
        }
        if(v.selectedPin.visible){
          v.selectedPin.children[1].position.y=v.box.height+0.7+hoverBob;
          v.selectedPin.children[1].rotation.y=now*0.002;
        }
      }
      controls.update();
      renderer.render(scene,camera);
    };
    rafId=requestAnimationFrame(renderLoop);

    // Focus initially on selected slot for mini viewer or overview on main map
    const initialCodes=selectedRef.current;
    if(mini&&initialCodes.length){
      const first=initialCodes[initialCodes.length-1];
      requestAnimationFrame(()=>sceneApiRef.current?.focusUnit(first));
    }

    return ()=>{
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove',onPointerMove);
      renderer.domElement.removeEventListener('pointerdown',onPointerDown);
      renderer.domElement.removeEventListener('pointerup',onPointerUp);
      renderer.domElement.removeEventListener('pointerleave',onPointerLeave);
      controls.dispose();
      for(const g of disposables.geometries)g.dispose();
      for(const m of disposables.materials)m.dispose();
      for(const t of disposables.textures)t.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      sceneApiRef.current=null;
    };
  },[layout,title,mini]);

  // Sync live states, occupancy, filters, selection cleanly without tearing down WebGL
  useEffect(()=>{
    sceneApiRef.current?.syncVisuals();
  },[states,occupancy,selectedCodes,visibleCodes,vacantOnlyView]);

  useEffect(()=>{
    if(focusedCode)sceneApiRef.current?.focusUnit(focusedCode);
  },[focusedCode]);

  const hoveredUnit=hovered?unitByCode.get(hovered.code):undefined;
  const hoveredState=hoveredUnit?getUnitState(hoveredUnit):'available';
  const hoveredInv=hoveredUnit?getUnitInventory(hoveredUnit,hoveredState):undefined;
  const hoveredHierarchy=hoveredUnit?resolveUnitHierarchy(layout,hoveredUnit,title):undefined;

  const pinnedUnit=activePinnedCode?unitByCode.get(activePinnedCode):undefined;
  const pinnedState=pinnedUnit?getUnitState(pinnedUnit):'available';
  const pinnedInv=pinnedUnit?getUnitInventory(pinnedUnit,pinnedState):undefined;
  const pinnedHierarchy=pinnedUnit?resolveUnitHierarchy(layout,pinnedUnit,title):undefined;
  const pinnedSelected=pinnedUnit?selectedCodes.includes(pinnedUnit.code):false;
  const pinnedSelectable=pinnedUnit?isUnitSelectable(pinnedUnit,pinnedState):false;

  const handleKeyDown=(event:React.KeyboardEvent<HTMLDivElement>)=>{
    if(event.target!==event.currentTarget)return;
    if(event.key==='r'||event.key==='R'){
      event.preventDefault();
      setActiveZone('overview');
      sceneApiRef.current?.resetView();
    }else if(event.key==='+'||event.key==='='){
      event.preventDefault();
      sceneApiRef.current?.zoomBy(0.82);
    }else if(event.key==='-'){
      event.preventDefault();
      sceneApiRef.current?.zoomBy(1.22);
    }
  };

  return <div ref={hostRef} className={'warehouse-3d-shell'+(mini?' is-mini':'')} tabIndex={0} role="region"
    aria-label={mini?'Your exact 3D storage location preview':'Interactive 3D warehouse floor view'}
    onKeyDown={handleKeyDown}>
    <div ref={canvasWrapRef} className="warehouse-3d-stage"/>

    {/* Floating Glassmorphic Camera & Filter Toolbar */}
    <div className="warehouse-3d-toolbar" role="toolbar" aria-label="3D warehouse camera presets">
      <button type="button" className={activeZone==='overview'&&!vacantOnlyView?'active':''}
        onClick={()=>{setVacantOnlyView(false);setActiveZone('overview');sceneApiRef.current?.resetView();}}>
        <Compass size={14}/> Overview
      </button>
      {!mini&&<button type="button" className={vacantOnlyView?'active':''}
        onClick={()=>{setVacantOnlyView(v=>!v);}}>
        <Eye size={14}/> {vacantOnlyView?'Show all':'Vacant only'}
      </button>}
      {!mini&&zoneTargets.map(zone=><button key={zone.label} type="button" className={activeZone===zone.label?'active':''}
        onClick={()=>{setActiveZone(zone.label);sceneApiRef.current?.focusArea(zone.label);}}>
        <Layers size={13}/> {zone.label}
      </button>)}
      <button type="button" title="Reset camera (R)" aria-label="Reset camera view"
        onClick={()=>{setActiveZone('overview');sceneApiRef.current?.resetView();}}>
        <RotateCcw size={14}/> Reset
      </button>
    </div>

    {/* Subtle Navigation Hint */}
    <div className="warehouse-3d-hint" aria-hidden="true">
      {mini?'Drag to orbit · Scroll to zoom':'Drag to orbit · Right-drag to pan · Scroll to zoom · Click bay to select'}
    </div>

    {/* Hover HUD Tooltip */}
    {hoveredUnit&&hovered&&hoveredInv&&hoveredHierarchy&&!mini&&<div className="warehouse-3d-tooltip"
      style={{left:Math.min(hovered.x+14,Math.max(16,(canvasWrapRef.current?.clientWidth??320)-255)),top:Math.max(54,hovered.y-12)}}>
      <div className="warehouse-3d-tooltip-head">
        <strong>{hoveredUnit.code}</strong>
        <span className={'space-status state-'+(selectedCodes.includes(hoveredUnit.code)?'selected':hoveredState)}>
          {selectedCodes.includes(hoveredUnit.code)?'Selected':statusLabel[hoveredState]}
        </span>
      </div>
      <p className="warehouse-3d-loc">{hoveredHierarchy.zone} · {hoveredHierarchy.rack}</p>
      <dl>
        <div><dt>Stock</dt><dd>{hoveredInv.storedUnits} / {hoveredInv.capacityUnits} {hoveredInv.unitLabel}</dd></div>
        <div><dt>Rate</dt><dd>{hoveredUnit.daily!=null?money(hoveredUnit.daily)+'/d':money(hoveredUnit.monthly)+'/mo'}</dd></div>
      </dl>
    </div>}

    {/* Exact Storage Location Pin & Live Capacity Inspector Card */}
    {pinnedUnit&&pinnedInv&&pinnedHierarchy&&<div className="warehouse-3d-callout">
      <div className="warehouse-3d-callout-head">
        <div>
          <span className="kicker"><MapPin size={12}/> Exact storage location</span>
          <strong>{pinnedUnit.code} · {typeLabel[pinnedUnit.type]}</strong>
        </div>
        <div className="warehouse-3d-callout-actions">
          <span className={'space-status state-'+(pinnedSelected?'selected':pinnedState)}>
            {pinnedSelected?<><Check size={11}/> Selected</>:pinnedState==='held'?<><Clock3 size={11}/> {statusLabel[pinnedState]}</>:pinnedState==='occupied'?<><Lock size={11}/> {statusLabel[pinnedState]}</>:pinnedState==='reserved'?<><ShieldAlert size={11}/> {statusLabel[pinnedState]}</>:statusLabel[pinnedState]}
          </span>
          {!mini&&<button type="button" className="icon-btn warehouse-3d-close" aria-label="Close slot inspector"
            onClick={()=>setInspectedCode('')}><X size={14}/></button>}
        </div>
      </div>
      <p className="warehouse-3d-path">{pinnedHierarchy.path}</p>
      <div className="warehouse-3d-capacity">
        <div className="warehouse-3d-capacity-meta">
          <span><Box size={13}/> <strong>{pinnedInv.storedUnits} / {pinnedInv.capacityUnits}</strong> {pinnedInv.unitLabel} stored</span>
          <span>{pinnedInv.storedUnits===0?'100% Vacant':`${Math.round(pinnedInv.occupancyRatio*100)}% Occupied`}</span>
        </div>
        <div className="warehouse-3d-progress" aria-hidden="true">
          <span style={{width:`${Math.round(pinnedInv.occupancyRatio*100)}%`}}/>
        </div>
      </div>
      <div className="warehouse-3d-meta">
        <span>{pinnedUnit.width}×{pinnedUnit.length}×{pinnedUnit.height} ft ({squareFeet(pinnedUnit)} sq ft · {cubicFeet(pinnedUnit)} cu ft)</span>
        <span>{pinnedUnit.daily!=null?`${money(pinnedUnit.daily)}/day`:`${money(pinnedUnit.monthly)}/mo`}</span>
      </div>
      {dates&&<p className="muted warehouse-3d-dates">{dates.start} to {dates.end}</p>}
      {!locked&&!mini&&<div className="warehouse-3d-callout-foot">
        <button type="button" className="button small" disabled={!pinnedSelectable}
          onClick={()=>onSelectUnit?.(pinnedUnit.code)}>
          {pinnedSelected?'Remove selection':pinnedSelectable?'Select this storage bay':statusLabel[pinnedState]}
        </button>
        <button type="button" className="button secondary small" onClick={()=>sceneApiRef.current?.focusUnit(pinnedUnit.code)}>
          <Maximize2 size={13}/> Focus bay
        </button>
      </div>}
    </div>}

    <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
  </div>;
}
