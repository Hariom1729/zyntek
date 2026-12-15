'use client';

import {useEffect,useRef,useState,type RefObject} from 'react';
import * as THREE from 'three';
import type {VoiceState} from '@ml/client/use-assistant-voice';

const surface=(color:string,roughness=.72)=>new THREE.MeshStandardMaterial({color,roughness});
const damp=(from:number,to:number,step:number)=>from+(to-from)*step;

function createZeni() {
  const group=new THREE.Group(),head=new THREE.Group();
  const sphere=new THREE.SphereGeometry(1,32,24);
  const skin=surface('#ffe8c6'),ear=surface('#f4d2af'),cheek=surface('#f7c7aa');
  const jacket=surface('#4947bb'),seam=surface('#7774e4'),lining=surface('#302875');
  const glove=surface('#faf2e8'),sole=surface('#aaa9ca'),boot=surface('#dcdaf3');
  const eye=surface('#201328',.42),light=new THREE.MeshBasicMaterial({color:'#fff6e9'});
  const blush=surface('#df9c89'),mouthInk=surface('#532b42'),mouthInterior=surface('#3d1b32');
  const rib=surface('#9187ff'),emblem=surface('#ddd8ff');
  function oval(parent:THREE.Object3D,mat:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number) {
    const mesh=new THREE.Mesh(sphere,mat);
    mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);parent.add(mesh);return mesh;
  }
  function line(parent:THREE.Object3D,mat:THREE.Material,points:number[][],radius:number) {
    const path=new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
    parent.add(new THREE.Mesh(new THREE.TubeGeometry(path,18,radius,7,false),mat));
  }

  // The body is a matte warehouse vest over a warm ivory base.
  oval(group,lining,0,.94,0,.57,.62,.4);
  oval(group,jacket,0,1.32,0,.73,.76,.46);
  oval(group,lining,0,1.93,.052,.42,.19,.34);
  oval(group,glove,0,1.985,.255,.26,.118,.119);
  line(group,seam,[[-.46,1.74,.346],[-.31,1.58,.424],[0,1.35,.451],[.31,1.58,.424],[.46,1.74,.346]],.026);
  line(group,lining,[[0,1.38,.46],[0,.97,.433],[0,.72,.333]],.018);
  line(group,rib,[[-.51,.93,.305],[-.39,.90,.366],[-.24,.92,.405]],.026);
  line(group,rib,[[.24,.92,.404],[.39,.90,.366],[.51,.93,.305]],.026);
  // The emblem is three stacked, folded edges on the chest.
  for(const offset of [0,.067,.134])line(group,emblem,[[.26,1.44+offset,.413],[.355,1.39+offset,.393],[.444,1.44+offset,.365]],.013);

  const arms:[THREE.Group,number][]=[];
  for(const side of [-1,1]) {
    const arm=new THREE.Group();arm.position.set(side*.58,1.59,.025);group.add(arm);arms.push([arm,side]);
    oval(arm,lining,side*.145,-.18,0,.22,.37,.226);
    oval(arm,glove,side*.255,-.44,.078,.19,.265,.198);
    oval(arm,skin,side*.28,-.61,.14,.16,.139,.161);
    oval(group,jacket,side*.315,.52,0,.25,.386,.253);
    oval(group,sole,side*.331,.155,.19,.32,.127,.44);
    oval(group,boot,side*.331,.226,.205,.316,.18,.437);
    line(group,glove,[[side*.53,.243,.49],[side*.337,.279,.587],[side*.16,.248,.511]],.017);
  }

  head.position.set(0,2.785,0);group.add(head);
  oval(head,ear,-1.033,-.103,.005,.23,.306,.271);
  oval(head,ear,1.033,-.103,.005,.23,.306,.271);
  oval(head,skin,0,0,0,1.155,.903,.769);
  oval(head,cheek,-.649,-.201,.617,.128,.053,.016).rotation.z=.12;
  oval(head,cheek,.649,-.201,.617,.128,.053,.016).rotation.z=-.12;

  const eyes:THREE.Group[]=[],brows:THREE.Group[]=[];
  for(const side of [-1,1]) {
    const shape=new THREE.Group();shape.position.set(side*.403,.088,.715);shape.rotation.z=side*.10;head.add(shape);
    oval(shape,eye,0,0,0,.145,.191,.060);
    oval(shape,light,-.038,.069,.051,.036,.039,.015);
    oval(shape,light,.036,-.062,.051,.015,.016,.009);
    eyes.push(shape);
    const brow=new THREE.Group();brow.position.set(side*.409,.345,.659);head.add(brow);brows.push(brow);
    line(brow,blush,[[-.115,-.014,0],[0,.026,.012],[.105,-.002,0]],.017);
  }
  oval(head,skin,0,-.113,.759,.107,.071,.082);
  const smile=new THREE.Group();head.add(smile);
  line(smile,mouthInk,[[-.187,-.278,.724],[-.09,-.339,.725],[0,-.352,.730],[.09,-.339,.725],[.187,-.278,.724]],.023);
  const open=oval(head,mouthInterior,0,-.316,.736,.137,.045,.022);
  const lower=oval(head,blush,0,-.346,.754,.071,.013,.007);
  open.visible=lower.visible=false;
  return {group,head,arms,eyes,brows,smile,open,lower};
}

function addContactShadow(scene:THREE.Scene) {
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const gradient=ctx.createRadialGradient(64,64,8,64,64,60);
  gradient.addColorStop(0,'rgba(18,18,18,.33)');gradient.addColorStop(.5,'rgba(18,18,18,.16)');gradient.addColorStop(1,'rgba(18,18,18,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const texture=new THREE.CanvasTexture(canvas);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(3.04,1.75),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.set(0,.005,.12);scene.add(shadow);
  return texture;
}

function Fallback({state,mouth}:{state:VoiceState;mouth:RefObject<number>}) {
  const art=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(state!=='speaking'){art.current?.style.setProperty('--zeni-mouth','0');return;}
    let frame=0;
    const animate=()=>{art.current?.style.setProperty('--zeni-mouth',String(mouth.current));frame=requestAnimationFrame(animate);};
    animate();return ()=>cancelAnimationFrame(frame);
  },[state,mouth]);
  return <div className="zeni-figure" data-pose={state} ref={art} aria-hidden="true">
    <div className="zeni-drawn">
      <i className="zeni-shadow"/><i className="zeni-shoe left"/><i className="zeni-shoe right"/>
      <i className="zeni-arm left"/><i className="zeni-arm right"/>
      <div className="zeni-vest"><i className="zeni-pocket left"/><i className="zeni-pocket right"/><i className="zeni-emblem"><b/><b/><b/></i></div>
      <div className="zeni-face"><i className="zeni-ear left"/><i className="zeni-ear right"/>
        <i className="zeni-brow left"/><i className="zeni-brow right"/><i className="zeni-eye left"/><i className="zeni-eye right"/>
        <i className="zeni-cheek left"/><i className="zeni-cheek right"/><i className="zeni-nose"/><i className="zeni-smile"/><i className="zeni-drawn-mouth"/>
      </div>
    </div>
  </div>;
}

export function ZeniCharacter({state,mouth}:{state:VoiceState;mouth:RefObject<number>}) {
  const target=useRef<HTMLDivElement>(null);
  const pose=useRef(state);
  const [rendered,setRendered]=useState(false);
  useEffect(()=>{pose.current=state;},[state]);
  useEffect(()=>{
    const element=target.current;
    if(!element)return;
    let renderer:THREE.WebGLRenderer;
    try {
      renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
    } catch {return;}
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.65));
    renderer.setClearColor(0xffffff,0);
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.18;
    const scene=new THREE.Scene();
    const camera=new THREE.OrthographicCamera();
    camera.position.set(.12,2.58,6.9);camera.lookAt(0,1.83,0);
    const ambient=new THREE.HemisphereLight('#fff8e8','#9b90c1',2.25);scene.add(ambient);
    const key=new THREE.DirectionalLight('#fff1dd',2.1);key.position.set(-3,5,4);scene.add(key);
    const fill=new THREE.DirectionalLight('#e4e9ff',1.15);fill.position.set(4,3,1);scene.add(fill);
    const rim=new THREE.DirectionalLight('#c5c9ff',.65);rim.position.set(0,4,-4);scene.add(rim);
    const zeni=createZeni();
    scene.add(zeni.group);
    const characterColors=new Map<THREE.Color,THREE.Color>();
    zeni.group.traverse(object=>{
      if(object instanceof THREE.Mesh&&object.material.color) {
        const color:THREE.Color=object.material.color;
        if(!characterColors.has(color))characterColors.set(color,color.clone());
      }
    });
    const updatePalette=()=>{
      const dark=document.documentElement.dataset.theme==='dark';
      for(const [color,original] of characterColors) {
        const luminance=original.r*.2126+original.g*.7152+original.b*.0722;
        if(dark)color.setRGB(luminance,luminance,luminance);
        else color.copy(original);
      }
      ambient.color.set(dark?'#f8f8f8':'#fff8e8');
      ambient.groundColor.set(dark?'#a5a5a5':'#9b90c1');
      key.color.set(dark?'#ffffff':'#fff1dd');
      fill.color.set(dark?'#e0e0e0':'#e4e9ff');
      rim.color.set(dark?'#bfbfbf':'#c5c9ff');
    };
    updatePalette();
    const themeObserver=new MutationObserver(updatePalette);
    themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    const shadow=addContactShadow(scene);
    element.appendChild(renderer.domElement);
    const sizing=()=>{
      const {width,height}=element.getBoundingClientRect();
      if(width<1||height<1)return;
      const scale=Math.max(4.18,3.04*height/width),half=scale/2;
      camera.left=-half*width/height;camera.right=-camera.left;camera.bottom=-half;camera.top=half;
      camera.updateProjectionMatrix();renderer.setSize(width,height,false);
    };
    const observer=new ResizeObserver(sizing);observer.observe(element);sizing();
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame=0,nextBlink=3.6,blinkAt=-2,painted=false;
    const started=performance.now();
    const animate=(time:number)=>{
      const seconds=(time-started)/1000;
      const listening=pose.current==='listening'||pose.current==='interrupted',looking=pose.current==='lookup',speaking=pose.current==='speaking';
      if(seconds>nextBlink&&!reduced.matches){blinkAt=seconds;nextBlink=seconds+3.8+Math.random()*2;}
      const blink=Math.max(.09,1-Math.max(0,1-Math.abs((seconds-blinkAt)-.10)/.10));
      const idle=reduced.matches?0:Math.sin(seconds*1.65);
      zeni.group.position.y=idle*.023;zeni.group.rotation.y=damp(zeni.group.rotation.y,looking?.14:idle*.035,.055);
      zeni.head.rotation.z=damp(zeni.head.rotation.z,reduced.matches?0:listening?-.082:looking?.10:idle*.028,.077);
      zeni.head.rotation.x=damp(zeni.head.rotation.x,reduced.matches?0:looking?-.11:listening?.038:0,.08);
      for(const [arm,side] of zeni.arms)arm.rotation.z=side*(.137+idle*.033+(speaking&&!reduced.matches?.065:0));
      for(const eyes of zeni.eyes)eyes.scale.y=blink;
      for(const brow of zeni.brows)brow.scale.y=looking?1.25:1;
      const opening=speaking?mouth.current:0;
      zeni.open.visible=zeni.lower.visible=opening>.038;zeni.smile.visible=opening<=.038;
      zeni.open.scale.y=.029+opening*.102;
      zeni.open.scale.x=.105+opening*.064;
      zeni.lower.position.y=-.32-opening*.061;
      renderer.render(scene,camera);
      if(!painted){painted=true;setRendered(true);}
      frame=requestAnimationFrame(animate);
    };
    frame=requestAnimationFrame(animate);
    function contextLost(event:Event){event.preventDefault();cancelAnimationFrame(frame);setRendered(false);}
    renderer.domElement.addEventListener('webglcontextlost',contextLost);
    return ()=>{
      cancelAnimationFrame(frame);observer.disconnect();themeObserver.disconnect();shadow?.dispose();
      const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
      scene.traverse(object=>{if(object instanceof THREE.Mesh){geometries.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);}});
      geometries.forEach(asset=>asset.dispose());materials.forEach(asset=>asset.dispose());
      renderer.domElement.removeEventListener('webglcontextlost',contextLost);
      renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();
    };
  },[]);
  return <div className="zeni-character" aria-hidden="true">
    {!rendered&&<Fallback state={state} mouth={mouth}/>}
    <div ref={target} className="zeni-renderer" data-rendered={rendered}/>
  </div>;
}

export function ZeniSilhouette() {
  const mouth=useRef(0);
  return <Fallback state="idle" mouth={mouth}/>;
}
