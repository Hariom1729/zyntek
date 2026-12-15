import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {active,db,get,list,save,transaction,type RecordData,type Row,type Store} from '@backend/db/db';
import {signGatePass,type GatePassPayload} from './gate-pass';
import {notifyAsnLifecycle} from '@backend/ops/notifications';
import {
  DISPATCH_DESTINATIONS,
  DOCK_DOORS,
  DOCK_TIME_SLOTS,
  type AsnItem,
  type AsnRecord,
  type DispatchRecord,
  type DockAppointmentRecord,
  type GatePassClientData,
} from '@shared/logistics-shared';
import {indiaDate} from '@shared/space-shared';
import {getCmsModule} from '@backend/admin/cms-modules';
import {resolveDockMaxEndTime} from '@shared/cms-modules-shared';

const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
type Actor={id:string;email:string;name?:string;isStaff?:boolean};

function addMinutesToTime(hhmm:string,minutes:number):string {
  const [h,m]=hhmm.split(':').map(Number);
  const total=h*60+m+minutes;
  const eh=Math.floor(total/60),em=total%60;
  return String(eh).padStart(2,'0')+':'+String(em).padStart(2,'0');
}

const dockSlotInputSchema=z.object({
  dock:z.string().trim().min(1).max(40),
  date:z.iso.date(),
  startTime:z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes:z.union([z.literal(30),z.literal(60)]).default(60),
});

export const dockBookingSchema=dockSlotInputSchema.extend({
  warehouse:z.string().trim().min(1).max(80),
  direction:z.enum(['inbound','outbound']).default('inbound'),
  vehicleNumber:z.string().trim().min(2).max(40),
  driverName:z.string().trim().max(80).optional(),
  reference:z.string().trim().max(80).optional(),
  company:z.string().trim().min(1).max(120).optional(),
});

function buildGatePassClient(payload:GatePassPayload):GatePassClientData {
  return {...payload,token:signGatePass(payload)};
}

function presentDock(row:Row):DockAppointmentRecord {
  const gatePass:GatePassClientData=row.gatePass??buildGatePassClient({
    id:`GP-${row.key}`,
    type:'dock',
    ref:row.key,
    warehouse:row.warehouse,
    warehouseName:row.warehouseName??row.warehouse,
    holder:row.company||'Carrier',
    bays:[row.dock],
    dockWindow:`${row.date} · ${row.startTime}–${row.endTime} IST`,
    vehicle:row.vehicleNumber,
    validFrom:row.date,
    validUntil:row.date,
  });
  return {
    key:row.key,
    warehouse:row.warehouse,
    warehouseName:row.warehouseName??row.warehouse,
    dock:row.dock,
    date:row.date,
    startTime:row.startTime,
    endTime:row.endTime,
    durationMinutes:Number(row.durationMinutes??60),
    direction:row.direction==='outbound'?'outbound':'inbound',
    vehicleNumber:row.vehicleNumber,
    driverName:row.driverName,
    reference:row.reference,
    company:row.company,
    ownerId:row.ownerId??undefined,
    status:row.status,
    checkedInAt:row.checkedInAt,
    checkedOutAt:row.checkedOutAt,
    gatePass,
  };
}

export async function listDockAppointments(options:{warehouse?:string;date?:string;ownerId?:string}={},client:Store=db):Promise<DockAppointmentRecord[]> {
  const rows=await list('dock_appointment',client);
  return rows
    .filter(r=>(!options.warehouse||r.warehouse===options.warehouse)&&(!options.date||r.date===options.date)&&(!options.ownerId||r.ownerId===options.ownerId))
    .map(presentDock)
    .sort((a,b)=>(a.date+' '+a.startTime).localeCompare(b.date+' '+b.startTime));
}

export async function bookDockAppointment(actor:Actor,raw:unknown,txClient?:Store):Promise<DockAppointmentRecord> {
  const input=dockBookingSchema.parse(raw);
  const run=async(client:Store)=>{
    const [warehouse,dockDefaults]=await Promise.all([
      get('warehouse',input.warehouse,client),
      getCmsModule('dock_defaults',client),
    ]);
    if(!warehouse||!active(warehouse))throw new Problem('Warehouse not found.',404);
    const allowedSlots=dockDefaults.timeSlots.length?dockDefaults.timeSlots:[...DOCK_TIME_SLOTS];
    if(!allowedSlots.includes(input.startTime)){
      const firstSlot=allowedSlots[0]??'08:00';
      const lastSlot=allowedSlots[allowedSlots.length-1]??'19:30';
      throw new Problem(`Choose a loading dock time slot between ${firstSlot} and ${lastSlot} IST.`);
    }
    const endTime=addMinutesToTime(input.startTime,input.durationMinutes);
    const maxEndTime=resolveDockMaxEndTime(allowedSlots,dockDefaults.slotDurationMinutes);
    if(endTime>maxEndTime){
      throw new Problem(`Dock appointments must end by ${maxEndTime} IST.`);
    }
    const allowedDocks:string[]=Array.isArray(warehouse.docks)&&warehouse.docks.length
      ?warehouse.docks
      :(dockDefaults.doors.length?dockDefaults.doors:[...DOCK_DOORS]);
    if(!allowedDocks.includes(input.dock))throw new Problem(`Invalid dock door. Choose from: ${allowedDocks.join(', ')}.`);
    const existing=await list('dock_appointment',client);
    const conflict=existing.find(row=>
      row.warehouse===input.warehouse&&
      row.date===input.date&&
      row.dock===input.dock&&
      !['CANCELLED','CHECKED_OUT'].includes(String(row.status))&&
      row.startTime<endTime&&
      row.endTime>input.startTime
    );
    if(conflict){
      throw new Problem(`${input.dock} is already reserved from ${conflict.startTime} to ${conflict.endTime} on ${input.date}.`,409);
    }
    const key=ref('DK');
    const company=input.company||actor.name||actor.email;
    const dockWindow=`${input.date} · ${input.startTime}–${endTime} IST`;
    const gatePass=buildGatePassClient({
      id:`GP-${key}`,
      type:'dock',
      ref:key,
      warehouse:input.warehouse,
      warehouseName:warehouse.title??input.warehouse,
      holder:company,
      bays:[input.dock],
      dockWindow,
      vehicle:input.vehicleNumber.toUpperCase(),
      validFrom:input.date,
      validUntil:input.date,
    });
    const record=await save(client,'dock_appointment',key,{
      warehouse:input.warehouse,
      warehouseName:warehouse.title??input.warehouse,
      dock:input.dock,
      date:input.date,
      startTime:input.startTime,
      endTime,
      durationMinutes:input.durationMinutes,
      direction:input.direction,
      vehicleNumber:input.vehicleNumber.toUpperCase(),
      driverName:input.driverName,
      reference:input.reference,
      company,
      status:'SCHEDULED',
      gatePass,
      gatePassToken:gatePass.token,
      createdAt:new Date().toISOString(),
    },actor.id);
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:'book dock appointment',
      target:'dock_appointment',
      reference:input.warehouse,
      dockKey:key,
      dock:input.dock,
      dockWindow,
    },actor.id);
    return presentDock(record);
  };
  return txClient?run(txClient):transaction(run);
}

export async function updateDockAppointmentStatus(actor:Actor,warehouse:string,key:string,raw:unknown) {
  const input=z.object({
    status:z.enum(['CHECKED_IN','CHECKED_OUT','CANCELLED']),
    note:z.string().trim().max(400).optional(),
  }).parse(raw);
  return transaction(async client=>{
    const existing=await get('dock_appointment',key,client);
    if(!existing||existing.warehouse!==warehouse)throw new Problem('Dock appointment not found.',404);
    if(!actor.isStaff&&existing.ownerId!==actor.id)throw new Problem('Not authorized for this dock appointment.',403);
    if(!actor.isStaff&&input.status!=='CANCELLED')throw new Problem('Only warehouse staff can check trucks in or out.',403);
    const now=new Date().toISOString();
    const updated=await save(client,'dock_appointment',key,{
      ...existing,
      status:input.status,
      ...(input.status==='CHECKED_IN'?{checkedInAt:now}:{}),
      ...(input.status==='CHECKED_OUT'?{checkedOutAt:now}:{}),
      ...(input.note?{note:input.note}:{}),
    },existing.ownerId);
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:'dock status '+input.status.toLowerCase(),
      target:'dock_appointment',
      reference:warehouse,
      dockKey:key,
    },actor.id);
    return presentDock(updated);
  });
}

const asnItemInputSchema=z.object({
  sku:z.string().trim().min(1).max(60),
  title:z.string().trim().min(1).max(160),
  expectedQty:z.number().int().positive().max(1_000_000),
  cartons:z.number().int().positive().max(100_000).default(1),
  position:z.string().trim().max(60).optional(),
  batchCode:z.string().trim().max(80).optional(),
  expiryDate:z.string().trim().max(20).optional(),
});

export const createAsnSchema=z.object({
  warehouse:z.string().trim().min(1).max(80),
  bookingKey:z.string().trim().min(1).max(80),
  cartonCount:z.number().int().positive().max(100_000),
  vehicleNumber:z.string().trim().max(40).optional(),
  awbNumber:z.string().trim().max(80).optional(),
  expectedArrival:z.iso.date(),
  note:z.string().trim().max(600).optional(),
  items:z.array(asnItemInputSchema).min(1).max(50),
  dockSlot:dockSlotInputSchema.optional(),
});

function presentAsn(row:Row):AsnRecord {
  const gatePass:GatePassClientData=row.gatePass??buildGatePassClient({
    id:`GP-${row.key}`,
    type:'asn',
    ref:row.key,
    warehouse:row.warehouse,
    warehouseName:row.warehouseName??row.warehouse,
    holder:row.company||'Seller',
    bays:Array.isArray(row.bays)?row.bays:[],
    dockWindow:row.dockWindow,
    vehicle:row.vehicleNumber||row.awbNumber,
    validFrom:row.expectedArrival||indiaDate(),
    validUntil:row.expectedArrival||indiaDate(),
  });
  return {
    key:row.key,
    warehouse:row.warehouse,
    warehouseName:row.warehouseName??row.warehouse,
    bookingKey:row.bookingKey,
    ownerId:row.ownerId??'',
    company:row.company,
    status:row.status,
    cartonCount:Number(row.cartonCount??0),
    vehicleNumber:row.vehicleNumber,
    awbNumber:row.awbNumber,
    expectedArrival:row.expectedArrival,
    dockKey:row.dockKey,
    dockWindow:row.dockWindow,
    bays:Array.isArray(row.bays)?row.bays:[],
    items:Array.isArray(row.items)?row.items:[],
    gatePass,
    receivedAt:row.receivedAt,
    receivedBy:row.receivedBy,
    note:row.note,
    createdAt:row.createdAt,
  };
}

export async function listAsns(options:{warehouse?:string;ownerId?:string}={},client:Store=db):Promise<AsnRecord[]> {
  const rows=await list('asn',client);
  return rows
    .filter(r=>(!options.warehouse||r.warehouse===options.warehouse)&&(!options.ownerId||r.ownerId===options.ownerId))
    .map(presentAsn)
    .sort((a,b)=>String(b.createdAt??'').localeCompare(String(a.createdAt??'')));
}

export async function createAsn(actor:Actor,raw:unknown):Promise<AsnRecord> {
  const input=createAsnSchema.parse(raw);
  const outcome=await transaction(async client=>{
    const [warehouse,booking]=await Promise.all([
      get('warehouse',input.warehouse,client),
      get('booking',input.bookingKey,client),
    ]);
    if(!warehouse||!active(warehouse))throw new Problem('Warehouse not found.',404);
    if(!booking||booking.facility!==input.warehouse)throw new Problem('Referenced booking not found for this warehouse.',404);
    if(!actor.isStaff&&booking.ownerId!==actor.id)throw new Problem('This booking belongs to another seller account.',403);
    if(!['confirmed','rescheduled','active'].includes(String(booking.status))){
      throw new Problem('An active confirmed booking is required to schedule an inbound ASN.',409);
    }
    const key=ref('ASN');
    const bookingBays:string[]=Array.isArray(booking.positionCodes)&&booking.positionCodes.length?booking.positionCodes:['GENERAL'];
    const items:AsnItem[]=input.items.map(it=>({
      ...it,
      position:it.position&&bookingBays.includes(it.position)?it.position:bookingBays[0],
    }));
    const bays=[...new Set(items.map(i=>i.position))];

    let dockKey:string|undefined;
    let dockWindow:string|undefined;
    if(input.dockSlot){
      const dock=await bookDockAppointment(actor,{
        ...input.dockSlot,
        warehouse:input.warehouse,
        direction:'inbound',
        vehicleNumber:input.vehicleNumber||input.awbNumber||'TBD',
        reference:key,
        company:booking.company||actor.name||actor.email,
      },client);
      dockKey=dock.key;
      dockWindow=`${dock.dock} · ${dock.date} ${dock.startTime}–${dock.endTime} IST`;
    }

    const company=booking.company||actor.name||actor.email;
    const gatePass=buildGatePassClient({
      id:`GP-${key}`,
      type:'asn',
      ref:key,
      warehouse:input.warehouse,
      warehouseName:warehouse.title??input.warehouse,
      holder:company,
      bays,
      dockWindow,
      vehicle:input.vehicleNumber||input.awbNumber,
      validFrom:input.expectedArrival,
      validUntil:input.expectedArrival,
    });

    const ownerId=booking.ownerId||actor.id;
    const saved=await save(client,'asn',key,{
      warehouse:input.warehouse,
      warehouseName:warehouse.title??input.warehouse,
      bookingKey:booking.key,
      company,
      ownerEmail:actor.email,
      status:'SCHEDULED',
      cartonCount:input.cartonCount,
      vehicleNumber:input.vehicleNumber,
      awbNumber:input.awbNumber,
      expectedArrival:input.expectedArrival,
      dockKey,
      dockWindow,
      bays,
      items,
      note:input.note,
      gatePass,
      gatePassToken:gatePass.token,
      createdAt:new Date().toISOString(),
    },ownerId);

    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:'create inbound asn',
      target:'asn',
      reference:input.warehouse,
      asnKey:key,
      bookingKey:booking.key,
      cartonCount:input.cartonCount,
    },actor.id);

    return {presented:presentAsn(saved),ownerId,ownerEmail:actor.email,warehouseName:String(warehouse.title??input.warehouse),skuCount:items.length};
  });
  void notifyAsnLifecycle({
    asnKey:outcome.presented.key,
    bookingKey:outcome.presented.bookingKey,
    warehouseName:outcome.warehouseName,
    ownerId:outcome.ownerId,
    ownerEmail:outcome.ownerEmail,
    status:'SCHEDULED',
    cartonCount:outcome.presented.cartonCount,
    skuCount:outcome.skuCount,
    note:outcome.presented.note,
  });
  return outcome.presented;
}

export const receiveAsnSchema=z.object({
  status:z.enum(['IN_TRANSIT','AT_DOCK','RECEIVED','DISCREPANCY']),
  verifiedCartons:z.number().int().min(0).max(100_000).optional(),
  note:z.string().trim().max(600).optional(),
  verifiedItems:z.array(z.object({
    sku:z.string().trim().min(1).max(60),
    receivedQty:z.number().int().min(0).max(1_000_000),
    position:z.string().trim().max(60).optional(),
    batchCode:z.string().trim().max(80).optional(),
    expiryDate:z.string().trim().max(20).optional(),
  })).optional(),
});

export async function receiveOrUpdateAsn(actor:Actor,warehouse:string,key:string,raw:unknown):Promise<AsnRecord> {
  const input=receiveAsnSchema.parse(raw);
  const outcome=await transaction(async client=>{
    const asn=await get('asn',key,client);
    if(!asn||asn.warehouse!==warehouse)throw new Problem('Inbound ASN not found.',404);
    if(asn.status==='RECEIVED'){
      throw new Problem('This ASN has already been received into bay stock.',409);
    }

    const now=new Date().toISOString();
    let nextItems:AsnItem[]=Array.isArray(asn.items)?asn.items:[];
    if(input.status==='RECEIVED'){
      const overrideMap=new Map((input.verifiedItems??[]).map(v=>[v.sku,v]));
      nextItems=nextItems.map(item=>{
        const ov=overrideMap.get(item.sku);
        const qty=ov?ov.receivedQty:item.expectedQty;
        return {
          ...item,
          receivedQty:qty,
          position:ov?.position||item.position||'GENERAL',
          batchCode:ov?.batchCode??item.batchCode,
          expiryDate:ov?.expiryDate??item.expiryDate,
        };
      });

      for(const item of nextItems){
        if((item.receivedQty??0)<=0)continue;
        await client.warehouseInventory.upsert({
          where:{
            bookingKey_position_sku:{
              bookingKey:asn.bookingKey,
              position:item.position,
              sku:item.sku,
            },
          },
          create:{
            warehouse,
            bookingKey:asn.bookingKey,
            position:item.position,
            ownerId:asn.ownerId??'',
            sku:item.sku,
            title:item.title,
            received:item.receivedQty??0,
            batchCode:item.batchCode??null,
            expiryDate:item.expiryDate??null,
          },
          update:{
            received:{increment:item.receivedQty??0},
            ...(item.batchCode?{batchCode:item.batchCode}:{}),
            ...(item.expiryDate?{expiryDate:item.expiryDate}:{}),
          },
        });
        await save(client,'stock_ledger',ref('SL'),{
          warehouse,
          bookingKey:asn.bookingKey,
          position:item.position,
          sku:item.sku,
          direction:'inbound',
          source:'asn',
          reference:key,
          quantity:item.receivedQty??0,
          occurredAt:now,
        },asn.ownerId);
      }

      const booking=await get('booking',asn.bookingKey,client);
      if(booking){
        const totalReceived=nextItems.reduce((sum,it)=>sum+(it.receivedQty??0),0);
        await save(client,'booking',booking.key,{
          ...booking,
          received:(booking.received??0)+totalReceived,
          balance:(booking.balance??0)+totalReceived,
        },booking.ownerId);
      }
    }

    const updated=await save(client,'asn',key,{
      ...asn,
      status:input.status,
      items:nextItems,
      ...(input.verifiedCartons!==undefined?{cartonCount:input.verifiedCartons}:{}),
      ...(input.note?{note:input.note}:{}),
      ...(input.status==='RECEIVED'?{receivedAt:now,receivedBy:actor.email}:{}),
    },asn.ownerId);

    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:'asn status '+input.status.toLowerCase(),
      target:'asn',
      reference:warehouse,
      asnKey:key,
      bookingKey:asn.bookingKey,
    },actor.id);

    return {
      presented:presentAsn(updated),
      ownerId:asn.ownerId,
      ownerEmail:asn.ownerEmail,
      warehouseName:String(asn.warehouseName??warehouse),
      skuCount:nextItems.length,
    };
  });
  if(input.status==='RECEIVED'||input.status==='DISCREPANCY') {
    void notifyAsnLifecycle({
      asnKey:outcome.presented.key,
      bookingKey:outcome.presented.bookingKey,
      warehouseName:outcome.warehouseName,
      ownerId:outcome.ownerId,
      ownerEmail:outcome.ownerEmail,
      status:input.status,
      cartonCount:outcome.presented.cartonCount,
      skuCount:outcome.skuCount,
      note:input.note??outcome.presented.note,
    });
  }
  return outcome.presented;
}

export const createDispatchSchema=z.object({
  warehouse:z.string().trim().min(1).max(80),
  bookingKey:z.string().trim().min(1).max(80),
  destinationType:z.enum(DISPATCH_DESTINATIONS),
  courier:z.string().trim().min(1).max(80),
  destinationAddress:z.string().trim().max(260).optional(),
  vehicleNumber:z.string().trim().max(40).optional(),
  items:z.array(z.object({
    sku:z.string().trim().min(1).max(60),
    position:z.string().trim().min(1).max(60),
    quantity:z.number().int().positive().max(1_000_000),
  })).min(1).max(40),
  dockSlot:dockSlotInputSchema.optional(),
});

function presentDispatch(row:Row):DispatchRecord {
  const gatePass:GatePassClientData=row.gatePass??buildGatePassClient({
    id:`GP-${row.key}`,
    type:'dock',
    ref:row.dockKey||row.key,
    warehouse:row.warehouse,
    warehouseName:row.warehouseName??row.warehouse,
    holder:row.company||'Seller',
    bays:Array.isArray(row.items)?[...new Set(row.items.map((i:RecordData)=>String(i.position)))]:[],
    dockWindow:row.dockWindow,
    validFrom:indiaDate(),
    validUntil:indiaDate(),
  });
  return {
    key:row.key,
    warehouse:row.warehouse,
    warehouseName:row.warehouseName??row.warehouse,
    bookingKey:row.bookingKey,
    ownerId:row.ownerId??'',
    company:row.company,
    destinationType:row.destinationType,
    courier:row.courier,
    destinationAddress:row.destinationAddress,
    status:row.status,
    dockKey:row.dockKey,
    dockWindow:row.dockWindow,
    items:Array.isArray(row.items)?row.items:[],
    gatePass,
    createdAt:row.createdAt,
  };
}

export async function listDispatchRequests(options:{warehouse?:string;ownerId?:string}={},client:Store=db):Promise<DispatchRecord[]> {
  const rows=await list('dispatch_request',client);
  return rows
    .filter(r=>(!options.warehouse||r.warehouse===options.warehouse)&&(!options.ownerId||r.ownerId===options.ownerId))
    .map(presentDispatch)
    .sort((a,b)=>String(b.createdAt??'').localeCompare(String(a.createdAt??'')));
}

export async function createDispatchRequest(actor:Actor,raw:unknown):Promise<DispatchRecord> {
  const input=createDispatchSchema.parse(raw);
  return transaction(async client=>{
    const [warehouse,booking,invRows]=await Promise.all([
      get('warehouse',input.warehouse,client),
      get('booking',input.bookingKey,client),
      client.warehouseInventory.findMany({where:{warehouse:input.warehouse,bookingKey:input.bookingKey}}),
    ]);
    if(!warehouse||!active(warehouse))throw new Problem('Warehouse not found.',404);
    if(!booking||booking.facility!==input.warehouse)throw new Problem('Booking not found.',404);
    if(!actor.isStaff&&booking.ownerId!==actor.id)throw new Problem('Not authorized for this booking.',403);

    const resolvedItems:Array<{sku:string;title:string;position:string;quantity:number}>=[];
    for(const item of input.items){
      const match=invRows.find(r=>r.position===item.position&&r.sku===item.sku);
      if(!match)throw new Problem(`SKU ${item.sku} was not found in bay ${item.position}.`,404);
      const avail=match.received+match.returned-match.dispatched-match.damaged;
      if(avail<item.quantity)throw new Problem(`Insufficient available stock for ${item.sku} (${avail} left).`,409);
      resolvedItems.push({sku:item.sku,title:match.title,position:item.position,quantity:item.quantity});
    }

    const key=ref('DSP');
    let dockKey:string|undefined;
    let dockWindow:string|undefined;
    if(input.dockSlot){
      const dock=await bookDockAppointment(actor,{
        ...input.dockSlot,
        warehouse:input.warehouse,
        direction:'outbound',
        vehicleNumber:input.vehicleNumber||input.courier,
        reference:key,
        company:booking.company||actor.name||actor.email,
      },client);
      dockKey=dock.key;
      dockWindow=`${dock.dock} · ${dock.date} ${dock.startTime}–${dock.endTime} IST`;
    }

    const saved=await save(client,'dispatch_request',key,{
      warehouse:input.warehouse,
      warehouseName:warehouse.title??input.warehouse,
      bookingKey:booking.key,
      company:booking.company||actor.name||actor.email,
      destinationType:input.destinationType,
      courier:input.courier,
      destinationAddress:input.destinationAddress,
      status:'REQUESTED',
      dockKey,
      dockWindow,
      items:resolvedItems,
      createdAt:new Date().toISOString(),
    },booking.ownerId||actor.id);

    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:'request outbound dispatch',
      target:'dispatch_request',
      reference:input.warehouse,
      dispatchKey:key,
      destinationType:input.destinationType,
      courier:input.courier,
    },actor.id);

    return presentDispatch(saved);
  });
}
