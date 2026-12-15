import {allowed} from '@backend/auth/auth';
import {listBulkPricingBatches,type BulkPricingBatchSummary} from './bulk-pricing';
import {db,flatten,get,list,type Row} from '@backend/db/db';
import {publicMedia} from '@backend/ops/media';
import {groups,settings as defaultSettings} from '@shared/seed-data';
import {getSiteConfig} from './site-config';
import {resolveEffectiveDepositPercent,resolveEffectiveGstPct,type SiteConfig} from '@shared/site-config-shared';
import {layoutSchema,type Position} from '@shared/space-shared';

export type ControlCenterPermissions={
  service:boolean;
  category:boolean;
  product:boolean;
  warehouse:boolean;
  settings:boolean;
  coupon:boolean;
  faq:boolean;
  testimonial:boolean;
  legal:boolean;
  media:boolean;
  audit:boolean;
  payment:boolean;
};

export type WarehouseControlFacility={
  key:string;
  title:string;
  address:string;
  open:boolean;
  published:boolean;
  tax:number|null;
  effectiveTax:number;
  handling:number;
  inboundRate:number;
  skuRate:number;
  depositPercent:number|null;
  effectiveDepositPercent:number;
  minDays:number;
  maxDays:number;
  addons:{key:string;title:string;price:number}[];
  hasLayout:boolean;
  layoutPublished:boolean;
  revision:number;
  version:number;
  discount:number;
  rules:{
    seasonal:{label:string;start:string;end:string;multiplier:number}[];
    peakPeriods:{label:string;start:string;end:string;multiplier:number}[];
    zoneRules:{zone:string;multiplier:number;surcharge:number}[];
    typeRules:{type:string;daily:number|null;monthly:number|null;multiplier:number}[];
    sizePricing:{perSqFt:number;perCuFt:number};
    categoryFees:{category:string;fee:number}[];
    weightFee:number;
  };
  units:(Position&{
    liveStatus:string;
    storedQty:number;
  })[];
};

export type MediaOption={
  key:string;
  title:string;
  alt:string;
  src:string;
};

export type AuditRow={
  key:string;
  actor:string;
  action:string;
  target:string;
  reference:string;
  summary:string;
  changes:{field:string;before:unknown;after:unknown}[];
  createdAt:string;
};

const scopes=['service','category','product','warehouse','settings','coupon','faq','testimonial','legal','media','audit','payment'] as const;

export async function getControlCenterData(role:string) {
  const [
    permPairs,
    services,
    categories,
    products,
    warehouses,
    websiteRow,
    coupons,
    faqs,
    testimonials,
    legalRows,
    audits,
    assets,
    layouts,
    inventoryRows,
    allocations,
    siteConfig,
    bulkBatches,
  ]=await Promise.all([
    Promise.all(scopes.map(async s=>[s,await allowed(role,s)] as const)),
    list('service'),
    list('category'),
    list('product'),
    list('warehouse'),
    get('settings','website'),
    list('coupon'),
    list('faq'),
    list('testimonial'),
    list('legal'),
    db.entry.findMany({where:{kind:'audit'},orderBy:{createdAt:'desc'},take:120}).then(rows=>rows.map(r=>flatten(r) as Row)),
    publicMedia(),
    db.warehouseLayout.findMany(),
    db.warehouseInventory.findMany(),
    db.storageAllocation.findMany({where:{end:{gte:new Date()}}}),
    getSiteConfig(),
    listBulkPricingBatches(20),
  ]);

  const permissions=Object.fromEntries(permPairs) as ControlCenterPermissions;
  const mediaList:MediaOption[]=[...assets.entries()].map(([key,v])=>({
    key,
    title:v.alt||v.caption||key,
    alt:v.alt||'',
    src:v.src,
  })).filter(m=>m.key);

  const layoutMap=new Map(layouts.map(l=>[l.warehouse,l]));
  const stockByUnit=new Map<string,number>();
  for(const item of inventoryRows){
    const id=item.warehouse+'::'+item.position;
    const net=Math.max(0,(item.received??0)+(item.returned??0)-(item.dispatched??0)-(item.damaged??0));
    stockByUnit.set(id,(stockByUnit.get(id)??0)+net);
  }
  const activeAllocByUnit=new Map<string,string>();
  for(const alloc of allocations){
    const id=alloc.warehouse+'::'+alloc.position;
    if(!activeAllocByUnit.has(id)||alloc.kind==='booking') activeAllocByUnit.set(id,alloc.kind);
  }

  const facilityModels:WarehouseControlFacility[]=warehouses
    .filter(w=>!w.archived)
    .map(w=>{
      const layoutRow=layoutMap.get(w.key);
      let draftUnits:Position[]=[];
      let discount=0;
      let rules:WarehouseControlFacility['rules']={
        seasonal:[],peakPeriods:[],zoneRules:[],typeRules:[],sizePricing:{perSqFt:0,perCuFt:0},categoryFees:[],weightFee:0,
      };
      if(layoutRow?.draft){
        try{
          const parsed=layoutSchema.parse(layoutRow.draft);
          draftUnits=parsed.units;
          discount=parsed.discount??0;
          rules={
            seasonal:parsed.seasonal??[],
            peakPeriods:parsed.peakPeriods??[],
            zoneRules:parsed.zoneRules??[],
            typeRules:parsed.typeRules??[],
            sizePricing:parsed.sizePricing??{perSqFt:0,perCuFt:0},
            categoryFees:parsed.categoryFees??[],
            weightFee:parsed.weightFee??0,
          };
        }catch{
          draftUnits=[];
        }
      }
      return {
        key:w.key,
        title:w.title??w.key,
        address:w.address??'',
        open:w.open===true,
        published:w.published!==false,
        tax:w.tax!==undefined&&w.tax!==null?Number(w.tax):null,
        effectiveTax:resolveEffectiveGstPct(w.tax,'warehouse',siteConfig),
        handling:Number(w.handling??0),
        inboundRate:Number(w.inboundRate??0),
        skuRate:Number(w.skuRate??0),
        depositPercent:w.depositPercent!==undefined&&w.depositPercent!==null?Number(w.depositPercent):null,
        effectiveDepositPercent:resolveEffectiveDepositPercent(w.depositPercent,siteConfig),
        minDays:Number(w.minDays??1),
        maxDays:Number(w.maxDays??365),
        addons:Array.isArray(w.addons)?w.addons:[],
        hasLayout:!!layoutRow,
        layoutPublished:!!layoutRow?.published,
        revision:layoutRow?.revision??0,
        version:layoutRow?.version??0,
        discount,
        rules,
        units:draftUnits.map(u=>{
          const id=w.key+'::'+u.code;
          const allocKind=activeAllocByUnit.get(id);
          const liveStatus=u.state!=='open'?u.state:allocKind==='booking'?'occupied':allocKind==='hold'?'held':allocKind??'available';
          return {
            ...u,
            liveStatus,
            storedQty:stockByUnit.get(id)??0,
          };
        }),
      };
    });

  const cleanWebsite=(websiteRow??{...defaultSettings,key:'website'}) as Row;
  const normalizedAudits:AuditRow[]=audits
    .toSorted((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0,60)
    .map(row=>({
      key:row.key,
      actor:String(row.actor??'system'),
      action:String(row.action??'update'),
      target:String(row.target??'record'),
      reference:String(row.reference??row.key),
      summary:String(row.summary??(row.price?'Product price updated':`${row.action??'Updated'} ${row.target??''} ${row.reference??''}`)),
      changes:Array.isArray(row.changes)?row.changes:[],
      createdAt:String(row.createdAt??''),
    }));

  return {
    permissions,
    siteConfig:siteConfig as SiteConfig,
    bulkBatches:bulkBatches as BulkPricingBatchSummary[],
    groups:[...groups],
    services:services.filter(r=>!r.archived).toSorted((a,b)=>(Number(a.sort??0)-Number(b.sort??0))||String(a.title).localeCompare(String(b.title))),
    categories:categories.filter(r=>!r.archived).toSorted((a,b)=>(Number(a.sort??0)-Number(b.sort??0))),
    products:products.filter(r=>!r.archived).toSorted((a,b)=>(Number(a.sort??0)-Number(b.sort??0))||String(a.title).localeCompare(String(b.title))),
    warehouses:facilityModels,
    website:cleanWebsite,
    coupons:coupons.filter(r=>!r.archived),
    faqs:faqs.filter(r=>!r.archived).toSorted((a,b)=>(Number(a.sort??0)-Number(b.sort??0))),
    testimonials:testimonials.filter(r=>!r.archived).toSorted((a,b)=>(Number(a.sort??0)-Number(b.sort??0))),
    legal:legalRows.filter(r=>!r.archived),
    audits:normalizedAudits,
    media:mediaList,
  };
}

export type ControlCenterData=Awaited<ReturnType<typeof getControlCenterData>>;
