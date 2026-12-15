import {randomUUID} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {getFacilityRatePolicy} from './billing-engine';
import {db,get,list,save,transaction,type Row,type Store} from '@backend/db/db';
import {bookDockAppointment} from '@backend/warehouse/logistics';
import {dispatchWorkspaceNotification} from '@backend/ops/notifications';
import {asDate,daysBetween,indiaDate} from '@shared/space-shared';
import {emitWorkspaceWebhookEvent} from '@backend/ops/webhooks';
import {bookingBelongsToWorkspace,requireStaffFacilityAccess} from '@backend/auth/workspace-auth';

const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();

async function resolveBookingStorageRatePaise(booking:Row,facility:Row,client:Store):Promise<number> {
  const accepted=booking.acceptedBillingPolicy as {palletDayRatePaise?:number}|undefined;
  if(typeof accepted?.palletDayRatePaise==='number'&&accepted.palletDayRatePaise>=0) {
    return accepted.palletDayRatePaise;
  }
  const policy=await getFacilityRatePolicy(String(booking.facility),client);
  if(policy.palletDayRatePaise>0)return policy.palletDayRatePaise;
  if(booking.days>0&&booking.baseAmount>0) {
    const qty=Math.max(1,Array.isArray(booking.positionCodes)?booking.positionCodes.length:Number(booking.quantity??1));
    return Math.round(Number(booking.baseAmount)/(Number(booking.days)*qty));
  }
  const firstUnit=(facility.units as Row[]|undefined)?.[0];
  return Math.round(Number(firstUnit?.rate??0)*100);
}

export async function previewBookingExtension(
  workspaceId:string,
  bookingKey:string,
  newEnd:string,
  fallbackOwnerId?:string,
) {
  z.iso.date().parse(newEnd);
  const booking=await get('booking',bookingKey);
  if(!bookingBelongsToWorkspace(booking,workspaceId,fallbackOwnerId)) {
    throw new Problem('Booking not found in active workspace.',404);
  }
  if(!['confirmed','active','rescheduled'].includes(String(booking!.status))) {
    throw new Problem('Only confirmed or active bookings can be extended.',409);
  }
  const currentEnd=String(booking!.end);
  if(newEnd<=currentEnd)throw new Problem(`Choose an end date after ${currentEnd}.`,400);

  const facility=await get('warehouse',String(booking!.facility));
  if(!facility)throw new Problem('Warehouse facility not found.',404);
  const totalDays=daysBetween(String(booking!.start),newEnd);
  if(totalDays>(facility.maxDays??366)) {
    throw new Problem(`Extension exceeds the warehouse maximum stay of ${facility.maxDays??366} days.`,409);
  }
  if(Array.isArray(facility.blockedDates)&&facility.blockedDates.some((d:string)=>d>=currentEnd&&d<newEnd)) {
    throw new Problem('The warehouse has closed blackout dates in the requested extension window.',409);
  }

  const codes:string[]=Array.isArray(booking!.positionCodes)?booking!.positionCodes.map(String):[];
  if(codes.length) {
    const conflicts=await db.storageAllocation.findMany({
      where:{
        warehouse:String(booking!.facility),
        position:{in:codes},
        start:{lt:asDate(newEnd)},
        end:{gt:asDate(currentEnd)},
        NOT:{bookingKey},
      },
      select:{position:true,kind:true,start:true,end:true},
    });
    if(conflicts.length) {
      const conflictCodes=[...new Set(conflicts.map(c=>c.position))].join(', ');
      throw new Problem(`Positions ${conflictCodes} are no longer available for the requested extension dates.`,409);
    }
  }

  const addedDays=daysBetween(currentEnd,newEnd);
  const unitRatePaise=await resolveBookingStorageRatePaise(booking!,facility,db);
  const unitCount=codes.length||Number(booking!.quantity??1);
  const additionalSubtotalPaise=addedDays*unitCount*unitRatePaise;
  const taxRate=Number(facility.tax??0);
  const additionalTaxPaise=Math.round((additionalSubtotalPaise*taxRate)/100);
  const additionalTotalPaise=additionalSubtotalPaise+additionalTaxPaise;

  return {
    bookingKey,
    facility:String(booking!.facility),
    facilityName:String(booking!.facilityName??booking!.facility),
    currentEnd,
    newEnd,
    addedDays,
    positions:codes,
    unitRatePaise,
    additionalSubtotalPaise,
    additionalTaxPaise,
    additionalTotalPaise,
    available:true,
  };
}

/**
 * Atomically extends a booking inside a serialized DB transaction locking `StoragePosition` rows `FOR UPDATE`
 * and enforcing the PostgreSQL date-range exclusion constraint so concurrent requests for final capacity never double-book.
 */
export async function commitBookingExtension(
  actor:{id:string;email:string},
  workspaceId:string,
  bookingKey:string,
  raw:unknown,
) {
  const input=z.object({newEnd:z.iso.date()}).parse(raw);

  return transaction(async client=>{
    const booking=await get('booking',bookingKey,client);
    if(!bookingBelongsToWorkspace(booking,workspaceId,actor.id)) {
      throw new Problem('Booking not found in active workspace.',404);
    }
    if(!['confirmed','active','rescheduled'].includes(String(booking!.status))) {
      throw new Problem('Only confirmed or active bookings can be extended.',409);
    }
    const currentEnd=String(booking!.end);
    if(input.newEnd<=currentEnd)throw new Problem(`Choose an end date after ${currentEnd}.`,400);

    const facility=await get('warehouse',String(booking!.facility),client);
    if(!facility)throw new Problem('Warehouse facility not found.',404);
    const totalDays=daysBetween(String(booking!.start),input.newEnd);
    if(totalDays>(facility.maxDays??366)) {
      throw new Problem(`Extension exceeds the warehouse maximum stay of ${facility.maxDays??366} days.`,409);
    }
    if(Array.isArray(facility.blockedDates)&&facility.blockedDates.some((d:string)=>d>=currentEnd&&d<input.newEnd)) {
      throw new Problem('The warehouse has closed blackout dates in the requested extension window.',409);
    }

    const warehouse=String(booking!.facility);
    const codes:string[]=Array.isArray(booking!.positionCodes)?booking!.positionCodes.map(String):[];
    if(codes.length) {
      // Lock StoragePosition rows FOR UPDATE so concurrent transactions queue and re-read accurate availability.
      const locked=await client.$queryRaw<{code:string}[]>`
        SELECT "code" FROM "StoragePosition"
        WHERE "warehouse" = ${warehouse} AND "code" IN (${Prisma.join(codes)})
        ORDER BY "code" FOR UPDATE
      `;
      if(locked.length!==codes.length)throw new Problem('One or more positions no longer exist.',409);

      const conflicts=await client.storageAllocation.findMany({
        where:{
          warehouse,
          position:{in:codes},
          start:{lt:asDate(input.newEnd)},
          end:{gt:asDate(currentEnd)},
          NOT:{bookingKey},
        },
        select:{position:true},
      });
      if(conflicts.length) {
        throw new Problem(
          `Extension declined: position ${conflicts.map(c=>c.position).join(', ')} is no longer available for ${currentEnd} to ${input.newEnd}.`,
          409,
        );
      }

      try {
        const updatedAllocs=await client.storageAllocation.updateMany({
          where:{warehouse,bookingKey,kind:'booking'},
          data:{end:asDate(input.newEnd)},
        });
        if(updatedAllocs.count===0) {
          await client.storageAllocation.createMany({
            data:codes.map(position=>({
              warehouse,
              position,
              start:asDate(String(booking!.start)),
              end:asDate(input.newEnd),
              kind:'booking',
              bookingKey,
              ownerId:booking!.ownerId?String(booking!.ownerId):actor.id,
              workspaceId,
            })),
          });
        }
      } catch(err:unknown) {
        const msg=err instanceof Error?err.message:'';
        if(/23P01|StorageAllocation_warehouse_position_daterange_excl|exclusion/i.test(msg)) {
          throw new Problem(`Extension declined: capacity was claimed for ${currentEnd} to ${input.newEnd}.`,409);
        }
        throw err;
      }
    }

    const addedDays=daysBetween(currentEnd,input.newEnd);
    const unitRatePaise=await resolveBookingStorageRatePaise(booking!,facility,client);
    const unitCount=codes.length||Number(booking!.quantity??1);
    const additionalSubtotalPaise=addedDays*unitCount*unitRatePaise;
    const taxRate=Number(facility.tax??0);
    const additionalTaxPaise=Math.round((additionalSubtotalPaise*taxRate)/100);
    const additionalTotalPaise=additionalSubtotalPaise+additionalTaxPaise;

    const updatedBooking=await save(client,'booking',bookingKey,{
      ...booking,
      workspaceId,
      end:input.newEnd,
      days:totalDays,
      total:Number(booking!.total??0)+additionalTotalPaise,
      history:[
        ...(booking!.history??[]),
        {
          type:'Booking extended',
          at:new Date().toISOString(),
          note:`Extended ${currentEnd} → ${input.newEnd} (+${addedDays}d, +₹${(additionalTotalPaise/100).toFixed(2)}) by ${actor.email}`,
        },
      ],
    },booking!.ownerId??actor.id);

    if(additionalTotalPaise>0) {
      const monthStart=new Date(Date.UTC(Number(currentEnd.slice(0,4)),Number(currentEnd.slice(5,7))-1,1));
      const monthEnd=new Date(Date.UTC(Number(currentEnd.slice(0,4)),Number(currentEnd.slice(5,7)),0));
      await client.usageEvent.upsert({
        where:{sourceEventKey:`ext:${bookingKey}:${input.newEnd}`},
        create:{
          workspaceId,
          warehouse,
          bookingKey,
          sourceEventKey:`ext:${bookingKey}:${input.newEnd}`,
          metric:'EXTENSION_PALLET_DAYS',
          quantity:addedDays*unitCount,
          unit:`pallet-day (${unitCount} × ${addedDays}d)`,
          unitRatePaise,
          amountPaise:additionalTotalPaise,
          billingBasis:'RESERVED',
          serviceDate:asDate(currentEnd),
          periodStart:monthStart,
          periodEnd:monthEnd,
          description:`Self-service extension ${bookingKey} (${currentEnd} → ${input.newEnd})`,
        },
        update:{},
      });
    }

    await client.bookingQrRef.updateMany({where:{bookingKey},data:{workspaceId}});
    await client.opsTask.updateMany({
      where:{dedupeKey:`expiring:${bookingKey}`,status:{not:'RESOLVED'}},
      data:{status:'RESOLVED',resolvedAt:new Date(),resolutionNote:`Extended until ${input.newEnd}`},
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'extend booking',target:'booking',
      reference:bookingKey,fromEnd:currentEnd,toEnd:input.newEnd,additionalTotalPaise,
    },actor.id);

    return {booking:updatedBooking,addedDays,additionalTotalPaise};
  });
}

export async function rescheduleBookingDropoff(
  actor:{id:string;email:string},
  workspaceId:string,
  bookingKey:string,
  raw:unknown,
) {
  const input=z.object({slotKey:z.string().trim().min(1).max(80)}).parse(raw);
  return transaction(async client=>{
    const booking=await get('booking',bookingKey,client);
    if(!bookingBelongsToWorkspace(booking,workspaceId,actor.id))throw new Problem('Booking not found.',404);
    if((booking!.received??0)>0)throw new Problem('Cannot reschedule inbound drop-off after goods have been received.',409);
    const slot=await get('slot',input.slotKey,client);
    if(!slot||slot.facility!==booking!.facility)throw new Problem('Receiving slot not found for this warehouse.',404);

    const updated=await save(client,'booking',bookingKey,{
      ...booking,
      slot:slot.key,
      appointmentDate:slot.date,
      time:slot.time,
      status:'rescheduled',
      history:[
        ...(booking!.history??[]),
        {type:'Drop-off rescheduled',at:new Date().toISOString(),note:`${slot.date} ${slot.time} IST by ${actor.email}`},
      ],
    },booking!.ownerId??actor.id);
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'reschedule dropoff',target:'booking',
      reference:bookingKey,slotKey:slot.key,
    },actor.id);
    return updated;
  });
}

const pickupItemSchema=z.object({
  sku:z.string().trim().min(1).max(60),
  position:z.string().trim().min(1).max(60),
  quantity:z.number().int().positive().max(1_000_000),
  title:z.string().trim().max(160).optional(),
});

export async function createPickupRequest(
  actor:{id:string;email:string},
  workspaceId:string,
  raw:unknown,
) {
  const input=z.object({
    bookingKey:z.string().trim().min(1).max(80),
    slotDate:z.iso.date(),
    slotTime:z.string().regex(/^\d{2}:\d{2}$/),
    dock:z.string().trim().max(40).optional(),
    vehicleNumber:z.string().trim().max(40).optional(),
    note:z.string().trim().max(500).optional(),
    items:z.array(pickupItemSchema).min(1).max(50),
  }).parse(raw);

  const pickup=await transaction(async client=>{
    const booking=await get('booking',input.bookingKey,client);
    if(!bookingBelongsToWorkspace(booking,workspaceId,actor.id)) {
      throw new Problem('Booking not found in active workspace.',404);
    }

    // Verify onsite inventory availability without mutating stock yet!
    const invRows=await client.warehouseInventory.findMany({where:{bookingKey:input.bookingKey}});
    const scheduledPickups=await client.pickupRequest.findMany({
      where:{bookingKey:input.bookingKey,status:'SCHEDULED'},
    });
    const pendingQtyByKey=new Map<string,number>();
    for(const sp of scheduledPickups) {
      for(const it of (Array.isArray(sp.items)?sp.items:[]) as {sku:string;position:string;quantity:number}[]) {
        const k=`${it.position}::${it.sku}`;
        pendingQtyByKey.set(k,(pendingQtyByKey.get(k)??0)+Number(it.quantity??0));
      }
    }

    const enrichedItems=[];
    for(const reqItem of input.items) {
      const inv=invRows.find(r=>r.position===reqItem.position&&r.sku===reqItem.sku);
      if(!inv)throw new Problem(`SKU ${reqItem.sku} at ${reqItem.position} not found in storage for booking ${input.bookingKey}.`,404);
      const onsite=Math.max(0,inv.received+inv.returned-inv.dispatched-inv.damaged);
      const reservedPending=pendingQtyByKey.get(`${reqItem.position}::${reqItem.sku}`)??0;
      if(reqItem.quantity>onsite-reservedPending) {
        throw new Problem(`Only ${Math.max(0,onsite-reservedPending)} units of ${reqItem.sku} are available for pickup.`,409);
      }
      enrichedItems.push({...reqItem,title:reqItem.title||inv.title});
    }

    let dockKey:string|null=null;
    if(input.dock) {
      const dock=await bookDockAppointment(actor,{
        warehouse:String(booking!.facility),
        dock:input.dock,
        date:input.slotDate,
        startTime:input.slotTime,
        durationMinutes:60,
        direction:'outbound',
        vehicleNumber:input.vehicleNumber||'PICKUP-TBD',
        reference:input.bookingKey,
        company:String(booking!.company||actor.email),
      },client);
      dockKey=dock.key;
    }

    const reference=ref('PK');
    const created=await client.pickupRequest.create({
      data:{
        reference,
        workspaceId,
        bookingKey:input.bookingKey,
        warehouse:String(booking!.facility),
        dockKey,
        slotDate:input.slotDate,
        slotTime:input.slotTime,
        status:'SCHEDULED',
        items:enrichedItems,
        requestedByUserId:actor.id,
        note:input.note??null,
      },
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'schedule pickup request',target:'pickup_request',
      reference,bookingKey:input.bookingKey,items:enrichedItems,
    },actor.id);
    return created;
  });

  return pickup;
}

export async function confirmPickupHandover(
  staffActor:{id:string;email:string;role:string},
  pickupIdOrRef:string,
  raw?:unknown,
) {
  const input=z.object({note:z.string().trim().max(400).optional()}).parse(raw??{});
  const target=await db.pickupRequest.findFirst({
    where:{OR:[{id:pickupIdOrRef},{reference:pickupIdOrRef}]},
  });
  if(!target)throw new Problem('Pickup request not found.',404);
  await requireStaffFacilityAccess(staffActor,target.warehouse);
  if(target.status==='CONFIRMED_HANDOVER') {
    return {pickup:target,idempotentReplay:true};
  }
  if(target.status==='CANCELLED') {
    throw new Problem('Cancelled pickup requests cannot be confirmed.',409);
  }

  const out=await transaction(async client=>{
    const current=await client.pickupRequest.findUnique({where:{id:target.id}});
    if(!current)throw new Problem('Pickup request not found.',404);
    if(current.status==='CONFIRMED_HANDOVER')return {pickup:current,idempotentReplay:true,totalReleased:0};

    const items=(Array.isArray(current.items)?current.items:[]) as {sku:string;position:string;quantity:number;title?:string}[];
    let totalReleased=0;
    for(const item of items) {
      const inv=await client.warehouseInventory.findUnique({
        where:{bookingKey_position_sku:{bookingKey:current.bookingKey,position:item.position,sku:item.sku}},
      });
      if(!inv)throw new Problem(`Inventory record for ${item.sku} at ${item.position} not found.`,404);
      const available=inv.received+inv.returned-inv.dispatched-inv.damaged;
      if(item.quantity>available) {
        throw new Problem(`Cannot release ${item.quantity} of ${item.sku}; only ${available} onsite.`,409);
      }
      await client.warehouseInventory.update({
        where:{id:inv.id},
        data:{dispatched:inv.dispatched+item.quantity},
      });
      totalReleased+=item.quantity;
    }

    const updatedPickup=await client.pickupRequest.update({
      where:{id:current.id},
      data:{
        status:'CONFIRMED_HANDOVER',
        confirmedByUserId:staffActor.id,
        confirmedByEmail:staffActor.email,
        confirmedAt:new Date(),
        ...(input.note?{note:input.note}:{}),
      },
    });

    const booking=await get('booking',current.bookingKey,client);
    if(booking) {
      await save(client,'booking',current.bookingKey,{
        ...booking,
        balance:Math.max(0,Number(booking.balance??0)-totalReleased),
        history:[
          ...(booking.history??[]),
          {
            type:`Pickup handover ${current.reference}`,
            at:new Date().toISOString(),
            quantity:totalReleased,
            note:input.note||`Released by ${staffActor.email}`,
          },
        ],
      },booking.ownerId);
    }

    const policy=await getFacilityRatePolicy(current.warehouse,client);
    if(policy.orderDispatchPaise>0) {
      const d=indiaDate();
      const [y,m]=d.split('-').map(Number);
      await client.usageEvent.create({
        data:{
          workspaceId:current.workspaceId,
          warehouse:current.warehouse,
          bookingKey:current.bookingKey,
          sourceEventKey:`pickup:${current.id}`,
          metric:'ORDERS_DISPATCHED',
          quantity:1,
          unit:'pickup release',
          unitRatePaise:policy.orderDispatchPaise,
          amountPaise:policy.orderDispatchPaise,
          billingBasis:'ACTUAL_RELEASE',
          serviceDate:asDate(d),
          periodStart:new Date(Date.UTC(y,m-1,1)),
          periodEnd:new Date(Date.UTC(y,m,0)),
          description:`Pickup handover ${current.reference} (${totalReleased} units released)`,
        },
      });
    }

    await client.opsTask.updateMany({
      where:{dedupeKey:`pickup:${current.reference}`,status:{not:'RESOLVED'}},
      data:{status:'RESOLVED',resolvedAt:new Date(),resolvedByUserId:staffActor.id,resolutionNote:`Handover confirmed (${totalReleased} units)`},
    });

    await save(client,'audit',ref('ZA'),{
      actor:staffActor.email,actorId:staffActor.id,action:'confirm pickup handover',
      target:'pickup_request',reference:current.reference,totalReleased,
    },staffActor.id);

    return {pickup:updatedPickup,idempotentReplay:false,totalReleased};
  });

  if(!out.idempotentReplay) {
    await dispatchWorkspaceNotification({
      workspaceId:out.pickup.workspaceId,
      eventType:'pickup_confirmed',
      dedupeKey:`pickup:${out.pickup.id}`,
      title:`Pickup ${out.pickup.reference} handed over`,
      message:`${out.totalReleased} units released from booking ${out.pickup.bookingKey}.`,
      actionHref:'/seller/inventory',
    }).catch(()=>{});

    await emitWorkspaceWebhookEvent({
      workspaceId:out.pickup.workspaceId,
      eventId:`evt_pick_${out.pickup.id}`,
      eventType:'stock.released',
      data:{
        pickupId:out.pickup.id,
        reference:out.pickup.reference,
        bookingKey:out.pickup.bookingKey,
        warehouse:out.pickup.warehouse,
        totalReleased:out.totalReleased,
        items:out.pickup.items,
        confirmedAt:out.pickup.confirmedAt?.toISOString()??new Date().toISOString(),
      },
    }).catch(()=>{});
  }

  return out;
}

export async function listWorkspacePickups(workspaceId:string) {
  return db.pickupRequest.findMany({
    where:{workspaceId},
    orderBy:{createdAt:'desc'},
    take:80,
  });
}

export async function listWarehousePickupsForStaff(warehouse?:string) {
  return db.pickupRequest.findMany({
    where:warehouse?{warehouse}:undefined,
    orderBy:[{status:'asc'},{slotDate:'asc'}],
    take:100,
  });
}
