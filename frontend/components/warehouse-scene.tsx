'use client';

import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';

const lightColors={
  steel:0x4a4a48, beam:0x73716c, shadow:0x1c1b1a, floor:0x262626,
  kraft:0xd9a164, lightKraft:0xebbd86, white:0xfafaf7, lilac:0xc5a059,
  accent:0xc5a059, tape:0xf5d4aa, wood:0x9f7456,
};
const monoDarkColors:Record<keyof typeof lightColors,number>={
  steel:0x555555, beam:0x8a8a8a, shadow:0x111111, floor:0x181818,
  kraft:0x9a9a9a, lightKraft:0xc4c4c4, white:0xf5f5f5, lilac:0x767676,
  accent:0xd4d4d4, tape:0xd4d4d4, wood:0x444444,
};
type SceneTone=keyof typeof lightColors;

function createWarehouse() {
  const world=new THREE.Group();
  const unit=new THREE.BoxGeometry(1,1,1);
  const materials=Object.fromEntries(Object.entries(lightColors).map(([name,color])=>[
    name,new THREE.MeshStandardMaterial({color,roughness:.73,metalness:name==='steel'?.25:0}),
  ])) as Record<SceneTone,THREE.MeshStandardMaterial>;
  const box=(parent:THREE.Group,material:SceneTone,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    const mesh=new THREE.Mesh(unit,materials[material]);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    parent.add(mesh);
    return mesh;
  };
  const pallet=(parent:THREE.Group,x:number,y:number,z:number,w=1.25,d=1)=>{
    for(const gap of [-.36,0,.36])box(parent,'wood',x,y+.045,z+gap*d,w,.09,d*.28);
    for(const gap of [-.36,0,.36])box(parent,'wood',x+gap*w,y-.045,z,w*.15,.10,d);
  };
  const parcel=(parent:THREE.Group,color:'kraft'|'lightKraft'|'white'|'lilac',x:number,y:number,z:number,w:number,h:number,d:number)=>{
    box(parent,color,x,y,z,w,h,d);
    box(parent,color==='white'?'lilac':'tape',x,y+h/2+.008,z,w*.19,.015,d+.006);
    box(parent,'white',x+w*.24,y+h*.13,z+d/2+.009,w*.25,h*.26,.015);
  };
  box(world,'floor',0,-.17,0,12,.28,7.1);
  box(world,'shadow',0,-.34,0,12.15,.15,7.25);
  for(let index=-5;index<=5;index++){
    box(world,'steel',index,-.024,0,.012,.009,6.7);
  }
  for(let index=-3;index<=3;index++){
    box(world,'steel',0,-.023,index,11.65,.01,.012);
  }
  for(let index=0;index<9;index++)box(world,'accent',-4.75+index*1.15,-.008,1.44,.55,.012,.035);

  for(const rackX of [-3.05,2.65]){
    const rack=new THREE.Group();
    rack.position.set(rackX,0,-1.28);
    world.add(rack);
    for(const x of [-2,0,2]){
      for(const z of [-.65,.65])box(rack,'steel',x,1.71,z,.11,3.48,.115);
    }
    for(const y of [.2,1.22,2.27,3.32]){
      box(rack,'beam',0,y,.65,4.09,.09,.095);
      box(rack,'beam',0,y,-.65,4.09,.09,.095);
      box(rack,'shadow',0,y-.025,0,4,.062,1.21);
    }
    for(let shelf=0;shelf<3;shelf++){
      for(let column=0;column<5;column++){
        if((column+shelf+(rackX>0?2:0))%7===4)continue;
        const height=.31+((column*3+shelf)%4)*.105;
        const x=-1.59+column*.79;
        const base=.31+shelf*1.035;
        pallet(rack,x,base,-.03,.66,.92);
        const tones=['kraft','white','lightKraft','lilac'] as const;
        parcel(rack,tones[(shelf+column+(rackX>0?1:0))%4],x,base+.09+height/2,-.014,.61,height,.79);
      }
    }
  }

  pallet(world,-3.49,.105,1.99,1.65,1.4);
  parcel(world,'lightKraft',-3.7,.48,2.03,.80,.55,1.10);
  parcel(world,'kraft',-2.94,.39,2.02,.67,.41,.94);
  parcel(world,'white',-3.63,.95,2.10,.70,.39,.69);

  const floating=new THREE.Group();
  floating.position.set(1.15,1.54,1.27);
  world.add(floating);
  pallet(floating,0,0,0,1.55,1.34);
  parcel(floating,'lightKraft',0,.42,0,1.25,.64,1.09);
  parcel(floating,'lilac',-.18,1.02,.04,.76,.49,.84);
  const floatingParcel=new THREE.Group();
  floatingParcel.position.set(3.6,2.85,1.36);
  world.add(floatingParcel);
  parcel(floatingParcel,'white',0,0,0,.57,.49,.53);

  const cart=new THREE.Group();
  world.add(cart);
  for(const x of [-.33,.33])for(const z of [-.26,.26])box(cart,'shadow',x,.065,z,.17,.17,.14);
  box(cart,'steel',0,.19,0,.92,.14,.71);
  box(cart,'beam',0,.32,-.34,.8,.24,.085);
  box(cart,'white',0,.195,.36,.32,.05,.019);
  parcel(cart,'kraft',0,.43,0,.60,.35,.49);

  // Batch the static shelving and its contents into one draw call per material.
  world.updateMatrixWorld(true);
  const movingParts=new Set<THREE.Object3D>([floating,floatingParcel,cart]);
  const batches=new Map<THREE.MeshStandardMaterial,THREE.Mesh[]>();
  world.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return;
    for(let parent:THREE.Object3D|null=object;parent;parent=parent.parent)if(movingParts.has(parent))return;
    const material=object.material as THREE.MeshStandardMaterial;
    const batch=batches.get(material)??[];
    batch.push(object);
    batches.set(material,batch);
  });
  const instances:THREE.InstancedMesh[]=[];
  for(const [material,objects] of batches) {
    const batch=new THREE.InstancedMesh(unit,material,objects.length);
    objects.forEach((object,index)=>{
      batch.setMatrixAt(index,object.matrixWorld);
      object.removeFromParent();
    });
    batch.computeBoundingSphere();
    world.add(batch);
    instances.push(batch);
  }

  const shadowTexture=document.createElement('canvas');
  shadowTexture.width=64;
  shadowTexture.height=64;
  const context=shadowTexture.getContext('2d')!;
  const gradient=context.createRadialGradient(32,32,2,32,32,32);
  gradient.addColorStop(0,'#000000b8');
  gradient.addColorStop(.5,'#0000005c');
  gradient.addColorStop(1,'#00000000');
  context.fillStyle=gradient;
  context.fillRect(0,0,64,64);
  const texture=new THREE.CanvasTexture(shadowTexture);
  const shadowShape=new THREE.PlaneGeometry(1,1);
  const shadowMaterial=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false});
  function shadow(x:number,z:number,width:number,depth:number) {
    const mesh=new THREE.Mesh(shadowShape,shadowMaterial);
    mesh.rotation.x=-Math.PI/2;
    mesh.position.set(x,-.016,z);
    mesh.scale.set(width,depth,1);
    world.add(mesh);
    return mesh;
  }
  shadow(-3.05,-1.29,5.36,3.15);
  shadow(2.65,-1.29,5.36,3.15);
  shadow(-3.49,2,2.35,1.88);
  shadow(1.15,1.27,2.87,2.58);
  const cartShadow=shadow(0,2.57,1.45,1.21);
  return {
    world,floating,floatingParcel,cart,cartShadow,
    dispose:()=>{
      instances.forEach(instance=>instance.dispose());
      unit.dispose();
      shadowShape.dispose();
      shadowMaterial.dispose();
      texture.dispose();
      Object.values(materials).forEach(material=>material.dispose());
    },
  };
}

export default function WarehouseScene({onUnavailable,onReady}:{onUnavailable:(value:boolean)=>void;onReady?:()=>void}) {
  const mount=useRef<HTMLDivElement>(null);
  const [drawn,setDrawn]=useState(false);
  useEffect(()=>{
    const host=mount.current;
    if(!host)return;
    let renderer:THREE.WebGLRenderer;
    try {
      renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
    } catch {
      try {
        renderer=new THREE.WebGLRenderer({alpha:true,antialias:false});
      } catch {
        onUnavailable(true);
        return;
      }
    }
    const initialDark=document.documentElement.dataset.theme==='dark';
    const environment=new THREE.Scene();
    const fog=new THREE.FogExp2(initialDark?0x0A0A0A:0x181715,.018);
    environment.fog=fog;
    const hemi=new THREE.HemisphereLight(initialDark?0xffffff:0xfaf8f3,initialDark?0x383838:0x3e3b36,2.3);
    environment.add(hemi);
    const key=new THREE.DirectionalLight(0xffffff,3.0);
    key.position.set(-4,9,7);
    environment.add(key);
    const bounce=new THREE.DirectionalLight(initialDark?0xd4d4d4:0xc5a059,1.25);
    bounce.position.set(8,5,-6);
    environment.add(bounce);
    renderer.setClearColor(0x000000,0);
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1;
    const camera=new THREE.PerspectiveCamera(36,16/9,.1,100);
    const {world,floating,floatingParcel,cart,cartShadow,dispose}=createWarehouse();
    environment.add(world);
    renderer.domElement.setAttribute('aria-hidden','true');
    host.append(renderer.domElement);

    // Compute full bounding box including animated/outer bounds so the whole model is centered cleanly.
    const bounds=new THREE.Box3().setFromObject(world);
    bounds.expandByPoint(new THREE.Vector3(-4.2,-0.45,-2.2));
    bounds.expandByPoint(new THREE.Vector3(4.3,3.55,3.2));
    const center=bounds.getCenter(new THREE.Vector3());
    const corners=[
      new THREE.Vector3(bounds.min.x,bounds.min.y,bounds.min.z),
      new THREE.Vector3(bounds.min.x,bounds.min.y,bounds.max.z),
      new THREE.Vector3(bounds.min.x,bounds.max.y,bounds.min.z),
      new THREE.Vector3(bounds.min.x,bounds.max.y,bounds.max.z),
      new THREE.Vector3(bounds.max.x,bounds.min.y,bounds.min.z),
      new THREE.Vector3(bounds.max.x,bounds.min.y,bounds.max.z),
      new THREE.Vector3(bounds.max.x,bounds.max.y,bounds.min.z),
      new THREE.Vector3(bounds.max.x,bounds.max.y,bounds.max.z),
    ];
    const viewDir=new THREE.Vector3(0.38,0.29,0.88).normalize();
    const rightVec=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),viewDir).normalize();
    const upVec=new THREE.Vector3().crossVectors(viewDir,rightVec).normalize();

    function fitDistance(aspect:number) {
      const vHalf=THREE.MathUtils.degToRad(camera.fov)/2;
      const tanV=Math.tan(vHalf);
      const tanH=tanV*Math.max(aspect,0.45);
      const pad=1.2;
      let needed=10;
      for(const pt of corners) {
        const rel=pt.clone().sub(center);
        const rx=Math.abs(rel.dot(rightVec))*pad;
        const ry=Math.abs(rel.dot(upVec))*pad;
        const rz=rel.dot(viewDir);
        const dH=rx/tanH-rz;
        const dV=ry/tanV-rz;
        needed=Math.max(needed,dH,dV);
      }
      return needed;
    }

    const coarse=matchMedia('(pointer: coarse)').matches;
    renderer.setPixelRatio(Math.min(devicePixelRatio,coarse?1:1.4));
    let visible=false;
    let frame=0;
    let past=0;
    let elapsed=0;
    let rendered=false;
    let distance=fitDistance(16/9);
    const aim=new THREE.Vector2();
    const cursor=new THREE.Vector2();
    function draw(){
      const glide=elapsed*.00022;
      cursor.lerp(aim,.055);
      camera.position.set(
        center.x+viewDir.x*distance+Math.sin(glide)*.32+cursor.x*.55,
        center.y+viewDir.y*distance+cursor.y*.42,
        center.z+viewDir.z*distance
      );
      camera.lookAt(center);
      world.rotation.y=Math.cos(glide*.74)*.032;
      floating.position.y=1.18+Math.sin(elapsed*.00155)*.22;
      floating.rotation.y=Math.sin(elapsed*.0012)*.16;
      floatingParcel.position.y=2.65+Math.cos(elapsed*.00152)*.18;
      floatingParcel.rotation.y=elapsed*.00032;
      cart.position.set(Math.sin(elapsed*.00042)*3.5,.03,2.57);
      cartShadow.position.x=cart.position.x;
      renderer.render(environment,camera);
      if(!rendered){rendered=true;setDrawn(true);onReady?.();}
    }
    function tick(now:number){
      frame=0;
      if(!visible||document.hidden)return;
      const interval=coarse?32:15;
      if(!past||now-past>=interval){
        elapsed+=past?Math.min(40,now-past):0;
        past=now;
        draw();
      }
      frame=requestAnimationFrame(tick);
    }
    function resume(){
      if(!frame&&visible&&!document.hidden){past=0;frame=requestAnimationFrame(tick);}
    }
    function resize(){
      if(!host)return;
      const {clientWidth:width,clientHeight:height}=host;
      if(!width||!height)return;
      camera.aspect=width/height;
      distance=fitDistance(camera.aspect);
      camera.updateProjectionMatrix();
      renderer.setSize(width,height,false);
      draw();
    }
    const resizeObserver=new ResizeObserver(resize);
    resizeObserver.observe(host);
    const viewObserver=new IntersectionObserver(entries=>{
      visible=entries.some(entry=>entry.isIntersecting);resume();
    },{threshold:.05});
    viewObserver.observe(host);
    const stage=host.closest('.hero-visual');
    const move=(event:Event)=>{
      const pointer=event as PointerEvent;
      if(pointer.pointerType!=='mouse'||!stage)return;
      const rect=stage.getBoundingClientRect();
      aim.set((pointer.clientX-rect.left)/rect.width*2-1,(pointer.clientY-rect.top)/rect.height*2-1);
    };
    const leave=()=>aim.set(0,0);
    const contextLost=(event:Event)=>{event.preventDefault();onUnavailable(true);};
    const onThemeChange=(event:Event)=>{
      const dark=(event as CustomEvent<string>).detail==='dark'||document.documentElement.dataset.theme==='dark';
      fog.color.setHex(dark?0x0A0A0A:0x181715);
      hemi.color.setHex(dark?0xffffff:0xfaf8f3);
      hemi.groundColor.setHex(dark?0x383838:0x3e3b36);
      bounce.color.setHex(dark?0xd4d4d4:0xc5a059);
      draw();
    };
    stage?.addEventListener('pointermove',move,{passive:true});
    stage?.addEventListener('pointerleave',leave);
    window.addEventListener('zyntek-theme-change',onThemeChange);
    document.addEventListener('visibilitychange',resume);
    renderer.domElement.addEventListener('webglcontextlost',contextLost);
    resize();
    return ()=>{
      cancelAnimationFrame(frame);
      viewObserver.disconnect();
      resizeObserver.disconnect();
      stage?.removeEventListener('pointermove',move);
      stage?.removeEventListener('pointerleave',leave);
      window.removeEventListener('zyntek-theme-change',onThemeChange);
      document.removeEventListener('visibilitychange',resume);
      renderer.domElement.removeEventListener('webglcontextlost',contextLost);
      dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  },[onUnavailable,onReady]);
  return <div className={'warehouse-hero-scene'+(drawn?' is-ready':'')} ref={mount}/>;
}
