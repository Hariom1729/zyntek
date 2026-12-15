'use client';

import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {Box,Check,Clock3,Compass,Eye,Layers,Lock,MapPin,Maximize2,RotateCcw,ShieldAlert,X} from 'lucide-react';
import {cubicFeet,inr,palletFillCount,projectLayoutUnitTo3D,resolveUnitHierarchy,squareFeet,statusLabel,typeLabel,type Layout,type Position,type PositionInventory,type Selection,type UnitState} from '@shared/space-utils';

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

function createWebGLRenderer():THREE.WebGLRenderer|null {
  for(const opts of [
    {antialias:true,powerPreference:'default' as WebGLPowerPreference},
    {antialias:false},
  ]){
    try{
      return new THREE.WebGLRenderer(opts);
    }catch{}
  }
  return null;
}

type SoftCamera={
  yaw:number;
  pitch:number;
  distance:number;
  target:THREE.Vector3;
};

type SoftGoal={
  start:SoftCamera;
  end:SoftCamera;
  startedAt:number;
  duration:number;
};

function mountSoftware3DScene(opts:{
  container:HTMLElement;
  layout:Layout;
  title:string;
  mini:boolean;
  initialDark:boolean;
  statesRef:React.RefObject<Record<string,UnitState>>;
  occupancyRef:React.RefObject<Record<string,PositionInventory>|undefined>;
  selectedRef:React.RefObject<string[]>;
  visibleRef:React.RefObject<Set<string>|undefined>;
  vacantOnlyRef:React.RefObject<boolean>;
  lockedRef:React.RefObject<boolean>;
  onSelectRef:React.RefObject<((code:string)=>void)|undefined>;
  onInspectRef:React.RefObject<((code:string)=>void)|undefined>;
  setHovered:(value:HoveredUnit|null)=>void;
  setInspectedCode:(code:string)=>void;
  setAnnouncement:(text:string)=>void;
  sceneApiRef:React.MutableRefObject<{
    focusUnit:(code:string)=>void;
    focusArea:(label:string)=>void;
    resetView:()=>void;
    zoomBy:(factor:number)=>void;
    syncVisuals:()=>void;
    updateTheme:(dark:boolean)=>void;
  }|null>;
}) {
  const {
    container,layout,title,mini,initialDark,statesRef,occupancyRef,selectedRef,visibleRef,vacantOnlyRef,
    lockedRef,onSelectRef,onInspectRef,setHovered,setInspectedCode,setAnnouncement,sceneApiRef,
  }=opts;

  const canvas=document.createElement('canvas');
  canvas.className='warehouse-3d-canvas';
  canvas.setAttribute('aria-label',`${title} 3D warehouse scene`);
  container.innerHTML='';
  container.appendChild(canvas);
  const ctx=canvas.getContext('2d');

  const worldWidth=Math.max(12,layout.width*WORLD_SCALE);
  const worldDepth=Math.max(10,layout.height*WORLD_SCALE);
  const maxSpan=Math.max(worldWidth,worldDepth);
  const halfW=layout.width/2,halfH=layout.height/2;

  const camera=new THREE.PerspectiveCamera(42,1,0.2,Math.max(240,maxSpan*6));
  const overviewCam:SoftCamera={
    yaw:0.68,
    pitch:0.62,
    distance:maxSpan*1.12,
    target:new THREE.Vector3(0,0.4,0),
  };
  let cam:SoftCamera={
    yaw:overviewCam.yaw,pitch:overviewCam.pitch,distance:overviewCam.distance,target:overviewCam.target.clone(),
  };
  let goal:SoftGoal|null=null;
  let dark=initialDark;
  let hoveredCode='';
  let hitPolys:{code:string;cx:number;cy:number;rx:number;ry:number;depth:number}[]=[];

  const loadingCenters:THREE.Vector3[]=[];
  const zoneCenters=new Map<string,THREE.Vector3>();
  for(const area of layout.areas){
    const ax=(area.x+area.w/2-halfW)*WORLD_SCALE;
    const az=(area.y+area.h/2-halfH)*WORLD_SCALE;
    const shortLabel=area.label.split('·')[0].trim();
    if(area.kind==='loading')loadingCenters.push(new THREE.Vector3(ax,0.1,az));
    if(area.kind==='zone'||area.kind==='loading')zoneCenters.set(shortLabel,new THREE.Vector3(ax,0,az));
  }

  const unitBoxes=layout.units.map(unit=>({
    unit,
    box:projectLayoutUnitTo3D(layout,unit,WORLD_SCALE),
  }));
  const byCode=new Map(unitBoxes.map(item=>[item.unit.code,item]));

  if(mini&&selectedRef.current.length){
    const first=byCode.get(selectedRef.current[selectedRef.current.length-1]);
    if(first){
      cam={
        yaw:0.72,pitch:0.56,distance:Math.max(7.2,Math.max(first.box.width,first.box.depth)*3.6),
        target:new THREE.Vector3(first.box.cx,first.box.height*0.42,first.box.cz),
      };
    }
  }

  function glide(next:SoftCamera,duration=500){
    goal={
      start:{yaw:cam.yaw,pitch:cam.pitch,distance:cam.distance,target:cam.target.clone()},
      end:{yaw:next.yaw,pitch:next.pitch,distance:next.distance,target:next.target.clone()},
      startedAt:performance.now(),
      duration,
    };
  }

  function proj(x:number,y:number,z:number,w:number,h:number){
    const v=new THREE.Vector3(x,y,z).project(camera);
    if(v.z<-1||v.z>1)return null;
    return {x:(v.x*0.5+0.5)*w,y:(-v.y*0.5+0.5)*h,z:v.z};
  }

  function drawQuad(pts:({x:number;y:number}|null)[],fill:string,stroke?:string,lineWidth=1){
    if(!ctx||pts.some(p=>!p))return;
    const valid=pts as {x:number;y:number}[];
    ctx.beginPath();
    ctx.moveTo(valid[0].x,valid[0].y);
    for(let i=1;i<valid.length;i++)ctx.lineTo(valid[i].x,valid[i].y);
    ctx.closePath();
    ctx.fillStyle=fill;
    ctx.fill();
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lineWidth;ctx.stroke();}
  }

  function draw3DBox(cx:number,cy:number,cz:number,sx:number,sy:number,sz:number,rot:number,
    colors:{top:string;sideA:string;sideB:string;stroke?:string},w:number,h:number){
    const cos=Math.cos(rot),sin=Math.sin(rot);
    const pt=(lx:number,ly:number,lz:number)=>proj(cx+lx*cos-lz*sin,cy+ly,cz+lx*sin+lz*cos,w,h);
    const hx=sx/2,hy=sy/2,hz=sz/2;
    const p000=pt(-hx,-hy,-hz),p100=pt(hx,-hy,-hz),p101=pt(hx,-hy,hz),p001=pt(-hx,-hy,hz);
    const p010=pt(-hx,hy,-hz),p110=pt(hx,hy,-hz),p111=pt(hx,hy,hz),p011=pt(-hx,hy,hz);
    const camLocal=new THREE.Vector3(camera.position.x-cx,0,camera.position.z-cz);
    const nxPos=camLocal.x*cos+camLocal.z*sin>0;
    const nzPos=-camLocal.x*sin+camLocal.z*cos>0;
    if(nxPos)drawQuad([p100,p101,p111,p110],colors.sideA,colors.stroke);
    else drawQuad([p001,p000,p010,p011],colors.sideA,colors.stroke);
    if(nzPos)drawQuad([p001,p101,p111,p011],colors.sideB,colors.stroke);
    else drawQuad([p100,p000,p010,p110],colors.sideB,colors.stroke);
    drawQuad([p010,p110,p111,p011],colors.top,colors.stroke);
  }

  let dirty=true;
  const renderFrame=(now:number)=>{
    if(!ctx)return;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.save();
    ctx.scale(dpr,dpr);

    if(goal){
      const raw=Math.min(1,(now-goal.startedAt)/goal.duration);
      const t=1-Math.pow(1-raw,3);
      cam.yaw=goal.start.yaw+(goal.end.yaw-goal.start.yaw)*t;
      cam.pitch=goal.start.pitch+(goal.end.pitch-goal.start.pitch)*t;
      cam.distance=goal.start.distance+(goal.end.distance-goal.start.distance)*t;
      cam.target.lerpVectors(goal.start.target,goal.end.target,t);
      if(raw>=1)goal=null;
    }

    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    const horizDist=Math.cos(cam.pitch)*cam.distance;
    camera.position.set(
      cam.target.x+Math.sin(cam.yaw)*horizDist,
      cam.target.y+Math.sin(cam.pitch)*cam.distance,
      cam.target.z+Math.cos(cam.yaw)*horizDist
    );
    camera.lookAt(cam.target);
    camera.updateMatrixWorld();

    // Backdrop
    ctx.fillStyle=dark?'#111318':'#F2F0EA';
    ctx.fillRect(0,0,w,h);

    // Concrete slab + apron
    draw3DBox(0,-0.16,0,worldWidth,0.28,worldDepth,0,{
      top:dark?'#1e232c':'#E5E3DD',sideA:dark?'#14171d':'#CFCBC2',sideB:dark?'#181c23':'#DCD9D0',
    },w,h);

    // Grid lines
    ctx.strokeStyle=dark?'rgba(255,255,255,0.06)':'rgba(100,116,139,0.2)';
    ctx.lineWidth=1;
    const step=2.5;
    for(let x=-worldWidth/2;x<=worldWidth/2;x+=step){
      const a=proj(x,0.01,-worldDepth/2,w,h),b=proj(x,0.01,worldDepth/2,w,h);
      if(a&&b){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
    }
    for(let z=-worldDepth/2;z<=worldDepth/2;z+=step){
      const a=proj(-worldWidth/2,0.01,z,w,h),b=proj(worldWidth/2,0.01,z,w,h);
      if(a&&b){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
    }

    // Areas & dock doors
    for(const area of layout.areas){
      const ax=(area.x+area.w/2-halfW)*WORLD_SCALE,az=(area.y+area.h/2-halfH)*WORLD_SCALE;
      const aw=Math.max(0.8,area.w*WORLD_SCALE),ad=Math.max(0.8,area.h*WORLD_SCALE);
      const rot=-(area.rotation*Math.PI)/180,cos=Math.cos(rot),sin=Math.sin(rot);
      const corners=[[ -aw/2,-ad/2],[aw/2,-ad/2],[aw/2,ad/2],[-aw/2,ad/2]].map(([lx,lz])=>proj(ax+lx*cos-lz*sin,0.02,az+lx*sin+lz*cos,w,h));
      const padColor=area.kind==='aisle'?(dark?'rgba(45,52,64,0.85)':'rgba(229,227,221,0.92)'):area.kind==='loading'?'rgba(245,158,11,0.18)':area.kind==='emergency'?'rgba(239,68,68,0.16)':(dark?'rgba(255,255,255,0.08)':'rgba(197,160,89,0.14)');
      drawQuad(corners,padColor,dark?'rgba(255,255,255,0.14)':'rgba(100,116,139,0.28)',1);
      if(area.kind==='loading'){
        draw3DBox(ax,1.2,az+ad*0.35,Math.min(aw*0.5,2.2),2.4,0.22,rot,{top:'#475569',sideA:'#334155',sideB:'#1e293b'},w,h);
      }
    }

    const currStates=statesRef.current;
    const currOcc=occupancyRef.current;
    const currSelected=new Set(selectedRef.current);
    const currVisible=visibleRef.current;
    const onlyVacant=vacantOnlyRef.current;

    // Dock path line to last selected unit
    let pinnedBox:ReturnType<typeof projectLayoutUnitTo3D>|undefined;
    if(selectedRef.current.length){
      const lastSelected=byCode.get(selectedRef.current[selectedRef.current.length-1]);
      if(lastSelected)pinnedBox=lastSelected.box;
    }
    if(pinnedBox&&loadingCenters.length){
      const s=proj(loadingCenters[0].x,0.08,loadingCenters[0].z,w,h);
      const m=proj(loadingCenters[0].x,0.08,pinnedBox.cz,w,h);
      const e=proj(pinnedBox.cx,0.08,pinnedBox.cz,w,h);
      if(s&&m&&e){
        ctx.save();ctx.setLineDash([7,5]);ctx.strokeStyle='#C5A059';ctx.lineWidth=2.5;
        ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(m.x,m.y);ctx.lineTo(e.x,e.y);ctx.stroke();ctx.restore();
      }
    }

    // Depth sort racks far-to-near
    const sorted=unitBoxes
      .filter(({unit})=>!currVisible||currVisible.has(unit.code)||currSelected.has(unit.code))
      .map(item=>({...item,dist:camera.position.distanceToSquared(new THREE.Vector3(item.box.cx,item.box.height/2,item.box.cz))}))
      .sort((a,b)=>b.dist-a.dist);

    const nextHits:{code:string;cx:number;cy:number;rx:number;ry:number;depth:number}[]=[];
    const pulse=1+Math.sin(now*0.004)*0.1;

    for(const {unit,box} of sorted){
      const st=currStates[unit.code]??(unit.state==='open'?'unavailable':unit.state);
      const sel=currSelected.has(unit.code);
      const isHover=hoveredCode===unit.code;
      const dimmed=onlyVacant&&st!=='available'&&!sel;

      const inv=currOcc?.[unit.code];
      const stored=inv?.storedUnits??0;
      const cap=inv?.capacityUnits??Math.max(1,unit.capacity);
      const fill=stored>0?palletFillCount(stored,cap,6):(st==='occupied'?3:0);

      // Base indicator pad
      const hw=box.width/2,hd=box.depth/2,cos=Math.cos(box.rotationRad),sin=Math.sin(box.rotationRad);
      const padPts=[[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([lx,lz])=>proj(box.cx+lx*cos-lz*sin,0.03,box.cz+lx*sin+lz*cos,w,h));
      const floorTint=sel?'rgba(197,160,89,0.58)':st==='available'?'rgba(16,185,129,0.34)':st==='held'?'rgba(245,158,11,0.36)':st==='occupied'?'rgba(239,68,68,0.28)':'rgba(100,116,139,0.28)';
      const edgeTint=isHover?'#ffffff':sel?'#C5A059':st==='available'?'#10b981':st==='held'?'#f59e0b':st==='occupied'?'#ef4444':'#64748b';
      drawQuad(padPts,dimmed?'rgba(100,116,139,0.08)':floorTint,edgeTint,isHover||sel?2.2:1.3);

      // Rack frame uprights & shelf tiers
      const postColor=dimmed?'rgba(100,116,139,0.25)':(dark?'#64748b':'#475569');
      ctx.strokeStyle=postColor;ctx.lineWidth=1.4;
      for(const [lx,lz] of [[-hw+0.05,-hd+0.05],[hw-0.05,-hd+0.05],[hw-0.05,hd-0.05],[-hw+0.05,hd-0.05]]){
        const b=proj(box.cx+lx*cos-lz*sin,0.04,box.cz+lx*sin+lz*cos,w,h);
        const t=proj(box.cx+lx*cos-lz*sin,box.height,box.cz+lx*sin+lz*cos,w,h);
        if(b&&t){ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(t.x,t.y);ctx.stroke();}
      }
      const tierStep=(box.height-0.3)/Math.max(1,box.tiers);
      for(let t=1;t<=box.tiers;t++){
        const ty=0.16+t*tierStep;
        const tPts=[[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([lx,lz])=>proj(box.cx+lx*cos-lz*sin,ty,box.cz+lx*sin+lz*cos,w,h));
        drawQuad(tPts,'rgba(51,65,85,0.2)',edgeTint,t===box.tiers?(isHover||sel?2:1):0.8);
      }

      // Proportional pallets & cartons
      if(!dimmed&&fill>0){
        const rows=Math.min(3,Math.max(2,box.tiers));
        for(let s=0;s<fill;s++){
          const tier=Math.floor(s/2)%rows,col=s%2;
          const sy=0.22+tier*tierStep,sx=(col===0?-0.21:0.21)*box.width;
          const pw=box.width*0.36,pd=box.depth*0.62,ch=Math.min(tierStep*0.62,0.65);
          const wx=box.cx+sx*cos,wz=box.cz+sx*sin;
          draw3DBox(wx,sy+0.04,wz,pw,0.08,pd,box.rotationRad,{top:'#b48356',sideA:'#926339',sideB:'#784f2b'},w,h);
          draw3DBox(wx,sy+0.08+ch/2,wz,pw*0.92,ch,pd*0.92,box.rotationRad,
            s%3===1?{top:'#f1f5f9',sideA:'#cbd5e1',sideB:'#94a3b8'}:{top:'#dba972',sideA:'#c0874c',sideB:'#a66d34'},w,h);
        }
      }

      // Held envelope or Reserved/Maintenance barrier
      if(st==='held'&&!dimmed){
        draw3DBox(box.cx,box.height/2,box.cz,box.width*0.9,box.height*0.88,box.depth*0.9,box.rotationRad,{
          top:'rgba(245,158,11,0.22)',sideA:'rgba(245,158,11,0.28)',sideB:'rgba(245,158,11,0.24)',stroke:'#f59e0b',
        },w,h);
      }else if(['maintenance','reserved','unavailable'].includes(st)&&!dimmed){
        draw3DBox(box.cx,0.75,box.cz+hd*0.42,box.width*0.88,0.16,0.08,box.rotationRad,{
          top:'#f59e0b',sideA:'#1f2937',sideB:'#f59e0b',
        },w,h);
      }

      // Available beacon ring or selected diamond pin
      const centerTop=proj(box.cx,box.height*0.5,box.cz,w,h);
      if(st==='available'&&!sel){
        const rPt=proj(box.cx,0.08,box.cz+hd*0.35,w,h);
        if(rPt){
          ctx.beginPath();ctx.arc(rPt.x,rPt.y,Math.max(4,7*pulse),0,Math.PI*2);
          ctx.strokeStyle='#34d399';ctx.lineWidth=2;ctx.stroke();
        }
      }
      if(sel){
        const pinPt=proj(box.cx,box.height+0.65+Math.sin(now*0.0045)*0.1,box.cz,w,h);
        if(pinPt){
          ctx.beginPath();ctx.moveTo(pinPt.x,pinPt.y+9);ctx.lineTo(pinPt.x-7,pinPt.y-5);ctx.lineTo(pinPt.x+7,pinPt.y-5);ctx.closePath();
          ctx.fillStyle='#C5A059';ctx.fill();ctx.strokeStyle='#171717';ctx.lineWidth=1.5;ctx.stroke();
        }
      }

      if(centerTop){
        const radiusPx=Math.max(16,Math.min(44,(box.width*w)/(cam.distance*1.1)));
        nextHits.push({code:unit.code,cx:centerTop.x,cy:centerTop.y,rx:radiusPx,ry:radiusPx*1.1,depth:centerTop.z});
        if(sel||isHover||mini){
          ctx.font='700 11px system-ui,sans-serif';ctx.textAlign='center';
          ctx.fillStyle=dark?'#ffffff':'#111827';
          ctx.fillText(unit.code,centerTop.x,centerTop.y-radiusPx*0.75);
        }
      }
    }
    hitPolys=nextHits;

    // Zone labels
    for(const area of layout.areas){
      if(!['zone','loading'].includes(area.kind))continue;
      const ax=(area.x+area.w/2-halfW)*WORLD_SCALE,az=(area.y+area.h/2-halfH)*WORLD_SCALE;
      const p=proj(ax,area.kind==='zone'?3.8:2.6,az,w,h);
      if(!p)continue;
      const short=area.label.split('·')[0].trim();
      ctx.font='700 11px system-ui,sans-serif';
      const tw=ctx.measureText(short).width+16;
      ctx.fillStyle=dark?'rgba(14,14,14,0.88)':'rgba(255,255,255,0.92)';
      ctx.strokeStyle=dark?'rgba(255,255,255,0.28)':'#806022';ctx.lineWidth=1.2;
      ctx.beginPath();ctx.roundRect(p.x-tw/2,p.y-11,tw,22,8);ctx.fill();ctx.stroke();
      ctx.fillStyle=dark?'#ffffff':'#111827';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(short,p.x,p.y);
    }

    ctx.restore();
    dirty=false;
  };

  let drag:{mode:'orbit'|'pan';x:number;y:number;moved:boolean}|null=null;
  const pickAt=(clientX:number,clientY:number)=>{
    const rect=canvas.getBoundingClientRect();
    const lx=clientX-rect.left,ly=clientY-rect.top;
    let best:string|null=null,bestDist=Infinity;
    for(const item of hitPolys){
      const dx=(lx-item.cx)/item.rx,dy=(ly-item.cy)/item.ry;
      if(dx*dx+dy*dy<=1.2){
        const d=Math.hypot(lx-item.cx,ly-item.cy);
        if(d<bestDist){bestDist=d;best=item.code;}
      }
    }
    return best?{code:best,x:lx,y:ly}:null;
  };

  const onDown=(e:PointerEvent)=>{
    goal=null;
    drag={mode:(e.button===2||e.shiftKey)?'pan':'orbit',x:e.clientX,y:e.clientY,moved:false};
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove=(e:PointerEvent)=>{
    if(drag){
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(Math.hypot(dx,dy)>3)drag.moved=true;
      drag.x=e.clientX;drag.y=e.clientY;
      if(drag.mode==='orbit'){
        cam.yaw-=dx*0.007;
        cam.pitch=THREE.MathUtils.clamp(cam.pitch+dy*0.006,0.18,1.35);
      }else{
        const panScale=cam.distance*0.0018;
        const cos=Math.cos(cam.yaw),sin=Math.sin(cam.yaw);
        cam.target.x-=(dx*cos+dy*sin)*panScale;
        cam.target.z-=(-dx*sin+dy*cos)*panScale;
      }
      dirty=true;
      return;
    }
    const hit=pickAt(e.clientX,e.clientY);
    if(!hit){
      if(hoveredCode){hoveredCode='';canvas.style.cursor='grab';setHovered(null);dirty=true;}
      return;
    }
    if(hoveredCode!==hit.code){hoveredCode=hit.code;dirty=true;}
    canvas.style.cursor='pointer';
    setHovered({code:hit.code,x:hit.x,y:hit.y});
  };
  const onUp=(e:PointerEvent)=>{
    const wasMoved=drag?.moved;
    drag=null;
    if(e.button!==0||wasMoved)return;
    const hit=pickAt(e.clientX,e.clientY);
    if(!hit)return;
    setInspectedCode(hit.code);
    onInspectRef.current?.(hit.code);
    sceneApiRef.current?.focusUnit(hit.code);
    if(!lockedRef.current)onSelectRef.current?.(hit.code);
    const st=statesRef.current[hit.code]??'available';
    setAnnouncement(`${hit.code} (${statusLabel[st]}) selected in 3D view.`);
  };
  const onWheel=(e:WheelEvent)=>{
    e.preventDefault();
    goal=null;
    cam.distance=THREE.MathUtils.clamp(cam.distance*(e.deltaY>0?1.1:0.9),Math.max(3,maxSpan*0.14),maxSpan*2.3);
    dirty=true;
  };
  const onContext=(e:MouseEvent)=>e.preventDefault();
  const onLeave=()=>{hoveredCode='';setHovered(null);dirty=true;};

  canvas.addEventListener('pointerdown',onDown);
  canvas.addEventListener('pointermove',onMove);
  canvas.addEventListener('pointerup',onUp);
  canvas.addEventListener('pointerleave',onLeave);
  canvas.addEventListener('wheel',onWheel,{passive:false});
  canvas.addEventListener('contextmenu',onContext);

  sceneApiRef.current={
    focusUnit(code:string){
      const item=byCode.get(code);if(!item)return;
      glide({yaw:0.7,pitch:0.54,distance:Math.max(6.8,Math.max(item.box.width,item.box.depth)*3.5),target:new THREE.Vector3(item.box.cx,item.box.height*0.42,item.box.cz)});
    },
    focusArea(label:string){
      const vec=zoneCenters.get(label);if(!vec)return;
      glide({yaw:0.65,pitch:0.62,distance:Math.max(10,maxSpan*0.46),target:new THREE.Vector3(vec.x,0.5,vec.z)});
    },
    resetView(){glide(overviewCam);},
    zoomBy(factor:number){
      glide({...cam,distance:THREE.MathUtils.clamp(cam.distance*factor,Math.max(3,maxSpan*0.14),maxSpan*2.3)},260);
    },
    syncVisuals(){dirty=true;},
    updateTheme(isDark:boolean){dark=isDark;dirty=true;},
  };

  const resizeObserver=new ResizeObserver(()=>{dirty=true;});
  resizeObserver.observe(container);

  const reduceMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
  let raf=0;
  const tick=(now:number)=>{
    raf=requestAnimationFrame(tick);
    if(document.hidden)return;
    const shouldAnimate=!reduceMotion&&(!mini&&(dirty||goal||selectedRef.current.length>0));
    if(dirty||goal||shouldAnimate){
      renderFrame(now);
      dirty=false;
    }
  };
  raf=requestAnimationFrame(tick);

  return ()=>{
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    canvas.removeEventListener('pointerdown',onDown);
    canvas.removeEventListener('pointermove',onMove);
    canvas.removeEventListener('pointerup',onUp);
    canvas.removeEventListener('pointerleave',onLeave);
    canvas.removeEventListener('wheel',onWheel);
    canvas.removeEventListener('contextmenu',onContext);
    canvas.remove();
    sceneApiRef.current=null;
  };
}

const WORLD_SCALE=0.04;
const money=(rupees:number)=>inr(Math.round(rupees*100));

function makeSignTexture(label:string,dark:boolean,accent='#C5A059') {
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
  const [calloutDismissed,setCalloutDismissed]=useState(false);
  const [vacantOnlyView,setVacantOnlyView]=useState(false);
  const [activeZone,setActiveZone]=useState<string>('overview');
  const [announcement,setAnnouncement]=useState('');
  const [darkTheme,setDarkTheme]=useState(false);

  const openInspector=useCallback((code:string)=>{
    setInspectedCode(code);
    setCalloutDismissed(!code);
  },[]);

  const closeInspector=useCallback(()=>{
    setInspectedCode('');
    setCalloutDismissed(true);
    onInspectRef.current?.('');
  },[]);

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
    if(mini||calloutDismissed)return '';
    if(focusedCode&&unitByCode.has(focusedCode))return focusedCode;
    if(inspectedCode&&unitByCode.has(inspectedCode))return inspectedCode;
    if(selectedCodes.length){
      const last=selectedCodes[selectedCodes.length-1];
      if(unitByCode.has(last))return last;
    }
    return '';
  },[mini,calloutDismissed,focusedCode,inspectedCode,selectedCodes,unitByCode]);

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

    const isDarkInitially=document.documentElement.getAttribute('data-theme')==='dark';
    const renderer=createWebGLRenderer();
    if(!renderer){
      return mountSoftware3DScene({
        container,layout,title,mini,initialDark:isDarkInitially,
        statesRef,occupancyRef,selectedRef,visibleRef,vacantOnlyRef,lockedRef,
        onSelectRef,onInspectRef,setHovered,setInspectedCode:openInspector,setAnnouncement,sceneApiRef,
      });
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.06;
    renderer.domElement.className='warehouse-3d-canvas';
    renderer.domElement.setAttribute('aria-label',`${title} 3D warehouse scene`);
    container.innerHTML='';
    container.appendChild(renderer.domElement);
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(isDarkInitially?0x111318:0xf2f0ea);
    scene.fog=new THREE.FogExp2(isDarkInitially?0x111318:0xf2f0ea,0.0085);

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

    const concreteMat=trackMat(new THREE.MeshStandardMaterial({color:isDarkInitially?0x1b1f26:0xe5e3dd,roughness:0.88,metalness:0.05}));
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
        const frameColor=area.kind==='emergency'?0xef4444:0x262626;
        const portalMat=trackMat(new THREE.MeshStandardMaterial({color:frameColor,roughness:0.45,metalness:0.35}));
        const lintel=new THREE.Mesh(unitBoxGeo,portalMat);
        lintel.position.set(ax,2.25,az);
        lintel.scale.set(Math.min(aw*0.65,2.4),0.2,0.24);
        world.add(lintel);
      }

      const shortLabel=area.label.split('·')[0].trim();
      if(area.kind==='zone'||area.kind==='loading')zoneCenters.set(shortLabel,new THREE.Vector3(ax,0,az));

      if(['zone','loading','entrance','emergency'].includes(area.kind)){
        const accent=area.kind==='emergency'?'#dc2626':area.kind==='loading'?'#d97706':'#C5A059';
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
      const beamMatLocal=trackMat(new THREE.MeshBasicMaterial({color:0xc5a059,transparent:true,opacity:0.22,depthWrite:false,side:THREE.DoubleSide}));
      const beam=new THREE.Mesh(beaconBeamGeo,beamMatLocal);
      beam.position.set(0,box.height*0.6,0);
      beam.scale.set(box.width*0.65,box.height*1.1,box.depth*0.65);
      selectedPin.add(beam);
      const pinHeadMat=trackMat(new THREE.MeshStandardMaterial({color:0xc5a059,emissive:0x806022,emissiveIntensity:0.4,roughness:0.25}));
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
    const routeMat=trackMat(new THREE.LineDashedMaterial({color:0x806022,dashSize:0.45,gapSize:0.25,transparent:true,opacity:0.9}));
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
          v.floorMat.color.setHex(0xc5a059);
          v.floorMat.opacity=0.62;
          v.frameMat.color.setHex(0x806022);
          v.frameMat.opacity=1;
          v.beaconMesh.visible=true;
          v.beaconMat.color.setHex(0xc5a059);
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
      openInspector(hit.code);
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

    const onContextLost=(event:Event)=>{
      event.preventDefault();
      cancelAnimationFrame(rafId);
      setAnnouncement('3D GPU context lost — falling back cleanly.');
    };
    renderer.domElement.addEventListener('pointermove',onPointerMove);
    renderer.domElement.addEventListener('pointerdown',onPointerDown);
    renderer.domElement.addEventListener('pointerup',onPointerUp);
    renderer.domElement.addEventListener('pointerleave',onPointerLeave);
    renderer.domElement.addEventListener('webglcontextlost',onContextLost);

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
        scene.background=new THREE.Color(dark?0x111318:0xf2f0ea);
        if(scene.fog instanceof THREE.FogExp2)scene.fog.color.setHex(dark?0x111318:0xf2f0ea);
        concreteMat.color.setHex(dark?0x1b1f26:0xe5e3dd);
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
      renderer.domElement.removeEventListener('webglcontextlost',onContextLost);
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
    if(focusedCode){
      setCalloutDismissed(false);
      sceneApiRef.current?.focusUnit(focusedCode);
    }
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
    if(event.key==='Escape'&&activePinnedCode){
      event.preventDefault();
      closeInspector();
      return;
    }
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

    {/* Exact Storage Location Pin & Live Capacity Inspector Card (hidden in mini preview; dismissible in full 3D view) */}
    {!mini&&!calloutDismissed&&pinnedUnit&&pinnedInv&&pinnedHierarchy&&<div className="warehouse-3d-callout">
      <div className="warehouse-3d-callout-head">
        <div>
          <small className="card-meta-inline" style={{display:'inline-flex',alignItems:'center',gap:5}}><MapPin size={12}/> Exact storage location</small>
          <strong>{pinnedUnit.code} · {typeLabel[pinnedUnit.type]}</strong>
        </div>
        <div className="warehouse-3d-callout-actions">
          <span className={'space-status state-'+(pinnedSelected?'selected':pinnedState)}>
            {pinnedSelected?<><Check size={11}/> Selected</>:pinnedState==='held'?<><Clock3 size={11}/> {statusLabel[pinnedState]}</>:pinnedState==='occupied'?<><Lock size={11}/> {statusLabel[pinnedState]}</>:pinnedState==='reserved'?<><ShieldAlert size={11}/> {statusLabel[pinnedState]}</>:statusLabel[pinnedState]}
          </span>
          <button type="button" className="icon-btn warehouse-3d-close" aria-label="Close slot inspector"
            onClick={closeInspector}><X size={15}/></button>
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
          onClick={()=>{
            const removing=pinnedSelected;
            onSelectUnit?.(pinnedUnit.code);
            if(removing)closeInspector();
          }}>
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
