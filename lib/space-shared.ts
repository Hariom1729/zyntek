import {z} from 'zod';

export const storageTypes=['pallet','rack','shelf','bin','locker','square-foot','cubic-foot','custom'] as const;
export const areaTypes=['zone','aisle','rack','entrance','loading','emergency','non-bookable'] as const;
export const unitStates=['available','held','occupied','maintenance','reserved','unavailable'] as const;
export type UnitState=typeof unitStates[number];
export const statusLabel:Record<UnitState,string>={
  available:'Available',held:'Temporarily held',occupied:'Occupied',maintenance:'Maintenance',reserved:'Admin reserved',unavailable:'Unavailable',
};
export const typeLabel:Record<typeof storageTypes[number],string>={
  pallet:'Pallet',rack:'Rack position',shelf:'Shelf',bin:'Bin',locker:'Locker','square-foot':'Floor space','cubic-foot':'Volume storage',custom:'Custom space',
};
const id=z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/);
const short=z.string().trim().max(150);
const geometry={
  x:z.number().int().min(0).max(3900),y:z.number().int().min(0).max(2900),
  w:z.number().int().min(28).max(3600),h:z.number().int().min(28).max(2700),
  rotation:z.number().int().min(0).max(359).default(0),
};
const rate=z.number().nonnegative().max(2_000_000).multipleOf(.01);
export const positionSchema=z.object({
  code:id,type:z.enum(storageTypes),zone:short,rack:short.optional(),aisle:short.optional(),level:short.optional(),unitLabel:short.optional(),
  features:z.array(short).max(12).default([]),
  width:z.number().positive().max(500),length:z.number().positive().max(500),height:z.number().positive().max(100),
  capacity:z.number().int().positive().max(100000),weight:z.number().positive().max(1_000_000),
  daily:rate.nullable().default(null),monthly:rate, tax:z.number().min(0).max(100).nullable().default(null),
  state:z.enum(['open','unavailable','maintenance','reserved']).default('open'),media:z.string().uuid().optional(),...geometry,
});
export const areaSchema=z.object({
  id,kind:z.enum(areaTypes),label:short.min(1),color:z.string().regex(/^#[0-9a-f]{6}$/i).default('#e6e8f8'),...geometry,
});
export const standardAddons=[
  {key:'inbound-unloading',title:'Inbound unloading',price:150},
  {key:'quality-inspection',title:'Product quality inspection',price:150},
  {key:'product-labeling',title:'Product labeling',price:90},
  {key:'product-photography',title:'Product photography',price:250},
  {key:'pick-and-pack',title:'Pick and pack',price:120},
  {key:'packaging-material',title:'Packaging material',price:200},
  {key:'dispatch-management',title:'Dispatch management',price:180},
  {key:'return-inspection',title:'Return inspection',price:140},
  {key:'inventory-reporting',title:'Inventory reporting',price:100},
  {key:'shipping-label-printing',title:'Shipping label printing',price:60},
] as const;
export const layoutSchema=z.object({
  width:z.number().int().min(480).max(4000),height:z.number().int().min(360).max(3000),
  background:z.string().uuid().nullable().default(null),
  units:z.array(positionSchema).max(800),areas:z.array(areaSchema).max(120),
  seasonal:z.array(z.object({label:short.min(1),start:z.iso.date(),end:z.iso.date(),multiplier:z.number().min(.1).max(5)}).refine(row=>row.end>row.start)).max(20).default([]),
  peakPeriods:z.array(z.object({label:short.min(1),start:z.iso.date(),end:z.iso.date(),multiplier:z.number().min(.1).max(5)}).refine(row=>row.end>row.start)).max(20).default([]),
  zoneRules:z.array(z.object({zone:short.min(1),multiplier:z.number().min(.1).max(5).default(1),surcharge:rate.default(0)})).max(40).default([]),
  typeRules:z.array(z.object({type:z.enum(storageTypes),daily:rate.nullable().default(null),monthly:rate.nullable().default(null),multiplier:z.number().min(.1).max(5).default(1)})).max(16).default([]),
  sizePricing:z.object({perSqFt:rate.default(0),perCuFt:rate.default(0)}).default({perSqFt:0,perCuFt:0}),
  categoryFees:z.array(z.object({category:short.min(1),fee:rate})).max(30).default([]),
  weightFee:rate.default(0),discount:z.number().min(0).max(100).default(0),
}).superRefine((layout,ctx)=>{
  const seen=new Set<string>();
  for(const unit of layout.units) {
    if(seen.has(unit.code.toUpperCase()))ctx.addIssue({code:'custom',message:'Position IDs must be unique.',path:['units',unit.code]});
    seen.add(unit.code.toUpperCase());
  }
  for(const element of [...layout.areas,...layout.units])if(element.x+element.w>layout.width||element.y+element.h>layout.height)
    ctx.addIssue({code:'custom',message:'All positions and labels must fit inside the floor plan.',path:['units']});
});
export type Position=z.infer<typeof positionSchema>;
export type Layout=z.infer<typeof layoutSchema>;
export type Area=z.infer<typeof areaSchema>;
export const emptyLayout:Layout={width:1000,height:600,background:null,units:[],areas:[],seasonal:[],peakPeriods:[],zoneRules:[],typeRules:[],sizePricing:{perSqFt:0,perCuFt:0},categoryFees:[],weightFee:0,discount:0};
export const rangeSchema=z.object({start:z.iso.date(),end:z.iso.date()}).refine(range=>range.end>range.start,'Choose an end date after the start date.');
export const requirementsSchema=z.object({
  pallets:z.number().int().min(0).max(10000).default(0),
  bins:z.number().int().min(0).max(10000).default(0),
  shelves:z.number().int().min(0).max(10000).default(0),
  lockers:z.number().int().min(0).max(10000).default(0),
  racks:z.number().int().min(0).max(10000).default(0),
  sqft:z.number().min(0).max(1_000_000).default(0),
  cuft:z.number().min(0).max(10_000_000).default(0),
});
export type StorageRequirements=z.infer<typeof requirementsSchema>;
export const selectionSchema=z.object({
  start:z.iso.date(),end:z.iso.date(),billing:z.enum(['daily','monthly','custom']),
  codes:z.array(id).max(40).refine(codes=>new Set(codes).size===codes.length,'Select unique positions.'),
  requirement:z.enum(storageTypes).optional(),requested:z.number().positive().max(100000).optional(),
  requirements:requirementsSchema.optional(),
  count:z.number().int().min(0).max(100000).default(0),weight:z.number().min(0).max(1000000).default(0),
  category:short.default(''),
}).refine(range=>range.end>range.start,'Choose an end date after the start date.');
export type Selection=z.infer<typeof selectionSchema>;
export const reviewSchema=z.object({slot:id.optional(),addons:z.array(id).max(20).default([]),coupon:short.optional(),deposit:z.boolean().default(false)});
export type Review=z.infer<typeof reviewSchema>;
export const bookerSchema=z.object({
  name:short.min(2),company:short.min(1),email:z.email().max(180),phone:short.min(7),gst:short.max(20).default(''),billingAddress:z.string().trim().min(5).max(500),
  category:short.optional(),emergency:short.default(''),instructions:z.string().max(1000).default(''),documentKey:z.string().max(100).optional(),
  whatsappConsent:z.boolean().default(false),
});
export const iso=(date:Date)=>date.toISOString().slice(0,10);
export const asDate=(date:string)=>new Date(date+'T00:00:00.000Z');
export const squareFeet=(unit:Position)=>unit.width*unit.length;
export const cubicFeet=(unit:Position)=>squareFeet(unit)*unit.height;
export const inr=(paise:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(paise/100);
export const daysBetween=(start:string,end:string)=>(Date.parse(end)-Date.parse(start))/86400_000;
export const indiaDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function newPosition(code:string,x=50,y=50,type:Position['type']='pallet'):Position {
  return {code,x,y,w:50,h:44,rotation:0,type,zone:'',features:[],width:4,length:4,height:5,capacity:1,weight:500,daily:null,monthly:0,tax:null,state:'open'};
}

export type PositionInventory={
  storedUnits:number;
  capacityUnits:number;
  unitLabel:string;
  occupancyRatio:number;
  holdExpiresAt?:string;
  zone:string;
  rack:string;
  aisle:string;
  level:string;
};

export type SpaceSnapshot={
  version:number;
  states:Record<string,UnitState>;
  occupancy?:Record<string,PositionInventory>;
  closed:boolean;
};

export type UnitHierarchy={
  zone:string;
  aisle:string;
  rack:string;
  level:string;
  bay:string;
  path:string;
};

function pointInsideArea(area:Area,cx:number,cy:number) {
  return cx>=area.x&&cx<=area.x+area.w&&cy>=area.y&&cy<=area.y+area.h;
}

function nearestAreaLabel(areas:readonly Area[],kind:Area['kind'],cx:number,cy:number) {
  const candidates=areas.filter(a=>a.kind===kind);
  if(!candidates.length)return '';
  const inside=candidates.find(a=>pointInsideArea(a,cx,cy));
  if(inside)return inside.label;
  let best=candidates[0],bestDist=Infinity;
  for(const candidate of candidates) {
    const ax=candidate.x+candidate.w/2,ay=candidate.y+candidate.h/2;
    const dist=(ax-cx)*(ax-cx)+(ay-cy)*(ay-cy);
    if(dist<bestDist){bestDist=dist;best=candidate;}
  }
  return best.label;
}

export function resolveUnitHierarchy(layout:Layout,unit:Position,warehouseLabel?:string):UnitHierarchy {
  const cx=unit.x+unit.w/2,cy=unit.y+unit.h/2;
  const zoneArea=nearestAreaLabel(layout.areas,'zone',cx,cy);
  const zone=(unit.zone?.trim()||zoneArea||'Main Zone').split('·')[0].trim();
  const aisle=(unit.aisle?.trim()||nearestAreaLabel(layout.areas,'aisle',cx,cy)||'Main Handling Aisle').trim();
  const prefix=unit.code.split('-')[0]||unit.code.slice(0,2);
  const rackArea=layout.areas.find(a=>a.kind==='rack'&&pointInsideArea(a,cx,cy))?.label;
  const rack=(unit.rack?.trim()||rackArea||`Rack ${prefix}`).trim();
  const level=(unit.level?.trim()||(unit.type==='shelf'?'Tiered Shelf':unit.type==='bin'?'Bin Tier':'Ground / Multi-Tier')).trim();
  const bay=`Bay ${unit.code}`;
  const path=[warehouseLabel?.trim(),zone,aisle,rack,bay].filter(Boolean).join(' • ');
  return {zone,aisle,rack,level,bay,path};
}

export type Unit3DBox={
  code:string;
  cx:number;
  cz:number;
  width:number;
  depth:number;
  height:number;
  rotationRad:number;
  tiers:number;
};

export function projectLayoutUnitTo3D(layout:Layout,unit:Position,worldScale=0.04):Unit3DBox {
  const halfW=layout.width/2,halfH=layout.height/2;
  const cx=(unit.x+unit.w/2-halfW)*worldScale;
  const cz=(unit.y+unit.h/2-halfH)*worldScale;
  const width=Math.max(0.85,unit.w*worldScale*0.88);
  const depth=Math.max(0.85,unit.h*worldScale*0.88);
  const tiers=unit.type==='pallet'?Math.max(2,Math.min(4,Math.round((unit.height||5)/2))):unit.type==='shelf'?3:unit.type==='bin'?4:2;
  const height=Math.max(1.8,Math.min(5.2,tiers*(unit.type==='bin'?0.72:1.22)));
  return {
    code:unit.code,
    cx,
    cz,
    width,
    depth,
    height,
    rotationRad:-(unit.rotation*Math.PI)/180,
    tiers,
  };
}

export function palletFillCount(storedUnits:number,capacityUnits:number,maxVisualSlots=6):number {
  if(storedUnits<=0||capacityUnits<=0||maxVisualSlots<=0)return 0;
  return Math.max(1,Math.min(maxVisualSlots,Math.ceil((storedUnits/capacityUnits)*maxVisualSlots)));
}

/** Format a rupee amount cleanly for public and admin UI (amounts already in INR, not paise). */
export const rupees=(amount:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number.isFinite(amount)?amount:0);

export const unitOverrideSchema=z.object({
  code:id,
  daily:rate.nullable().optional(),
  monthly:rate.optional(),
  capacity:z.number().int().positive().max(100000).optional(),
  state:z.enum(['open','unavailable','maintenance','reserved']).optional(),
  tax:z.number().min(0).max(100).nullable().optional(),
});
export type UnitOverrideInput=z.infer<typeof unitOverrideSchema>;

export type WarehousePreviewInput={
  dailyRate:number;
  monthlyRate:number;
  billing:'daily'|'weekly'|'monthly';
  duration:number;
  unitCount:number;
  addonsTotal:number;
  handling:number;
  discountPercent:number;
  taxPercent:number;
  depositPercent:number;
};

export type WarehousePreviewResult={
  days:number;
  billingLabel:string;
  baseAmount:number;
  addonAmount:number;
  handling:number;
  discountAmount:number;
  subtotal:number;
  taxAmount:number;
  total:number;
  depositAmount:number;
};

/** Pure client-safe calculator preview matching server GST, handling, discount and deposit logic. */
export function calculateWarehousePreview(input:WarehousePreviewInput):WarehousePreviewResult {
  const count=Math.max(1,Math.round(input.unitCount||1));
  const duration=Math.max(1,Math.round(input.duration||1));
  const daily=Math.max(0,Number(input.dailyRate)||0);
  const monthly=Math.max(0,Number(input.monthlyRate)||0);
  let days=duration;
  let billingLabel=`${duration} day${duration===1?'':'s'}`;
  let perUnitBase=0;
  if(input.billing==='monthly'){
    days=duration*30;
    billingLabel=`${duration} month${duration===1?'':'s'} (${days}d)`;
    const rateToUse=monthly>0?monthly:daily*30;
    perUnitBase=rateToUse*duration;
  } else if(input.billing==='weekly'){
    days=duration*7;
    billingLabel=`${duration} week${duration===1?'':'s'} (${days}d)`;
    const effectiveDaily=daily>0?daily:monthly/30;
    perUnitBase=effectiveDaily*days;
  } else {
    const effectiveDaily=daily>0?daily:monthly/30;
    perUnitBase=effectiveDaily*days;
  }
  const round2=(v:number)=>Math.round(v*100)/100;
  const baseAmount=round2(perUnitBase*count);
  const addonAmount=round2(Math.max(0,Number(input.addonsTotal)||0));
  const handling=round2(Math.max(0,Number(input.handling)||0));
  const grossBeforeDiscount=baseAmount+addonAmount+handling;
  const discPct=Math.min(100,Math.max(0,Number(input.discountPercent)||0));
  const discountAmount=round2(grossBeforeDiscount*(discPct/100));
  const subtotal=round2(Math.max(0,grossBeforeDiscount-discountAmount));
  const taxPct=Math.min(100,Math.max(0,Number(input.taxPercent)||0));
  const taxAmount=round2(subtotal*(taxPct/100));
  const total=round2(subtotal+taxAmount);
  const depPct=Math.min(100,Math.max(1,Number(input.depositPercent)||100));
  const depositAmount=round2(total*(depPct/100));
  return {days,billingLabel,baseAmount,addonAmount,handling,discountAmount,subtotal,taxAmount,total,depositAmount};
}

export type CartonPreset={
  id:'fba-master'|'apparel-crate'|'footwear-box'|'heavy-pallet';
  label:string;
  summary:string;
  length:number;
  width:number;
  height:number;
  unit:'cm'|'in';
  stackable:boolean;
};

export const CARTON_PRESETS:CartonPreset[]=[
  {id:'fba-master',label:'Standard Amazon FBA Master Carton',summary:'60 × 40 × 40 cm · Stackable',length:60,width:40,height:40,unit:'cm',stackable:true},
  {id:'apparel-crate',label:'Apparel Polybag Crate',summary:'50 × 35 × 30 cm · Stackable',length:50,width:35,height:30,unit:'cm',stackable:true},
  {id:'footwear-box',label:'Footwear Box',summary:'34 × 24 × 14 cm · Stackable',length:34,width:24,height:14,unit:'cm',stackable:true},
  {id:'heavy-pallet',label:'Heavy Palletized Goods',summary:'120 × 100 × 120 cm · Non-stackable',length:120,width:100,height:120,unit:'cm',stackable:false},
];

export type VolumetricInput={
  length:number;
  width:number;
  height:number;
  unit:'cm'|'in';
  quantity:number;
  stackable:boolean;
};

export type VolumetricResult={
  unitVolumeM3:number;
  totalVolumeM3:number;
  totalVolumeFt3:number;
  bufferedVolumeM3:number;
  bufferedVolumeFt3:number;
  palletsRequired:number;
  recommendedBays:number;
  estimatedSqFt:number;
};

/** Deterministic volumetric space calculator converting carton dimensions into m3, ft3, pallets (+configurable aisle buffer), and bays. */
export function calculateVolumetricSpace(input:VolumetricInput,bufferPct=15):VolumetricResult {
  const factor=input.unit==='in'?0.0254:0.01;
  const l=Math.max(0,Number(input.length)||0)*factor;
  const w=Math.max(0,Number(input.width)||0)*factor;
  const h=Math.max(0,Number(input.height)||0)*factor;
  const qty=Math.max(0,Math.floor(Number(input.quantity)||0));
  if(!l||!w||!h||!qty){
    return {unitVolumeM3:0,totalVolumeM3:0,totalVolumeFt3:0,bufferedVolumeM3:0,bufferedVolumeFt3:0,palletsRequired:0,recommendedBays:0,estimatedSqFt:0};
  }
  const safeBufferPct=Math.max(0,Math.min(100,Number.isFinite(Number(bufferPct))?Number(bufferPct):15));
  const bufferMultiplier=1+safeBufferPct/100;
  const round3=(v:number)=>Math.round(v*1000)/1000;
  const unitVolumeM3=l*w*h;
  const totalVolumeM3=unitVolumeM3*qty;
  const totalVolumeFt3=totalVolumeM3*35.3146667;
  const bufferedVolumeM3=totalVolumeM3*bufferMultiplier;
  const bufferedVolumeFt3=totalVolumeFt3*bufferMultiplier;
  const volumePallets=bufferedVolumeM3/1.44;
  const footprintPallets=input.stackable?0:(l*w*qty*bufferMultiplier)/1.2;
  const palletsRequired=Math.max(1,Math.ceil(Math.max(volumePallets,footprintPallets)));
  const estimatedSqFt=Math.ceil(palletsRequired*13);
  const recommendedBays=Math.max(1,Math.ceil(palletsRequired/2));
  return {
    unitVolumeM3:round3(unitVolumeM3),
    totalVolumeM3:round3(totalVolumeM3),
    totalVolumeFt3:round3(totalVolumeFt3),
    bufferedVolumeM3:round3(bufferedVolumeM3),
    bufferedVolumeFt3:round3(bufferedVolumeFt3),
    palletsRequired,
    recommendedBays,
    estimatedSqFt,
  };
}

/** Prioritizes contiguous/adjacent vacant bays within the same zone & rack matching optional zone/type preferences. */
export function recommendContiguousSlots(
  layout:Layout,
  states:Record<string,UnitState>,
  count:number,
  options:{preferredZone?:string;billing?:Selection['billing'];preferredType?:string}={},
):Position[] {
  const target=Math.max(1,Math.floor(count||1));
  const billing=options.billing??'daily';
  const prefZone=(options.preferredZone??'').trim().toLowerCase();
  const availableUnits=layout.units.filter(unit=>{
    const state=states[unit.code]??(unit.state==='open'?'available':unit.state);
    if(state!=='available')return false;
    if(options.preferredType&&unit.type!==options.preferredType)return false;
    return true;
  });
  const billingMatched=billing==='daily'
    ?availableUnits.filter(unit=>unit.daily!==null||!!layout.typeRules?.some(r=>r.type===unit.type&&r.daily!==null))
    :availableUnits;
  const candidates=billingMatched.length?billingMatched:availableUnits;
  if(!candidates.length)return [];
  const groups=new Map<string,{zone:string;rack:string;units:Position[]}>();
  for(const unit of candidates){
    const h=resolveUnitHierarchy(layout,unit);
    const key=h.zone+'::'+h.rack;
    const group=groups.get(key)??{zone:h.zone,rack:h.rack,units:[]};
    group.units.push(unit);
    groups.set(key,group);
  }
  const sortedGroups=[...groups.values()].map(g=>({
    ...g,
    units:[...g.units].sort((a,b)=>(a.y-b.y)||(a.x-b.x)||a.code.localeCompare(b.code)),
    zoneMatch:prefZone?g.zone.toLowerCase().includes(prefZone):false,
  })).sort((a,b)=>{
    if(a.zoneMatch!==b.zoneMatch)return a.zoneMatch?-1:1;
    const aFits=a.units.length>=target?1:0,bFits=b.units.length>=target?1:0;
    if(aFits!==bFits)return bFits-aFits;
    if(b.units.length!==a.units.length)return b.units.length-a.units.length;
    return a.zone.localeCompare(b.zone)||a.rack.localeCompare(b.rack);
  });

  const chosen:Position[]=[];
  const picked=new Set<string>();
  const primary=sortedGroups[0];
  if(primary){
    for(const u of primary.units.slice(0,target)){chosen.push(u);picked.add(u.code);}
    if(chosen.length<target){
      const sameZone=candidates.filter(u=>!picked.has(u.code)&&resolveUnitHierarchy(layout,u).zone===primary.zone);
      const anchor=chosen[0];
      sameZone.sort((a,b)=>Math.hypot(a.x-anchor.x,a.y-anchor.y)-Math.hypot(b.x-anchor.x,b.y-anchor.y));
      for(const u of sameZone){if(chosen.length>=target)break;chosen.push(u);picked.add(u.code);}
    }
  }
  if(chosen.length<target&&chosen.length>0){
    const anchor=chosen[0];
    const rest=candidates.filter(u=>!picked.has(u.code)).sort((a,b)=>Math.hypot(a.x-anchor.x,a.y-anchor.y)-Math.hypot(b.x-anchor.x,b.y-anchor.y));
    for(const u of rest){if(chosen.length>=target)break;chosen.push(u);picked.add(u.code);}
  }
  return chosen.slice(0,target);
}

export type SpaceDisplayUnit='pallets'|'sqft'|'sqm';
export const SPACE_UNIT_STORAGE_KEY='zyntekSpaceUnit';
export const SQFT_PER_PALLET=16;
export const SQFT_TO_SQM=0.092903;
export const FT_TO_M=0.3048;

export const spaceDisplayUnitLabels:Record<SpaceDisplayUnit,string>={
  pallets:'Pallets',
  sqft:'Sq. Ft.',
  sqm:'Sq. M.',
};

/** Converts square feet into Pallets (16 sq ft standard bay footprint), Sq. Ft., or Sq. M. */
export function convertSqFtToUnit(sqft:number,unit:SpaceDisplayUnit):number {
  const safe=Math.max(0,Number(sqft)||0);
  if(unit==='pallets')return Number((safe/SQFT_PER_PALLET).toFixed(2));
  if(unit==='sqm')return Number((safe*SQFT_TO_SQM).toFixed(2));
  return Number(safe.toFixed(1));
}

export function convertBetweenSpaceUnits(value:number,from:SpaceDisplayUnit,to:SpaceDisplayUnit):number {
  const safe=Math.max(0,Number(value)||0);
  const asSqFt=from==='pallets'?safe*SQFT_PER_PALLET:from==='sqm'?safe/SQFT_TO_SQM:safe;
  return convertSqFtToUnit(asSqFt,to);
}

export function formatSpaceArea(sqft:number,unit:SpaceDisplayUnit,palletCountOverride?:number):string {
  if(unit==='pallets') {
    const pallets=palletCountOverride!=null&&palletCountOverride>0
      ?palletCountOverride
      :Math.max(1,Math.round(convertSqFtToUnit(sqft,'pallets')));
    return `${pallets} ${pallets===1?'pallet eq.':'pallets eq.'}`;
  }
  const val=convertSqFtToUnit(sqft,unit);
  return `${val} ${unit==='sqm'?'sq m':'sq ft'}`;
}

export function formatSpaceDimensions(widthFt:number,lengthFt:number,heightFt:number,unit:SpaceDisplayUnit):string {
  if(unit==='sqm') {
    return `${(widthFt*FT_TO_M).toFixed(2)} × ${(lengthFt*FT_TO_M).toFixed(2)} × ${(heightFt*FT_TO_M).toFixed(2)} m`;
  }
  return `${widthFt} × ${lengthFt} × ${heightFt} ft`;
}

export function formatRatePerSpaceUnit(monthlyPaise:number,sqft:number,unit:SpaceDisplayUnit):string {
  const safeSqFt=Math.max(1,Number(sqft)||SQFT_PER_PALLET);
  if(unit==='pallets')return `${inr(monthlyPaise)} / bay / mo`;
  if(unit==='sqm') {
    const sqm=Math.max(0.1,safeSqFt*SQFT_TO_SQM);
    return `${inr(Math.round(monthlyPaise/sqm))} / sq m / mo`;
  }
  return `${inr(Math.round(monthlyPaise/safeSqFt))} / sq ft / mo`;
}
