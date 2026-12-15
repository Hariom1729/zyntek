import {randomUUID} from 'node:crypto';
import {Prisma,type WarehouseSpaceHold} from '@prisma/client';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {trackUserEventServer} from '@backend/admin/crm';
import {active,db,get,list,save,transaction,type Row,type Store,type RecordData} from '@backend/db/db';
import {mediaVisual,publicMedia} from '@backend/ops/media';
import {syncWarehouseBookingRecord,writeAuditLog} from '@backend/commerce/normalized-commerce';
import {revalidateStorefront} from '@backend/api/revalidate';
import {getSiteConfig} from '@backend/admin/site-config';
import {resolveEffectiveDepositPercent,resolveEffectiveGstPct} from '@shared/site-config-shared';
import {asDate,bookerSchema,cubicFeet,daysBetween,emptyLayout,indiaDate,iso,layoutSchema,rangeSchema,resolveUnitHierarchy,reviewSchema,selectionSchema,squareFeet,unitOverrideSchema,type Layout,type Position,type PositionInventory,type Review,type Selection,type UnitState} from '@shared/space-shared';

const holdDuration=10*60_000;
const maxBookingDays=366;
const toJson=(value:unknown)=>JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase();
const rupees=(value:unknown)=>Math.round(Number(value??0)*100);
const liveStates=['held','payment_started'];
const localPreview=()=>/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.APP_URL??'');
const concluded=['completed','cancelled','refunded','failed','expired','payment_failed','resolution'];
const overlaps=(start:string,end:string)=>({start:{lt:asDate(end)},end:{gt:asDate(start)}});
type Actor={id:string;email:string};
type SpaceQuote=Awaited<ReturnType<typeof priceSpaces>>;

export async function warehouseRecord(key:string,client:Store=db) {
  const row=await get('warehouse',key,client);
  if(!row)throw new Problem('Warehouse not found.',404);
  return row;
}
export async function mappedWarehouse(key:string,client:Store=db) {
  const [facility,layout]=await Promise.all([warehouseRecord(key,client),client.warehouseLayout.findUnique({where:{warehouse:key}})]);
  if(facility.previewOnly&&!localPreview()||!active(facility)||!facility.open||!facility.address?.trim()||!layout?.published)throw new Problem('This warehouse is not open for mapped bookings.',404);
  return {facility,layout,design:layoutSchema.parse(layout.published)};
}
export async function mappedFacilities() {
  const [warehouses,layouts]=await Promise.all([list('warehouse'),db.warehouseLayout.findMany({where:{version:{gt:0}},select:{warehouse:true}})]);
  const mapped=new Set(layouts.map(row=>row.warehouse));
  return warehouses.filter(row=>(!row.previewOnly||localPreview())&&active(row)&&row.open&&row.address?.trim()&&mapped.has(row.key))
    .map(row=>({key:row.key,title:row.title,description:row.description,openingHours:row.openingHours,restrictions:row.restrictions,
      contact:row.contact,preview:row.previewOnly===true,terms:row.terms,minDays:row.minDays??1,maxDays:row.maxDays??maxBookingDays,media:row.galleryMedia?.[0]}));
}
function assertDates(facility:Row,start:string,end:string,publicRequest=true) {
  rangeSchema.parse({start,end});
  const days=daysBetween(start,end);
  if(days>maxBookingDays||publicRequest&&(start<indiaDate()||days<(facility.minDays??1)||days>(facility.maxDays??maxBookingDays)))throw new Problem('Choose dates within the warehouse booking limits.');
  if(publicRequest&&facility.blockedDates?.some((date:string)=>date>=start&&date<end))throw new Problem('The warehouse is closed during part of this period.',409);
  return days;
}
async function audit(client:Store,actor:Actor,event:string,warehouse:string,data:RecordData={}) {
  const row=await save(client,'audit',ref('ZA'),{actor:actor.email,actorId:actor.id,action:event,target:'warehouse-layout',reference:warehouse,...data},actor.id);
  await writeAuditLog(client,{
    actorUserId:actor.id,
    actorEmail:actor.email,
    action:event.toUpperCase().replace(/[^A-Z0-9]+/g,'_'),
    entityType:'warehouse-layout',
    entityId:warehouse,
    beforeJson:data.before??undefined,
    afterJson:data.after??data,
  });
  return row;
}
async function notify(client:Store,owner:string,title:string,reference:string,message:string,phone?:string) {
  return save(client,'notification',ref('ZN'),{title,reference,message,phone,status:'pending'},owner);
}
const availabilityListeners=new Map<string,Set<()=>void>>();
export function onWarehouseAvailabilityChange(warehouse:string,listener:()=>void) {
  let set=availabilityListeners.get(warehouse);
  if(!set){set=new Set();availabilityListeners.set(warehouse,set);}
  set.add(listener);
  return ()=>{
    set?.delete(listener);
    if(set&&set.size===0)availabilityListeners.delete(warehouse);
  };
}
export function emitWarehouseAvailabilityChange(warehouse:string) {
  const set=availabilityListeners.get(warehouse);
  if(!set)return;
  for(const cb of [...set]) {
    try{cb();}catch{}
  }
}

export async function expireSpaceHolds(client:Store=db):Promise<{expiredCount:number;releasedAllocations:number;warehousesAffected:string[]}> {
  if(client===db){
    const res=await transaction(tx=>expireSpaceHolds(tx));
    for(const wh of res.warehousesAffected)emitWarehouseAvailabilityChange(wh);
    return res;
  }
  const now=new Date();
  const expiring=await client.warehouseSpaceHold.findMany({where:{state:{in:liveStates},expiresAt:{lte:now}}});
  if(!expiring.length)return {expiredCount:0,releasedAllocations:0,warehousesAffected:[]};
  const ids=expiring.map(row=>row.id);
  const deleted=await client.storageAllocation.deleteMany({where:{kind:'hold',holdId:{in:ids}}});
  await client.warehouseSpaceHold.updateMany({where:{id:{in:ids}},data:{state:'expired'}});
  for(const hold of expiring)if(hold.bookingKey){
    const booking=await get('booking',hold.bookingKey,client);
    if(booking?.status==='payment_started'){
      const expiredBooking=await save(client,'booking',booking.key,{...booking,status:'expired'},booking.ownerId);
      await syncWarehouseBookingRecord(client,expiredBooking);
    }
  }
  return {
    expiredCount:expiring.length,
    releasedAllocations:deleted.count,
    warehousesAffected:[...new Set(expiring.map(h=>h.warehouse))],
  };
}
export async function nudgeSpaceHolds() {
  return transaction(async client=>{
    await expireSpaceHolds(client);
    const now=new Date(),soon=new Date(now.getTime()+60_000);
    const holds=await client.warehouseSpaceHold.findMany({where:{state:{in:liveStates},nudgedAt:null,expiresAt:{gt:now,lte:soon}},take:100});
    for(const hold of holds){
      await client.warehouseSpaceHold.update({where:{id:hold.id},data:{nudgedAt:now}});
      await notify(client,hold.ownerId,'Warehouse hold expiring',hold.bookingKey??hold.id,'Your held positions will be released when the countdown ends.');
    }
  });
}
async function lockPositions(client:Store,warehouse:string,codes:string[]) {
  if(!codes.length)return;
  const rows=await client.$queryRaw<{code:string}[]>`SELECT "code" FROM "StoragePosition"
    WHERE "warehouse" = ${warehouse} AND "published" AND "code" IN (${Prisma.join(codes)})
    ORDER BY "code" FOR UPDATE`;
  if(rows.length!==codes.length)throw new Problem('Some selected positions are no longer on the published layout.',409);
}
async function onsitePositions(client:Store,warehouse:string,inventory?:Awaited<ReturnType<typeof db.warehouseInventory.findMany>>) {
  const records=inventory??await client.warehouseInventory.findMany({where:{warehouse}});
  const old=new Set<string>();
  for(const record of records)if(record.received+record.returned-record.dispatched>0)old.add(record.bookingKey);
  const bookingEnds:Record<string,string>={};
  for(const reference of old) {
    const booking=await get('booking',reference,client);
    if(booking&&booking.end<=indiaDate())bookingEnds[reference]=booking.end;
  }
  return records.filter(row=>bookingEnds[row.bookingKey]&&row.received+row.returned-row.dispatched>0);
}
export async function mappedAvailability(warehouse:string,start:string,end:string,client:Store=db,admin=false) {
  const {facility,design,layout}=admin?await adminDesign(warehouse,client):await mappedWarehouse(warehouse,client);
  if(admin)assertDates(facility,start,end,false);else assertDates({...facility,blockedDates:[]} as Row,start,end);
  if(daysBetween(start,end)>maxBookingDays)throw new Problem('Choose a period of up to 366 days.');
  const usable=!facility.blockedDates?.some((date:string)=>date>=start&&date<end);
  const now=new Date();
  const [allocations,inventory]=await Promise.all([
    livePositionAllocations(client,warehouse,start,end,now),
    client.warehouseInventory.findMany({where:{warehouse}}),
  ]);
  const overdue=await onsitePositions(client,warehouse,inventory);
  const stateByCode=new Map<string,UnitState>();
  const priority:Record<UnitState,number>={available:0,unavailable:1,held:2,reserved:3,maintenance:4,occupied:5};
  function set(code:string,value:UnitState) {if(priority[value]>priority[stateByCode.get(code)??'available'])stateByCode.set(code,value);}
  const holdExpiryByCode=new Map<string,string>();
  for(const row of allocations){
    set(row.position,row.kind==='hold'?'held':row.kind==='booking'?'occupied':row.kind as 'maintenance'|'reserved');
    if(row.kind==='hold'&&row.hold?.expiresAt)holdExpiryByCode.set(row.position,row.hold.expiresAt.toISOString());
  }
  for(const row of overdue)set(row.position,'occupied');
  const states=Object.fromEntries(design.units.map(unit=>[unit.code,stateByCode.get(unit.code)??(usable&&unit.state==='open'?'available':unit.state==='open'?'unavailable':unit.state)]));
  const stockByCode=new Map<string,number>();
  for(const row of inventory){
    const net=Math.max(0,row.received+row.returned-row.dispatched);
    if(net>0)stockByCode.set(row.position,(stockByCode.get(row.position)??0)+net);
  }
  const occupancy=Object.fromEntries(design.units.map((unit,index)=>{
    const capacityUnits=Math.max(1,unit.capacity);
    const actualStock=stockByCode.get(unit.code)??0;
    const storedUnits=actualStock>0?actualStock:(facility.previewOnly===true&&states[unit.code]==='occupied'?Math.max(1,Math.min(capacityUnits,Math.round(capacityUnits*(.45+index%4*.16)))):0);
    const hierarchy=resolveUnitHierarchy(design,unit);
    const info:PositionInventory={
      storedUnits,
      capacityUnits,
      unitLabel:unit.unitLabel?.trim()||'units',
      occupancyRatio:Math.min(1,storedUnits/capacityUnits),
      ...(holdExpiryByCode.has(unit.code)?{holdExpiresAt:holdExpiryByCode.get(unit.code)}:{}),
      zone:hierarchy.zone,
      rack:hierarchy.rack,
      aisle:hierarchy.aisle,
      level:hierarchy.level,
    };
    return [unit.code,info];
  }));
  const physical=inventory.filter(row=>row.received+row.returned-row.dispatched>0);
  const occupiedCodes=new Set(physical.map(row=>row.position));
  const receivedAllocations=new Set(physical.map(row=>JSON.stringify([row.position,row.bookingKey])));
  const receivedInRange=new Set(allocations.filter(row=>row.kind==='booking'&&receivedAllocations.has(JSON.stringify([row.position,row.bookingKey]))).map(row=>row.position));
  for(const row of overdue)receivedInRange.add(row.position);
  function capacity(type?:string) {
    const units=design.units.filter(unit=>(!type||unit.type===type)&&unit.state==='open');
    const usableCapacity=units.length;
    const occupied=units.filter(unit=>occupiedCodes.has(unit.code)).length;
    const reserved=units.filter(unit=>!receivedInRange.has(unit.code)&&['occupied','reserved'].includes(states[unit.code])).length;
    const held=units.filter(unit=>states[unit.code]==='held').length;
    const available=units.filter(unit=>states[unit.code]==='available').length;
    const blocked=units.filter(unit=>['maintenance','unavailable'].includes(states[unit.code])).length;
    return {usable:usableCapacity,occupied,empty:Math.max(0,usableCapacity-occupied),percentage:usableCapacity?occupied/usableCapacity*100:null,
      reserved,held,available,blocked,updatedAt:now.toISOString()};
  }
  return {snapshot:{version:layout.version,states,occupancy,closed:!usable},capacity};
}
export async function availability(warehouse:string,start:string,end:string,client:Store=db,admin=false) {
  return (await mappedAvailability(warehouse,start,end,client,admin)).snapshot;
}
function livePositionAllocations(client:Store,warehouse:string,start:string,end:string,now=new Date(),codes?:string[]) {
  return client.storageAllocation.findMany({where:{warehouse,...overlaps(start,end),...(codes?{position:{in:codes}}:{}),OR:[
    {kind:{not:'hold'}},{kind:'hold',hold:{expiresAt:{gt:now},state:{in:liveStates}}},
  ]},select:{position:true,kind:true,start:true,end:true,holdId:true,bookingKey:true,hold:{select:{expiresAt:true}}}});
}
async function adminDesign(warehouse:string,client:Store) {
  const [facility,layout]=await Promise.all([warehouseRecord(warehouse,client),client.warehouseLayout.findUnique({where:{warehouse}})]);
  return {facility,layout:layout??{version:0},design:layout?.published?layoutSchema.parse(layout.published):emptyLayout};
}
export async function publicSpaceLayout(warehouse:string) {
  const {layout,design,facility}=await mappedWarehouse(warehouse);
  const assets=await publicMedia();
  return {version:layout.version,layout:design,background:design.background?assets.get(design.background):undefined,
    images:Object.fromEntries(design.units.flatMap(unit=>unit.media&&assets.has(unit.media)?[[unit.code,assets.get(unit.media)!]]:[])),
    warehouse:{key:facility.key,title:facility.title,description:facility.description,preview:facility.previewOnly===true,restrictions:facility.restrictions,terms:facility.terms,
      addons:facility.addons??[],depositPercent:facility.depositPercent??0,minDays:facility.minDays??1,maxDays:facility.maxDays??maxBookingDays},
  };
}
async function checkPositionAvailability(client:Store,warehouse:string,start:string,end:string,units:Position[],excludeHold?:string,excludeBooking?:string,allowMaintenance=false) {
  const codes=units.map(unit=>unit.code);
  await lockPositions(client,warehouse,codes);
  if(!allowMaintenance&&units.some(unit=>unit.state!=='open'))throw new Problem('A selected position is no longer bookable.',409);
  const blocked=await livePositionAllocations(client,warehouse,start,end,new Date(),codes);
  if(blocked.some(row=>!(excludeHold&&row.holdId===excludeHold)&&!(excludeBooking&&row.bookingKey===excludeBooking)))
    throw new Problem('Another booking, hold or block already uses one of those positions. Choose another position or change the dates.',409);
  if(!allowMaintenance&&(await onsitePositions(client,warehouse)).some(row=>codes.includes(row.position)&&row.bookingKey!==excludeBooking))
    throw new Problem('A selected position still contains overdue stock.',409);
}
function unitRateFor(design:Layout,unit:Position) {
  const typeRule=design.typeRules?.find(rule=>rule.type===unit.type);
  const zoneRule=design.zoneRules?.find(rule=>rule.zone.toLowerCase()===unit.zone.toLowerCase()&&unit.zone.trim()!=='');
  const monthly=unit.monthly>0?unit.monthly:(typeRule?.monthly??0);
  const daily=unit.daily!==null?unit.daily:(typeRule?.daily??null);
  return {monthly,daily,typeMultiplier:typeRule?.multiplier??1,zoneMultiplier:zoneRule?.multiplier??1,zoneSurcharge:zoneRule?.surcharge??0};
}
function selectedUnits(design:Layout,input:Selection) {
  const positions=input.codes.map(code=>design.units.find(unit=>unit.code===code));
  if(positions.some(unit=>!unit))throw new Problem('A position was removed from the published layout.',409);
  const units=positions as Position[];
  if(input.billing==='daily'&&units.some(unit=>unitRateFor(design,unit).daily==null))throw new Problem('One of these positions does not support daily booking.');
  if(input.requirement&&units.some(unit=>unit.type!==input.requirement))throw new Problem('Select positions matching your storage requirement.');
  return units;
}
function quantities(input:Selection,units:Position[]) {
  const count=units.reduce((sum,unit)=>sum+unit.capacity,0);
  const space=units.reduce((sum,unit)=>sum+(input.requirement==='square-foot'?squareFeet(unit):input.requirement==='cubic-foot'?cubicFeet(unit):unit.capacity),0);
  const weight=units.reduce((sum,unit)=>sum+unit.weight,0);
  const totalSqFt=units.reduce((sum,unit)=>sum+squareFeet(unit),0);
  const totalCuFt=units.reduce((sum,unit)=>sum+cubicFeet(unit),0);
  const byType=units.reduce<Record<string,number>>((acc,unit)=>{acc[unit.type]=(acc[unit.type]??0)+1;return acc;},{});
  const req=input.requirements;
  const reqMet=!req||(
    (byType.pallet??0)>=req.pallets&&
    (byType.bin??0)>=req.bins&&
    (byType.shelf??0)>=req.shelves&&
    (byType.locker??0)>=req.lockers&&
    (byType.rack??0)>=req.racks&&
    totalSqFt>=req.sqft&&
    totalCuFt>=req.cuft
  );
  return {count,space,weight,totalSqFt,totalCuFt,byType,sufficient:count>=input.count&&(!input.requested||space>=input.requested)&&weight>=input.weight&&reqMet};
}
export async function ownedSpaceHold(id:string,owner:string,client:Store=db) {
  const result=await client.warehouseSpaceHold.findFirst({where:{id,ownerId:owner}});
  if(!result)throw new Problem('Hold not found.',404);
  return result;
}
export function presentHold(hold:WarehouseSpaceHold) {
  return {id:hold.id,warehouse:hold.warehouse,start:iso(hold.start),end:iso(hold.end),expiresAt:hold.expiresAt.toISOString(),selection:hold.selection,
    state:liveStates.includes(hold.state)&&hold.expiresAt<=new Date()?'expired':hold.state,bookingKey:hold.bookingKey};
}
export async function createSpaceHold(warehouse:string,owner:string,raw:unknown,previous?:string) {
  const input=selectionSchema.parse(raw);
  return transaction(async client=>{
    await expireSpaceHolds(client);
    const {facility,design}=await mappedWarehouse(warehouse,client);
    assertDates(facility,input.start,input.end);
    const units=selectedUnits(design,input);
    const now=new Date();
    const hold=previous?await ownedSpaceHold(previous,owner,client):await client.warehouseSpaceHold.findFirst({where:{warehouse,ownerId:owner,state:'held',expiresAt:{gt:now}}});
    if(hold&&(hold.warehouse!==warehouse||hold.state!=='held'||hold.expiresAt<=now))throw new Problem('Your hold is no longer editable. Start a new selection.',409);
    // One checkout per customer and warehouse. Editing a hold never resets its clock.
    if(await client.warehouseSpaceHold.findFirst({where:{warehouse,ownerId:owner,state:'payment_started',expiresAt:{gt:now}}}))
      throw new Problem('A payment is already pending for this warehouse. Check your bookings or wait for the hold to expire.',409);
    if(!units.length) {
      if(hold){await client.storageAllocation.deleteMany({where:{holdId:hold.id}});await client.warehouseSpaceHold.update({where:{id:hold.id},data:{state:'cancelled'}});}
      return null;
    }
    await checkPositionAvailability(client,warehouse,input.start,input.end,units,hold?.id);
    const expiresAt=hold?.expiresAt??new Date(now.getTime()+holdDuration);
    const activeMembership=await client.workspaceMember.findFirst({where:{userId:owner,status:'ACTIVE'},orderBy:{createdAt:'asc'},select:{workspaceId:true}});
    const activeSess=await client.session.findFirst({where:{userId:owner,expiresAt:{gt:now}},orderBy:{expiresAt:'desc'},select:{activeWorkspaceId:true}});
    const workspaceId=activeSess?.activeWorkspaceId??activeMembership?.workspaceId??null;
    const selection=toJson(input),start=asDate(input.start),end=asDate(input.end);
    const result=hold
      ?await client.warehouseSpaceHold.update({where:{id:hold.id},data:{selection,start,end,...(workspaceId&&!hold.workspaceId?{workspaceId}:{})}})
      :await client.warehouseSpaceHold.create({data:{warehouse,ownerId:owner,workspaceId,start,end,expiresAt,state:'held',selection}});
    await client.storageAllocation.deleteMany({where:{holdId:result.id}});
    try {
      await client.storageAllocation.createMany({data:units.map(unit=>({warehouse,position:unit.code,start,end,kind:'hold',holdId:result.id,ownerId:owner,workspaceId}))});
    } catch(err:unknown) {
      const code=typeof err==='object'&&err&&'code' in err?String((err as {code?:unknown}).code):'';
      if(code==='P2002'||code==='23P01'||(err instanceof Error&&/StorageAllocation_warehouse_position_daterange_excl|23P01/i.test(err.message))){
        throw new Problem('Another booking, hold or block already uses one of those positions. Choose another position or change the dates.',409);
      }
      throw err;
    }
    if(!hold&&!facility.previewOnly)await notify(client,owner,'Warehouse positions held',result.id,'Your selected positions are held for ten minutes.');
    if(!hold)void trackUserEventServer(owner,'booking_started',{warehouse,positions:input.codes,start:input.start,end:input.end});
    return presentHold(result);
  });
}
export async function releaseSpaceHold(id:string,owner:string) {
  return transaction(async client=>{
    const hold=await ownedSpaceHold(id,owner,client);
    if(hold.state==='held'){
      await client.storageAllocation.deleteMany({where:{holdId:id,kind:'hold'}});
      return presentHold(await client.warehouseSpaceHold.update({where:{id},data:{state:'cancelled'}}));
    }
    if(hold.state==='payment_started'){
      if(hold.bookingKey){
        const booking=await get('booking',hold.bookingKey,client);
        if(booking&&['confirmed','active','rescheduled','completed'].includes(String(booking.status??''))){
          throw new Problem('This booking is already confirmed and cannot be released.',409);
        }
        if(booking&&booking.status==='payment_started'){
          const history=Array.isArray(booking.history)?booking.history:[];
          await save(client,'booking',booking.key,{
            ...booking,
            status:'cancelled',
            note:'Cancelled by customer to change warehouse slots.',
            history:[...history,{type:'Hold released to change slots',at:new Date().toISOString()}],
          },booking.ownerId);
        }
      }
      await client.storageAllocation.deleteMany({where:{holdId:id,kind:'hold'}});
      const updated=await client.warehouseSpaceHold.update({where:{id},data:{state:'cancelled'}});
      return presentHold(updated);
    }
    return presentHold(hold);
  });
}
export async function priceSpaces(client:Store,facility:Row,design:Layout,input:Selection,review:Review) {
  const siteConfig=await getSiteConfig(client);
  const facilityTaxPct=resolveEffectiveGstPct(facility.tax,'warehouse',siteConfig);
  const days=assertDates(facility,input.start,input.end),months=Math.max(1,Math.ceil(days/30));
  const units=selectedUnits(design,input);
  if(!units.length)throw new Problem('Select at least one position.');
  const size=quantities(input,units);
  let multiplier=0;
  for(let day=0;day<days;day++){
    const date=iso(new Date(Date.parse(input.start)+day*86400_000));
    const seasonal=design.seasonal.find(rule=>rule.start<=date&&rule.end>date)?.multiplier??1;
    const peak=(design.peakPeriods??[]).find(rule=>rule.start<=date&&rule.end>date)?.multiplier??1;
    multiplier+=seasonal*peak;
  }
  multiplier/=days;
  const monthly=input.billing==='monthly'||input.billing==='custom'&&units.some(unit=>unitRateFor(design,unit).daily===null);
  const perSqFt=rupees(design.sizePricing?.perSqFt??0),perCuFt=rupees(design.sizePricing?.perCuFt??0);
  const lines:{label:string;amount:number;tax:number;kind:'base'|'addon'|'surcharge'}[]=units.map(unit=>{
    const rate=unitRateFor(design,unit);
    const periodCount=monthly?months:days;
    const baseRate=rupees(monthly?rate.monthly:rate.daily);
    const sizeExtra=perSqFt*squareFeet(unit)+perCuFt*cubicFeet(unit);
    const unitAmount=Math.round((baseRate+sizeExtra)*periodCount*multiplier*rate.typeMultiplier*rate.zoneMultiplier)+rupees(rate.zoneSurcharge);
    const unitTaxPct=unit.tax!==null&&unit.tax!==undefined?unit.tax:facilityTaxPct;
    return {label:unit.code+' · '+(monthly?months+' × 30-day period':days+' day(s)'),amount:unitAmount,tax:unitTaxPct,kind:'base'};
  });
  const baseAmount=lines.reduce((sum,line)=>sum+line.amount,0);
  const picked=[...new Set(review.addons)];
  let addonAmount=0;
  for(const key of picked) {
    const addon=facility.addons?.find((row:RecordData)=>row.key===key);
    if(!addon)throw new Problem('An add-on is no longer offered by this warehouse.');
    const amount=rupees(addon.price);
    addonAmount+=amount;
    lines.push({label:addon.title,amount,tax:facilityTaxPct,kind:'addon' as const});
  }
  const extras=[['Handling',rupees(facility.handling)],['Category surcharge',rupees(design.categoryFees.find(row=>row.category.toLowerCase()===input.category.toLowerCase())?.fee)],['Weight surcharge',Math.round(rupees(design.weightFee)*input.weight)]] as const;
  let surchargeAmount=0;
  for(const [label,amount] of extras)if(amount){surchargeAmount+=amount;lines.push({label,amount,tax:facilityTaxPct,kind:'surcharge' as const});}
  const subtotal=lines.reduce((sum,line)=>sum+line.amount,0);
  let discount=Math.round(subtotal*design.discount/100);
  if(review.coupon?.trim()) {
    const coupon=await get('coupon',review.coupon.trim().toUpperCase(),client);
    if(!coupon||!active(coupon)||coupon.expires&&coupon.expires<indiaDate()||coupon.applies&&!['all','booking'].includes(coupon.applies)||subtotal<rupees(coupon.minimum))throw new Problem('This coupon cannot be applied.');
    discount+=coupon.type==='fixed'?rupees(coupon.value):Math.round((subtotal-discount)*coupon.value/100);
  }
  discount=Math.min(subtotal,discount);
  const tax=Math.round(lines.reduce((sum,line)=>sum+line.amount*line.tax*(subtotal?1-discount/subtotal:1)/100,0));
  const total=subtotal-discount+tax;
  const effectiveDepositPercent=resolveEffectiveDepositPercent(facility.depositPercent,siteConfig);
  const amount=review.deposit&&effectiveDepositPercent<100?Math.round(total*effectiveDepositPercent/100):total;
  const minPaise=Math.max(100,Math.round(siteConfig.commerce.minCheckoutAmountInr*100));
  if(!Number.isSafeInteger(amount)||amount<minPaise||amount>500_000_000)throw new Problem('The configured quote is outside online checkout limits.');
  const storageTypes=[...new Set(units.map(unit=>unit.type))];
  const taxableBase=Math.max(0,subtotal-discount);
  const effectiveTaxRatePct=lines.length>0&&lines.every(l=>l.tax===lines[0].tax)
    ?lines[0].tax
    :taxableBase>0?Number(((tax/taxableBase)*100).toFixed(2)):facilityTaxPct;
  return {
    lines:lines.map(({label,amount,tax})=>({label,amount,tax})),
    baseAmount,
    addonAmount,
    surchargeAmount,
    storageTypes,
    subtotal,
    discount,
    tax,
    effectiveTaxRatePct,
    effectiveTaxRateBps:Math.round(effectiveTaxRatePct*100),
    sacCode:siteConfig.tax.defaultWarehouseSacCode,
    total,
    amount,
    days,
    months,
    monthly,
    deposit:total-amount,
    depositPercent:effectiveDepositPercent,
    size,
    units,
    token:JSON.stringify([input.start,input.end,input.codes,review,subtotal,discount,tax,total,amount]),
  };
}
export async function availableReceiving(facility:Row,start:string,end:string,client:Store=db,excludeBooking?:string) {
  const slots=(await list('slot',client)).filter(slot=>active(slot)&&slot.facility===facility.key&&slot.date>=start&&slot.date<end&&!facility.blockedDates?.includes(slot.date)&&
    Date.parse(slot.date+'T'+slot.time+':00+05:30')>Date.now()+(facility.cutoffHours??0)*3600000);
  const booked=(await list('booking',client)).filter(row=>row.facility===facility.key&&row.key!==excludeBooking&&!concluded.includes(row.status)&&
    (!['pending','payment_started'].includes(row.status)||Date.parse(row.expiresAt)>Date.now()));
  return slots.filter(slot=>booked.filter(row=>row.slot===slot.key).length<slot.capacity&&
    (!facility.dailyArrivals||booked.filter(row=>row.appointmentDate===slot.date).length<facility.dailyArrivals))
    .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}
export async function spaceReview(id:string,owner:string,raw:unknown) {
  const review=reviewSchema.parse(raw),hold=await ownedSpaceHold(id,owner);
  if(hold.state!=='held'||hold.expiresAt<=new Date())throw new Problem('Your hold expired. Select positions again.',409);
  const {facility,design}=await mappedWarehouse(hold.warehouse);
  const input=selectionSchema.parse(hold.selection);
  const [quote,slots]=await Promise.all([priceSpaces(db,facility,design,input,review),availableReceiving(facility,input.start,input.end)]);
  return {quote,slots:slots.map(({key,date,time})=>({key,date,time})),hold:presentHold(hold)};
}
export async function prepareSpacePayment(id:string,owner:string,raw:unknown) {
  const data=z.object({review:reviewSchema,customer:bookerSchema,token:z.string().max(16000)}).parse(raw);
  await expireSpaceHolds();
  return transaction(async client=>{
    await expireSpaceHolds(client);
    const hold=await ownedSpaceHold(id,owner,client);
    const extendedExpiry=new Date(Math.max(hold.expiresAt.getTime(),Date.now()+10*60_000));
    if(hold.state==='payment_started'&&hold.bookingKey){
      const existing=await get('booking',hold.bookingKey,client);
      if(existing?.providerOrder){
        if(hold.expiresAt<extendedExpiry){
          await client.warehouseSpaceHold.update({where:{id},data:{expiresAt:extendedExpiry}});
          await save(client,'booking',existing.key,{...existing,expiresAt:extendedExpiry.toISOString()},owner);
        }
        return {record:{...existing,expiresAt:extendedExpiry.toISOString()},existing:true};
      }
      throw new Problem('Payment setup is already in progress. Check your booking shortly.',409);
    }
    if(hold.state!=='held'||hold.expiresAt<=new Date())throw new Problem('Your hold has expired.',409);
    if(data.customer.documentKey&&(await get('document',data.customer.documentKey,client))?.ownerId!==owner)throw new Problem('Document not found.',404);
    const {facility,design}=await mappedWarehouse(hold.warehouse,client);
    if(facility.previewOnly)throw new Problem('Payments are disabled for the preview warehouse.',403);
    const parsedSelection=selectionSchema.parse(hold.selection);
    const input=data.customer.category!==undefined&&data.customer.category!==parsedSelection.category?{...parsedSelection,category:data.customer.category}:parsedSelection;
    const quote=await priceSpaces(client,facility,design,input,data.review);
    if(data.token!==quote.token)throw new Problem('The price changed. Refresh your quote before paying.',409);
    if(!quote.size.sufficient)throw new Problem('Select enough space and weight capacity for your goods.');
    const allocations=await client.storageAllocation.findMany({where:{holdId:id,kind:'hold'}});
    if(allocations.length!==input.codes.length||input.codes.some(code=>!allocations.some(row=>row.position===code)))throw new Problem('Some positions left your hold. Choose them again.',409);
    const [slotList,policyRow,wsMembership,wsSess]=await Promise.all([
      availableReceiving(facility,input.start,input.end,client),
      client.facilityRatePolicy.findUnique({where:{warehouse:facility.key}}),
      client.workspaceMember.findFirst({where:{userId:owner,status:'ACTIVE'},orderBy:{createdAt:'asc'},select:{workspaceId:true}}),
      client.session.findFirst({where:{userId:owner,expiresAt:{gt:new Date()}},orderBy:{expiresAt:'desc'},select:{activeWorkspaceId:true}}),
    ]);
    const slot=slotList.find(row=>row.key===data.review.slot);
    if(!slot)throw new Problem('Select an available receiving appointment before paying.',409);
    const workspaceId=hold.workspaceId??wsSess?.activeWorkspaceId??wsMembership?.workspaceId??undefined;
    const acceptedBillingPolicy={
      storageBillingBasis:policyRow?.storageBillingBasis??'RESERVED',
      palletDayRatePaise:policyRow?.palletDayRatePaise??Math.round((quote.baseAmount/Math.max(1,quote.days*quote.units.length))),
      cartonHandlingPaise:policyRow?.cartonHandlingPaise??0,
      orderDispatchPaise:policyRow?.orderDispatchPaise??0,
      timezone:policyRow?.timezone??'Asia/Kolkata',
      partialDayRule:policyRow?.partialDayRule??'CEIL_FULL_DAY',
      acceptedAt:new Date().toISOString(),
    };
    const reference=ref('ZB'),{token,units,...pricing}=quote;
    const record=await save(client,'booking',reference,{
      ...data.customer,...pricing,mapped:true,spaceHold:id,workspaceId,acceptedBillingPolicy,facility:facility.key,facilityName:facility.title,facilityContact:facility.contact,unit:input.requirement??'mapped',
      unitTitle:units.length===1?units[0].type:'Storage positions',positionCodes:input.codes,quoteUnits:units.map(unit=>({code:unit.code,zone:unit.zone,type:unit.type,capacity:unit.capacity,weight:unit.weight})),
      start:input.start,end:input.end,quantity:input.count||Math.ceil(input.requested??units.length),category:input.category,description:data.customer.instructions||input.category||'Warehouse goods',
      addons:data.review.addons,coupon:data.review.coupon,slot:slot.key,appointmentDate:slot.date,time:slot.time,
      status:'payment_started',expiresAt:extendedExpiry.toISOString(),history:[{type:'Positions held',at:hold.createdAt.toISOString()},{type:'Payment started',at:new Date().toISOString()}],
    },owner);
    await client.warehouseSpaceHold.update({where:{id},data:{state:'payment_started',bookingKey:reference,expiresAt:extendedExpiry}});
    await client.storageAllocation.updateMany({where:{holdId:id},data:{bookingKey:reference}});
    await syncWarehouseBookingRecord(client,record);
    return {record,existing:false};
  });
}
export async function failMappedPayment(client:Store,booking:Row,reason:string) {
  if(!booking.mapped||booking.status!=='payment_started')return;
  await client.storageAllocation.deleteMany({where:{holdId:booking.spaceHold,kind:'hold'}});
  await client.warehouseSpaceHold.updateMany({where:{id:booking.spaceHold,state:'payment_started'},data:{state:'payment_failed'}});
  const failed=await save(client,'booking',booking.key,{...booking,status:'payment_failed',history:[...(booking.history??[]),{type:'Payment failed',at:new Date().toISOString(),note:reason}]},booking.ownerId);
  await syncWarehouseBookingRecord(client,failed);
  if(booking.ownerId)await notify(client,booking.ownerId,'Warehouse payment failed',booking.key,'The positions were released. Choose them again to retry.',booking.whatsappConsent?booking.phone:undefined);
}
export async function acceptMappedCapture(client:Store,booking:Row,eventId?:string) {
  if(!eventId)throw new Problem('Waiting for the authenticated payment webhook.',409);
  const hold=await client.warehouseSpaceHold.findUnique({where:{id:booking.spaceHold}});
  if(!hold||hold.state!=='payment_started'||hold.expiresAt<=new Date()||booking.status!=='payment_started') {
    if(hold?.state==='payment_started') {
      await client.storageAllocation.deleteMany({where:{holdId:hold.id,kind:'hold'}});
      await client.warehouseSpaceHold.update({where:{id:hold.id},data:{state:'expired'}});
    }
    throw new Problem('The checkout hold is no longer active.',409);
  }
  try {
    const updated=await client.storageAllocation.updateMany({where:{holdId:hold.id,kind:'hold'},data:{kind:'booking',bookingKey:booking.key}});
    if(updated.count!==booking.positionCodes.length)throw new Error('Storage allocation count failed verification.');
    await client.warehouseSpaceHold.update({where:{id:hold.id},data:{state:'confirmed'}});
    await client.bookingQrRef.upsert({
      where:{bookingKey:booking.key},
      create:{
        token:'ZQR-'+randomUUID().replaceAll('-','').slice(0,24).toUpperCase(),
        bookingKey:booking.key,
        warehouse:booking.facility,
        workspaceId:booking.workspaceId??hold.workspaceId??null,
      },
      update:{workspaceId:booking.workspaceId??hold.workspaceId??null},
    });
  } catch(err:unknown) {
    const code=typeof err==='object'&&err&&'code' in err?String((err as {code?:unknown}).code):'';
    if(code==='P2002'||code==='23P01'||(err instanceof Error&&/StorageAllocation_warehouse_position_daterange_excl|23P01/i.test(err.message))){
      throw new Problem('Selected storage positions are no longer available.',409);
    }
    throw err;
  }
}
export type SpaceQuoteResult=SpaceQuote;

export async function spaceEditor(warehouse:string,roleCanViewMedia:boolean) {
  const facility=await warehouseRecord(warehouse);
  const [layout,versions,media]=await Promise.all([
    db.warehouseLayout.findUnique({where:{warehouse}}),
    db.warehouseLayoutVersion.findMany({where:{warehouse},orderBy:{version:'desc'},take:35,select:{version:true,actorId:true,createdAt:true}}),
    list('media'),
  ]);
  return {facility:{key:warehouse,title:facility.title},draft:layout?.draft?layoutSchema.parse(layout.draft):emptyLayout,
    published:layout?.published?layoutSchema.parse(layout.published):null,revision:layout?.revision??0,version:layout?.version??0,
    versions:versions.map(row=>({...row,createdAt:row.createdAt.toISOString()})),
    media:media.filter(row=>!row.archived&&row.revision&&(roleCanViewMedia||row.published||row.floorWarehouse===warehouse)).map(row=>({key:row.key,title:row.title,visual:mediaVisual(row,!row.published),published:row.published})),
  };
}
export async function saveSpaceDesign(warehouse:string,actor:Actor,raw:unknown) {
  const input=z.object({revision:z.number().int().nonnegative(),action:z.enum(['draft','publish','restore']),layout:layoutSchema.optional(),version:z.number().int().positive().optional()}).parse(raw);
  const saved=await transaction(async client=>{
    const facility=await warehouseRecord(warehouse,client);
    const current=await client.warehouseLayout.findUnique({where:{warehouse}});
    if((current?.revision??0)!==input.revision)throw new Problem('The draft changed in another session. Download your work and reload before saving.',409);
    const restored=input.action==='restore'&&input.version?await client.warehouseLayoutVersion.findUnique({where:{warehouse_version:{warehouse,version:input.version}}}):null;
    const design=input.action==='restore'?restored&&layoutSchema.parse(restored.design):input.layout;
    if(!design)throw new Problem('The requested layout version is missing.');
    const revision=input.revision+1;
    if(input.action!=='publish') {
      await client.warehouseLayout.upsert({where:{warehouse},create:{warehouse,draft:toJson(design),revision},update:{draft:toJson(design),revision}});
      await audit(client,actor,input.action==='restore'?'restore layout version to draft':'save layout draft',warehouse,{revision,sourceVersion:input.version});
      return {revision,version:current?.version??0,draft:design};
    }
    await expireSpaceHolds(client);
    if(!design.units.length)throw new Problem('Add at least one storage position before publishing.');
    if(design.units.some(unit=>unit.state==='open'&&unit.monthly===0&&(!unit.daily||unit.daily===0)))throw new Problem('Set a payable rate for every open position.');
    if(!current?.published&&(await list('booking',client)).some(row=>row.facility===warehouse&&!row.mapped&&!concluded.includes(row.status)&&row.end>indiaDate()&&
      (row.status!=='pending'||Date.parse(row.expiresAt)>Date.now())))
      throw new Problem('Finish or move the warehouse’s existing pooled-capacity bookings before publishing a position layout.',409);
    const references=await client.storageAllocation.findMany({where:{warehouse,end:{gt:asDate(indiaDate())}},select:{position:true,kind:true}});
    const previousDesign=current?.published?layoutSchema.parse(current.published):emptyLayout;
    for(const {position} of references){
      const next=design.units.find(unit=>unit.code===position);
      const before=previousDesign.units.find(unit=>unit.code===position);
      if(!next||before&&(before.state!==next.state||before.type!==next.type||before.width!==next.width||before.length!==next.length||before.height!==next.height||before.capacity>next.capacity||before.weight>next.weight))
        throw new Problem('Position '+position+' has current or future allocations. Keep its identity and capacity until they end.',409);
    }
    if(design.background){
      const image=await get('media',design.background,client);
      if(image?.floorWarehouse===warehouse&&image.revision&&!image.archived&&!image.published)
        await save(client,'media',image.key,{...image,published:true},image.ownerId);
      else if(!activeMedia(image))throw new Problem('Publish the floor-plan image in Media library before using it on a public map.');
    }
    const version=(current?.version??0)+1;
    await client.warehouseLayout.upsert({where:{warehouse},create:{warehouse,draft:toJson(design),published:toJson(design),revision,version},update:{draft:toJson(design),published:toJson(design),revision,version}});
    await client.storagePosition.updateMany({where:{warehouse},data:{published:false}});
    for(const unit of design.units)await client.storagePosition.upsert({where:{warehouse_code:{warehouse,code:unit.code}},
      create:{warehouse,code:unit.code,details:toJson(unit)},update:{details:toJson(unit),published:true}});
    await client.warehouseLayoutVersion.create({data:{warehouse,version,design:toJson(design),actorId:actor.id}});
    const changed=design.units.flatMap(unit=>{
      const old=previousDesign.units.find(row=>row.code===unit.code);
      return !old||old.state!==unit.state||old.daily!==unit.daily||old.monthly!==unit.monthly||old.tax!==unit.tax
        ?[{position:unit.code,before:old&&{state:old.state,daily:old.daily,monthly:old.monthly,tax:old.tax},after:{state:unit.state,daily:unit.daily,monthly:unit.monthly,tax:unit.tax}}]:[];
    });
    await audit(client,actor,'publish warehouse layout',warehouse,{version,positionCount:design.units.length,priceAndStatus:changed});
    return {revision,version,draft:design,published:design,facility:{key:warehouse,title:facility.title}};
  });
  revalidateStorefront('warehouse',warehouse);
  return saved;
}
function activeMedia(row:Row|null){return !!row&&active(row)&&!!row.revision;}
export async function spaceBlocks(warehouse:string) {
  await warehouseRecord(warehouse);
  const blocks=await db.storageAllocation.findMany({where:{warehouse,kind:{in:['maintenance','reserved']}},orderBy:[{start:'desc'},{blockKey:'asc'}]});
  const grouped=new Map<string,{key:string;positions:string[];start:string;end:string;kind:string;note?:string;owner?:string}>();
  for(const block of blocks)if(block.blockKey){
    const previous=grouped.get(block.blockKey);
    if(previous)previous.positions.push(block.position);
    else grouped.set(block.blockKey,{key:block.blockKey,positions:[block.position],start:iso(block.start),end:iso(block.end),kind:block.kind,note:block.note??undefined,owner:block.ownerId??undefined});
  }
  return [...grouped.values()];
}
export async function blockSpaces(warehouse:string,actor:Actor,raw:unknown) {
  const id=z.string().regex(/^[A-Za-z0-9_-]{1,60}$/);
  const input=z.object({start:z.iso.date(),end:z.iso.date(),codes:z.array(id).min(1).max(80),kind:z.enum(['maintenance','reserved']),
    note:z.string().trim().min(1).max(500),customer:z.email().optional()}).parse(raw);
  return transaction(async client=>{
    await expireSpaceHolds(client);
    const {facility,design}=await adminDesign(warehouse,client);
    assertDates(facility,input.start,input.end,false);
    const codes=[...new Set(input.codes)], units=codes.map(code=>design.units.find(unit=>unit.code===code));
    if(units.some(unit=>!unit))throw new Problem('Choose published positions.');
    await checkPositionAvailability(client,warehouse,input.start,input.end,units as Position[],undefined,undefined,true);
    const owner=input.customer?await client.user.findUnique({where:{email:input.customer.toLowerCase()},select:{id:true}}):undefined;
    if(input.customer&&!owner)throw new Problem('Customer account not found.',404);
    if(input.kind==='maintenance'&&owner)throw new Problem('Only admin reservations can be assigned to a customer.');
    const blockKey=ref('WB');
    await client.storageAllocation.createMany({data:codes.map(position=>({warehouse,position,start:asDate(input.start),end:asDate(input.end),
      kind:input.kind,blockKey,ownerId:owner?.id,note:input.note}))});
    await audit(client,actor,'create '+input.kind,warehouse,{blockKey,...input});
    if(owner)await notify(client,owner.id,'Warehouse positions reserved by staff',blockKey,'Staff reserved '+codes.join(', ')+' for '+input.start+' to '+input.end+'.');
    return {blockKey};
  });
}
export async function removeSpaceBlock(warehouse:string,blockKey:string,actor:Actor) {
  return transaction(async client=>{
    const result=await client.storageAllocation.deleteMany({where:{warehouse,blockKey,kind:{in:['maintenance','reserved']}}});
    if(!result.count)throw new Problem('Availability block not found.',404);
    await audit(client,actor,'remove availability block',warehouse,{blockKey,positions:result.count});
    return {ok:true};
  });
}
async function releaseMappedAllocation(client:Store,booking:Row) {
  await client.storageAllocation.deleteMany({where:{bookingKey:booking.key}});
  if(booking.spaceHold)await client.warehouseSpaceHold.updateMany({where:{id:booking.spaceHold,state:{notIn:['expired','payment_failed']}},data:{state:'cancelled'}});
}
export async function mutateMappedBooking(warehouse:string,reference:string,actor:Actor,raw:unknown,admin=false) {
  const input=z.object({action:z.enum(['cancel','reschedule','note','approve','discount']),note:z.string().max(1000).optional(),slot:z.string().max(100).optional(),
    start:z.iso.date().optional(),end:z.iso.date().optional(),codes:z.array(z.string().max(60)).min(1).max(40).optional(),discountAmount:z.number().positive().max(1_000_000).optional()}).parse(raw);
  return transaction(async client=>{
    const booking=await get('booking',reference,client);
    if(!booking?.mapped||booking.facility!==warehouse||!admin&&booking.ownerId!==actor.id)throw new Problem('Booking not found.',404);
    const at=new Date().toISOString();
    const log=(type:string,note?:string)=>[...(booking.history??[]),{type,at,note}];
    let updates:RecordData;
    if(input.action==='cancel') {
      if(!['confirmed','rescheduled','payment_started'].includes(booking.status)||booking.received>0)throw new Problem('Only unused bookings may be cancelled.',409);
      await releaseMappedAllocation(client,booking);
      updates={status:'cancelled',history:log('Booking cancelled')};
      if(booking.receipt)await save(client,'ticket',ref('ZT'),{title:'Review warehouse booking refund',reference,status:'open',description:input.note},booking.ownerId);
    } else if(input.action==='reschedule') {
      if(!admin)throw new Problem('Ask warehouse staff to change a confirmed booking.',403);
      if(!['confirmed','rescheduled'].includes(booking.status)||booking.received>0||!input.start||!input.end||!input.slot)throw new Problem('An unused confirmed booking and a new receiving appointment are needed.',409);
      const {facility,design}=await mappedWarehouse(warehouse,client);
      assertDates(facility,input.start,input.end);
      const codes=input.codes??booking.positionCodes;
      if(new Set(codes).size!==codes.length||codes.length!==booking.positionCodes.length||daysBetween(input.start,input.end)!==daysBetween(booking.start,booking.end))
        throw new Problem('Use the same number of positions and the same booking duration. Rebook to change the price or duration.');
      const units=codes.map((code:string)=>design.units.find(unit=>unit.code===code));
      if(units.some((unit:Position|undefined)=>!unit))throw new Problem('Choose valid positions.');
      const hold=await client.warehouseSpaceHold.findUnique({where:{id:booking.spaceHold}});
      const selection=selectionSchema.parse(hold?.selection);
      const nextInput={...selection,codes,start:input.start,end:input.end};
      const nextQuote=await priceSpaces(client,facility,design,nextInput,{addons:booking.addons??[],coupon:booking.coupon,deposit:booking.total>booking.amount});
      if(nextQuote.total!==booking.total||!nextQuote.size.sufficient)throw new Problem('This move changes the price or provides insufficient capacity. Cancel and rebook.');
      await checkPositionAvailability(client,warehouse,input.start,input.end,nextQuote.units,undefined,booking.key);
      const slot=(await availableReceiving(facility,input.start,input.end,client,booking.key)).find(row=>row.key===input.slot);
      if(!slot)throw new Problem('The requested receiving appointment is full.',409);
      await client.storageAllocation.deleteMany({where:{bookingKey:booking.key}});
      await client.storageAllocation.createMany({data:codes.map((position:string)=>({warehouse,position,start:asDate(input.start!),end:asDate(input.end!),
        kind:'booking',bookingKey:booking.key,holdId:booking.spaceHold,ownerId:booking.ownerId}))});
      updates={status:'rescheduled',positionCodes:codes,quoteUnits:nextQuote.units.map(({code,zone,type,capacity,weight})=>({code,zone,type,capacity,weight})),
        start:input.start,end:input.end,appointmentDate:slot.date,time:slot.time,slot:slot.key,history:log('Booking rescheduled or positions reassigned')};
    } else if(input.action==='approve'){
      if(!admin)throw new Problem('Staff approval is required.',403);
      if(booking.status!=='payment_started'||booking.warehouseApproval==='approved'||Date.parse(booking.expiresAt)<=Date.now())
        throw new Problem('Only an unreviewed pending booking with a live hold may be approved.',409);
      const result=await save(client,'booking',booking.key,{...booking,warehouseApproval:'approved',approvedAt:at,
        history:log('Warehouse details approved')},booking.ownerId);
      await audit(client,actor,'approve pending warehouse details',warehouse,{booking:reference});
      return result;
    } else if(input.action==='discount'){
      if(!admin||!input.discountAmount)throw new Problem('Enter a discount amount in INR.');
      const paise=Math.round(input.discountAmount*100);
      if(booking.status==='payment_started'&&!booking.providerOrder){
        const discount=Math.min(booking.subtotal,Math.max(0,(booking.discount??0)+paise));
        const ratio=booking.subtotal?1-discount/booking.subtotal:1;
        const tax=Math.round((booking.lines??[]).reduce((sum:number,line:RecordData)=>sum+line.amount*(line.tax??0)*ratio/100,0));
        const total=Math.max(100,booking.subtotal-discount+tax);
        const amount=booking.total>booking.amount?Math.round(total*(booking.amount/Math.max(1,booking.total))):total;
        updates={discount,tax,total,amount,deposit:total-amount,adminDiscount:paise,history:log('Admin discount applied ('+input.discountAmount+' INR)',input.note)};
      } else {
        updates={adminDiscount:(booking.adminDiscount??0)+paise,history:log('Admin discount credit recorded ('+input.discountAmount+' INR)',input.note)};
      }
    } else {
      if(!admin||!input.note?.trim())throw new Problem('Enter an internal note.');
      await save(client,'warehouse-internal-note',ref('NT'),{warehouse,reference,text:input.note,actor:actor.email});
      await audit(client,actor,'add internal warehouse booking note',warehouse,{booking:reference});
      return {ok:true};
    }
    const result=await save(client,'booking',booking.key,{...booking,...updates},booking.ownerId);
    await syncWarehouseBookingRecord(client,result);
    await audit(client,actor,input.action+' mapped booking',warehouse,{booking:reference,note:input.note,before:booking.positionCodes,after:result.positionCodes,discount:result.discount});
    if(booking.ownerId)await notify(client,booking.ownerId,input.action==='cancel'?'Warehouse booking cancelled':'Warehouse booking changed',reference,'Review the latest booking information in your account.',booking.whatsappConsent?booking.phone:undefined);
    return result;
  });
}
export async function onMappedRefund(client:Store,payment:Row) {
  const booking=await get('booking',payment.reference,client);
  if(!booking?.mapped||!booking.ownerId)return;
  if((booking.balance??0)>0){
    await notify(client,booking.ownerId,'Warehouse refund completed',booking.key,'Payment was refunded. Positions remain occupied until staff clear stored inventory.');
    return;
  }
  await releaseMappedAllocation(client,booking);
  await save(client,'booking',booking.key,{...booking,status:'refunded',history:[...(booking.history??[]),{type:'Refund completed',at:new Date().toISOString()}]},booking.ownerId);
  await notify(client,booking.ownerId,'Warehouse refund completed',booking.key,'The payment was refunded and the positions released.');
}
export async function mappedInventory(warehouse:string,actor:Actor,raw:unknown) {
  const count=z.number().int().nonnegative().max(1_000_000);
  const input=z.object({reference:z.string().max(60),position:z.string().max(60),sku:z.string().trim().min(1).max(80),title:z.string().trim().min(1).max(140),
    category:z.string().max(140).optional(),media:z.string().uuid().optional(),received:count,returned:count,dispatched:count,damaged:count,reorder:count}).parse(raw);
  return transaction(async client=>{
    const booking=await get('booking',input.reference,client);
    if(!booking?.mapped||booking.facility!==warehouse||!booking.ownerId||!booking.positionCodes.includes(input.position)||
      !['confirmed','rescheduled','active'].includes(booking.status))throw new Problem('Select an active booking and one of its positions.',404);
    if(input.media&&!activeMedia(await get('media',input.media,client)))throw new Problem('Select a published product image.');
    const balance=input.received+input.returned-input.dispatched;
    if(balance<input.damaged)throw new Problem('Dispatched and damaged counts cannot exceed received and returned inventory.');
    const identity={bookingKey:booking.key,position:input.position,sku:input.sku};
    const previous=await client.warehouseInventory.findUnique({where:{bookingKey_position_sku:identity}});
    const samePosition=await client.warehouseInventory.findMany({where:{warehouse,position:input.position}});
    const newInbound=input.received>(previous?.received??0)||input.returned>(previous?.returned??0);
    if(newInbound&&samePosition.some(row=>row.bookingKey!==booking.key&&row.received+row.returned-row.dispatched>0))
      throw new Problem('A different customer still has goods in this position.',409);
    if(input.received>(previous?.received??0)&&(indiaDate()<booking.start||indiaDate()>=booking.end))
      throw new Problem('Inbound stock can only be received during the booked storage period.',409);
    const stored=samePosition.filter(row=>row.id!==previous?.id).reduce((sum,row)=>sum+row.received+row.returned-row.dispatched,0);
    const unit=await client.storagePosition.findUnique({where:{warehouse_code:{warehouse,code:input.position}}});
    if(!unit||balance+stored>(unit.details as unknown as Position).capacity)throw new Problem('This position cannot hold that quantity.');
    const {reference,...details}=input;
    const result=await client.warehouseInventory.upsert({where:{bookingKey_position_sku:identity},create:{warehouse,bookingKey:booking.key,ownerId:booking.ownerId,...details},update:details});
    const records=await client.warehouseInventory.findMany({where:{bookingKey:booking.key}});
    const totals=records.reduce((sum,row)=>({
      received:sum.received+row.received,returned:sum.returned+row.returned,released:sum.released+row.dispatched,damaged:sum.damaged+row.damaged,
      balance:sum.balance+row.received+row.returned-row.dispatched,
    }),{received:0,returned:0,released:0,damaged:0,balance:0});
    await save(client,'booking',booking.key,{...booking,...totals,status:totals.received?'active':booking.status,
      history:[...(booking.history??[]),{type:'Warehouse inventory updated',at:new Date().toISOString(),location:input.position}]},booking.ownerId);
    await audit(client,actor,'update warehouse stock',warehouse,{booking:booking.key,sku:input.sku,position:input.position,before:previous,after:result});
    return result;
  });
}
export async function completeMappedBooking(warehouse:string,reference:string,actor:Actor) {
  return transaction(async client=>{
    const booking=await get('booking',reference,client);
    if(!booking?.mapped||booking.facility!==warehouse||!['confirmed','rescheduled','active'].includes(booking.status)||(booking.balance??0)>0)
      throw new Problem('Only a confirmed warehouse booking with no stock remaining may be completed.',409);
    await client.storageAllocation.deleteMany({where:{bookingKey:reference}});
    const completed=await save(client,'booking',booking.key,{...booking,status:'completed',history:[...(booking.history??[]),{type:'Warehouse booking completed',at:new Date().toISOString()}]},booking.ownerId);
    await syncWarehouseBookingRecord(client,completed);
    await audit(client,actor,'complete warehouse booking',warehouse,{booking:reference});
    return {ok:true};
  });
}

export async function remindEndingWarehouseBookings() {
  const today=indiaDate(),tomorrow=iso(new Date(Date.parse(today)+86400_000));
  await transaction(async client=>{
    const rows=(await list('booking',client)).filter(row=>row.mapped&&row.ownerId&&['confirmed','rescheduled','active'].includes(row.status)&&row.end>=today&&row.end<=tomorrow);
    for(const row of rows.slice(0,100)){
      const key='warehouse-ending-'+row.key+'-'+row.end;
      if(await get('notification',key,client))continue;
      await save(client,'notification',key,{title:'Warehouse booking ending',reference:row.key,message:'Your warehouse booking ends on '+row.end+'. Please arrange collection with the warehouse team.',
        phone:row.whatsappConsent?row.phone:undefined,status:'pending'},row.ownerId);
    }
  });
}

const pricingWarehouseSchema=z.object({
  tax:z.number().min(0).max(100).nullable().optional(),
  handling:z.number().min(0).max(10_000_000).default(0),
  inboundRate:z.number().min(0).max(10_000_000).default(0),
  skuRate:z.number().min(0).max(10_000_000).default(0),
  depositPercent:z.number().min(1).max(100).nullable().optional(),
  minDays:z.number().int().min(1).max(365).default(1),
  maxDays:z.number().int().min(1).max(365).default(365),
  addons:z.array(z.object({key:z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),title:z.string().trim().min(1).max(220),price:z.number().min(0).max(10_000_000)})).max(20).default([]),
}).refine(w=>w.minDays<=w.maxDays,'Maximum days must exceed minimum days.');

export async function adminWarehousePricing(warehouse:string) {
  const [facility,layout,coupons,siteConfig]=await Promise.all([
    warehouseRecord(warehouse),
    db.warehouseLayout.findUnique({where:{warehouse}}),
    list('coupon'),
    getSiteConfig(db),
  ]);
  const draft=layout?.draft?layoutSchema.parse(layout.draft):emptyLayout;
  const published=layout?.published?layoutSchema.parse(layout.published):null;
  return {
    facility:{
      key:facility.key,
      title:facility.title,
      tax:facility.tax!==undefined&&facility.tax!==null?Number(facility.tax):null,
      effectiveTax:resolveEffectiveGstPct(facility.tax,'warehouse',siteConfig),
      handling:facility.handling??0,
      inboundRate:facility.inboundRate??0,
      skuRate:facility.skuRate??0,
      depositPercent:facility.depositPercent!==undefined&&facility.depositPercent!==null?Number(facility.depositPercent):null,
      effectiveDepositPercent:resolveEffectiveDepositPercent(facility.depositPercent,siteConfig),
      minDays:facility.minDays??1,
      maxDays:facility.maxDays??365,
      addons:facility.addons??[],
    },
    globalTaxPct:siteConfig.tax.defaultWarehouseGstPct,
    globalDepositPercent:siteConfig.commerce.defaultDepositPercent,
    standardAddons:siteConfig.calculators.standardWarehouseAddons,
    draft,published,revision:layout?.revision??0,version:layout?.version??0,
    coupons:coupons.filter(row=>!row.archived&&(!row.applies||['all','booking'].includes(row.applies))).map(row=>({key:row.key,type:row.type,value:row.value,minimum:row.minimum??0,expires:row.expires,published:row.published})),
  };
}

export async function saveWarehousePricing(warehouse:string,actor:Actor,raw:unknown) {
  const input=z.object({
    facility:pricingWarehouseSchema,
    rules:z.object({
      seasonal:layoutSchema.shape.seasonal,
      peakPeriods:layoutSchema.shape.peakPeriods,
      zoneRules:layoutSchema.shape.zoneRules,
      typeRules:layoutSchema.shape.typeRules,
      sizePricing:layoutSchema.shape.sizePricing,
      categoryFees:layoutSchema.shape.categoryFees,
      weightFee:layoutSchema.shape.weightFee,
      discount:layoutSchema.shape.discount,
    }),
    publish:z.boolean().default(true),
  }).parse(raw);
  const saved=await transaction(async client=>{
    const before=await warehouseRecord(warehouse,client);
    const updatedFacility=await save(client,'warehouse',warehouse,{...before,...input.facility},before.ownerId);
    const current=await client.warehouseLayout.findUnique({where:{warehouse}});
    let revision=current?.revision??0,version=current?.version??0;
    const baseDesign=current?.draft?layoutSchema.parse(current.draft):emptyLayout;
    const nextDesign=layoutSchema.parse({...baseDesign,...input.rules});
    revision+=1;
    if(input.publish&&nextDesign.units.length>0) {
      version+=1;
      await client.warehouseLayout.upsert({where:{warehouse},create:{warehouse,draft:toJson(nextDesign),published:toJson(nextDesign),revision,version},update:{draft:toJson(nextDesign),published:toJson(nextDesign),revision,version}});
      await client.warehouseLayoutVersion.create({data:{warehouse,version,design:toJson(nextDesign),actorId:actor.id}});
    } else {
      await client.warehouseLayout.upsert({where:{warehouse},create:{warehouse,draft:toJson(nextDesign),revision},update:{draft:toJson(nextDesign),revision}});
    }
    await audit(client,actor,'update warehouse pricing rules',warehouse,{
      summary:`Pricing updated · GST ${input.facility.tax}%, Deposit ${input.facility.depositPercent}%, Handling ₹${input.facility.handling}`,
      before:{tax:before.tax,handling:before.handling,depositPercent:before.depositPercent,addons:before.addons},
      after:input.facility,rules:input.rules,published:input.publish&&nextDesign.units.length>0,
    });
    return {facility:updatedFacility,draft:nextDesign,revision,version};
  });
  revalidateStorefront('warehouse',warehouse);
  return saved;
}

export async function saveWarehouseUnitOverrides(warehouse:string,actor:Actor,raw:unknown) {
  const input=z.object({
    updates:z.array(unitOverrideSchema).min(1).max(100),
    publish:z.boolean().default(true),
  }).parse(raw);
  const saved=await transaction(async client=>{
    await warehouseRecord(warehouse,client);
    const current=await client.warehouseLayout.findUnique({where:{warehouse}});
    if(!current)throw new Problem('Warehouse layout not found.',404);
    const draft=layoutSchema.parse(current.draft);
    const map=new Map(input.updates.map(u=>[u.code,u]));
    const summaryParts:string[]=[];
    const changes:RecordData[]=[];
    let matched=0;
    const nextUnits=draft.units.map(unit=>{
      const patch=map.get(unit.code);
      if(!patch)return unit;
      matched+=1;
      const updated={
        ...unit,
        ...(patch.daily!==undefined?{daily:patch.daily}:{}),
        ...(patch.monthly!==undefined?{monthly:patch.monthly}:{}),
        ...(patch.capacity!==undefined?{capacity:patch.capacity}:{}),
        ...(patch.state!==undefined?{state:patch.state}:{}),
        ...(patch.tax!==undefined?{tax:patch.tax}:{}),
      };
      const unitDiffs:string[]=[];
      if(updated.daily!==unit.daily)unitDiffs.push(`Daily ₹${unit.daily??0} → ₹${updated.daily??0}`);
      if(updated.monthly!==unit.monthly)unitDiffs.push(`Monthly ₹${unit.monthly} → ₹${updated.monthly}`);
      if(updated.capacity!==unit.capacity)unitDiffs.push(`Cap ${unit.capacity} → ${updated.capacity}`);
      if(updated.state!==unit.state)unitDiffs.push(`State ${unit.state} → ${updated.state}`);
      if(updated.tax!==unit.tax)unitDiffs.push(`GST ${unit.tax??'default'} → ${updated.tax??'default'}`);
      if(unitDiffs.length){
        summaryParts.push(`${unit.code}: ${unitDiffs.join(', ')}`);
        changes.push({code:unit.code,before:{daily:unit.daily,monthly:unit.monthly,capacity:unit.capacity,state:unit.state,tax:unit.tax},after:{daily:updated.daily,monthly:updated.monthly,capacity:updated.capacity,state:updated.state,tax:updated.tax}});
      }
      return updated;
    });
    if(matched===0)throw new Problem('No matching storage units found.',404);
    const nextDraft=layoutSchema.parse({...draft,units:nextUnits});
    if(input.publish&&nextDraft.units.some(u=>u.state==='open'&&u.monthly===0&&(!u.daily||u.daily===0))){
      throw new Problem('Every open storage unit must have a daily or monthly rate.');
    }
    const revision=(current.revision??0)+1;
    let version=current.version??0;
    let nextPublished=current.published?layoutSchema.parse(current.published):null;
    if(input.publish){
      const basePub=nextPublished??nextDraft;
      const pubUnits=basePub.units.map(unit=>{
        const updated=nextDraft.units.find(u=>u.code===unit.code);
        return updated??unit;
      });
      nextPublished=layoutSchema.parse({...basePub,units:pubUnits});
      version+=1;
      await client.warehouseLayout.update({where:{warehouse},data:{draft:toJson(nextDraft),published:toJson(nextPublished),revision,version}});
      await client.warehouseLayoutVersion.create({data:{warehouse,version,design:toJson(nextPublished),actorId:actor.id}});
      for(const u of changes){
        const nextUnit=nextPublished.units.find(item=>item.code===u.code);
        if(nextUnit){
          await client.storagePosition.upsert({
            where:{warehouse_code:{warehouse,code:nextUnit.code}},
            create:{warehouse,code:nextUnit.code,details:toJson(nextUnit),published:true},
            update:{details:toJson(nextUnit),published:true},
          });
        }
      }
    } else {
      await client.warehouseLayout.update({where:{warehouse},data:{draft:toJson(nextDraft),revision}});
    }
    const summary=summaryParts.length?summaryParts.slice(0,3).join(' · ')+(summaryParts.length>3?` (+${summaryParts.length-3} more)`:''):`Updated ${matched} unit(s)`;
    await audit(client,actor,'update warehouse units',warehouse,{summary,changes,published:input.publish});
    return {revision,version,draft:nextDraft,published:nextPublished,summary};
  });
  revalidateStorefront('warehouse',warehouse);
  return saved;
}

export async function simulateWarehouseQuote(warehouse:string,raw:unknown) {
  const input=z.object({selection:selectionSchema,review:reviewSchema}).parse(raw);
  const {facility,design}=await adminDesign(warehouse,db);
  return priceSpaces(db,facility,design,input.selection,input.review);
}

export async function adminLiveHolds(warehouse:string) {
  await expireSpaceHolds(db);
  const now=new Date();
  const [holds,users]=await Promise.all([
    db.warehouseSpaceHold.findMany({where:{warehouse,state:{in:liveStates},expiresAt:{gt:now}},orderBy:{expiresAt:'asc'}}),
    db.user.findMany({select:{id:true,name:true,email:true}}),
  ]);
  const userMap=new Map(users.map(u=>[u.id,u]));
  return holds.map(h=>({
    ...presentHold(h),
    customerName:userMap.get(h.ownerId)?.name??'Customer',
    customerEmail:userMap.get(h.ownerId)?.email??'',
  }));
}
