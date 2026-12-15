import {randomBytes,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {db,get,list,save,transaction,type Row,type Store} from '@backend/db/db';
import {dispatchWorkspaceNotification} from '@backend/ops/notifications';
import {indiaDate} from '@shared/space-shared';
import {emitWorkspaceWebhookEvent} from '@backend/ops/webhooks';
import {bookingBelongsToWorkspace,ensurePersonalSellerWorkspace,requireStaffFacilityAccess} from '@backend/auth/workspace-auth';

const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();

export async function ensureBookingQrRef(
  bookingKey:string,
  warehouse:string,
  workspaceId?:string|null,
  client:Store=db,
) {
  const existing=await client.bookingQrRef.findUnique({where:{bookingKey}});
  if(existing) {
    if(workspaceId&&!existing.workspaceId) {
      return client.bookingQrRef.update({where:{bookingKey},data:{workspaceId}});
    }
    return existing;
  }
  const token='ZQR-'+randomBytes(12).toString('hex').toUpperCase();
  return client.bookingQrRef.create({
    data:{
      token,
      bookingKey,
      warehouse,
      workspaceId:workspaceId??null,
    },
  });
}

async function resolveBookingKeyFromLookup(rawRef:string):Promise<string> {
  const clean=rawRef.trim();
  if(!clean)throw new Problem('Enter a booking number or scan a QR token.',400);
  if(clean.toUpperCase().startsWith('ZQR-')) {
    const qr=await db.bookingQrRef.findUnique({where:{token:clean.toUpperCase()}});
    if(!qr)throw new Problem('QR reference not found.',404);
    return qr.bookingKey;
  }
  // Support compact JSON payloads if a scanner decodes a QR object containing token/ref
  if(clean.startsWith('{')) {
    try {
      const parsed=JSON.parse(clean) as {token?:string;ref?:string;bookingKey?:string};
      if(parsed.token)return resolveBookingKeyFromLookup(parsed.token);
      if(parsed.bookingKey)return parsed.bookingKey.toUpperCase();
      if(parsed.ref)return parsed.ref.toUpperCase();
    } catch { /* fall through */ }
  }
  return clean.toUpperCase();
}

export async function lookupBookingForReceiving(
  staffActor:{id:string;email:string;role:string},
  rawRef:string,
) {
  const bookingKey=await resolveBookingKeyFromLookup(rawRef);
  const booking=await get('booking',bookingKey);
  if(!booking)throw new Problem(`Booking ${bookingKey} not found.`,404);
  await requireStaffFacilityAccess(staffActor,String(booking.facility));

  const [qr,receipts,inventory]=await Promise.all([
    ensureBookingQrRef(booking.key,String(booking.facility),booking.workspaceId?String(booking.workspaceId):null),
    db.goodsReceipt.findMany({where:{bookingKey:booking.key},orderBy:{createdAt:'desc'}}),
    db.warehouseInventory.findMany({where:{bookingKey:booking.key},orderBy:[{position:'asc'},{sku:'asc'}]}),
  ]);
  const receiptIds=receipts.map(r=>r.id);
  const corrections=receiptIds.length
    ?await db.goodsReceiptCorrection.findMany({where:{receiptId:{in:receiptIds}},orderBy:{createdAt:'desc'}})
    :[];

  const expectedQty=Number(booking.quantity??0);
  const totalReceived=receipts.reduce((sum,r)=>sum+r.receivedQty,0);
  const totalDamaged=receipts.reduce((sum,r)=>sum+r.damagedQty,0);
  const remainingExpected=Math.max(0,expectedQty-totalReceived);

  return {
    booking:{
      key:booking.key,
      facility:String(booking.facility),
      facilityName:String(booking.facilityName??booking.facility),
      workspaceId:booking.workspaceId?String(booking.workspaceId):null,
      ownerId:booking.ownerId?String(booking.ownerId):null,
      company:String(booking.company??booking.name??'Seller'),
      description:String(booking.description??''),
      status:String(booking.status),
      start:String(booking.start),
      end:String(booking.end),
      appointmentDate:String(booking.appointmentDate??''),
      time:String(booking.time??''),
      positionCodes:Array.isArray(booking.positionCodes)?booking.positionCodes.map(String):['GENERAL'],
      expectedQty,
      totalReceived,
      totalDamaged,
      remainingExpected,
    },
    qrToken:qr.token,
    receipts,
    corrections,
    inventory,
  };
}

const receiptItemInputSchema=z.object({
  sku:z.string().trim().min(1).max(60),
  title:z.string().trim().min(1).max(160),
  expectedQty:z.number().int().nonnegative().max(1_000_000).default(0),
  receivedQty:z.number().int().nonnegative().max(1_000_000),
  damagedQty:z.number().int().nonnegative().max(1_000_000).default(0),
  position:z.string().trim().min(1).max(60).optional(),
  category:z.string().trim().max(80).optional(),
});

export const recordReceiptSchema=z.object({
  refOrQr:z.string().trim().min(1).max(200),
  idempotencyKey:z.string().trim().min(6).max(120),
  storageLocation:z.string().trim().min(1).max(120),
  discrepancyNote:z.string().trim().max(600).optional(),
  items:z.array(receiptItemInputSchema).min(1).max(50).optional(),
  receivedQty:z.number().int().nonnegative().max(1_000_000).optional(),
  damagedQty:z.number().int().nonnegative().max(1_000_000).optional(),
  sku:z.string().trim().max(60).optional(),
  itemTitle:z.string().trim().max(160).optional(),
});

function billingPeriodBounds(dateStr:string) {
  const [y,m]=dateStr.split('-').map(Number);
  const start=new Date(Date.UTC(y,m-1,1));
  const end=new Date(Date.UTC(y,m,0));
  return {start,end};
}

export async function recordGoodsReceipt(
  staffActor:{id:string;email:string;role:string},
  raw:unknown,
) {
  const input=recordReceiptSchema.parse(raw);

  // Fast idempotency check before acquiring transaction locks
  const existingReceipt=await db.goodsReceipt.findUnique({
    where:{idempotencyKey:input.idempotencyKey},
  });
  if(existingReceipt) {
    await requireStaffFacilityAccess(staffActor,existingReceipt.warehouse);
    return {receipt:existingReceipt,idempotentReplay:true,discrepancyRemaining:0};
  }

  const bookingKey=await resolveBookingKeyFromLookup(input.refOrQr);
  const initialBooking=await get('booking',bookingKey);
  if(!initialBooking)throw new Problem(`Booking ${bookingKey} not found.`,404);
  await requireStaffFacilityAccess(staffActor,String(initialBooking.facility));

  const out=await transaction(async client=>{
    const replay=await client.goodsReceipt.findUnique({where:{idempotencyKey:input.idempotencyKey}});
    if(replay)return {receipt:replay,idempotentReplay:true,discrepancyRemaining:0,booking:initialBooking,workspaceId:replay.workspaceId};

    const booking=await get('booking',bookingKey,client);
    if(!booking)throw new Problem(`Booking ${bookingKey} not found.`,404);
    if(!['confirmed','active','rescheduled'].includes(String(booking.status))) {
      throw new Problem(`Booking ${bookingKey} is "${booking.status}" and cannot receive goods.`,409);
    }

    let workspaceId=booking.workspaceId?String(booking.workspaceId):'';
    if(!workspaceId&&booking.ownerId) {
      const mem=await ensurePersonalSellerWorkspace(String(booking.ownerId),client);
      workspaceId=mem.workspaceId;
      await save(client,'booking',bookingKey,{...booking,workspaceId},booking.ownerId);
    }
    if(!workspaceId)throw new Problem('Assign a seller workspace before receiving goods on this booking.',409);

    const priorReceipts=await client.goodsReceipt.findMany({where:{bookingKey}});
    const expectedTotal=Number(booking.quantity??0);
    const previouslyReceived=priorReceipts.reduce((s,r)=>s+r.receivedQty,0);

    const defaultPos=Array.isArray(booking.positionCodes)&&booking.positionCodes.length
      ?String(booking.positionCodes[0])
      :input.storageLocation;
    const normalizedItems=input.items?.length
      ?input.items.map(it=>({...it,position:it.position||defaultPos}))
      :[{
        sku:input.sku?.trim()||'BULK-SKU',
        title:input.itemTitle?.trim()||String(booking.description||'Stored inventory'),
        expectedQty:Math.max(0,expectedTotal-previouslyReceived),
        receivedQty:input.receivedQty??Math.max(0,expectedTotal-previouslyReceived),
        damagedQty:input.damagedQty??0,
        position:defaultPos,
      }];

    const receivedNow=normalizedItems.reduce((s,it)=>s+it.receivedQty,0);
    const damagedNow=normalizedItems.reduce((s,it)=>s+it.damagedQty,0);
    if(receivedNow<=0)throw new Problem('Enter a received quantity greater than 0.');
    for(const item of normalizedItems) {
      if(item.damagedQty>item.receivedQty) {
        throw new Problem(`Damaged quantity (${item.damagedQty}) cannot exceed received quantity (${item.receivedQty}) for ${item.sku}.`);
      }
    }

    const cumulativeReceived=previouslyReceived+receivedNow;
    const missingRemaining=Math.max(0,expectedTotal-cumulativeReceived);
    const warehouse=String(booking.facility);

    // Ensure storage position exists if mapped layout is present
    const layoutPositions=await client.storagePosition.findMany({where:{warehouse},select:{code:true}});
    const validPosSet=new Set(layoutPositions.map(p=>p.code));

    for(const item of normalizedItems) {
      const targetPos=validPosSet.size>0?(validPosSet.has(item.position)?item.position:[...validPosSet][0]):item.position;
      if(!targetPos)continue;
      const existingInv=await client.warehouseInventory.findUnique({
        where:{bookingKey_position_sku:{bookingKey,position:targetPos,sku:item.sku}},
      });
      if(existingInv) {
        await client.warehouseInventory.update({
          where:{id:existingInv.id},
          data:{
            workspaceId,
            received:existingInv.received+item.receivedQty,
            damaged:existingInv.damaged+item.damagedQty,
            title:item.title,
          },
        });
      } else {
        await client.warehouseInventory.create({
          data:{
            warehouse,
            bookingKey,
            position:targetPos,
            ownerId:String(booking.ownerId??workspaceId),
            workspaceId,
            sku:item.sku,
            category:item.category??String(booking.category??'General'),
            title:item.title,
            received:item.receivedQty,
            damaged:item.damagedQty,
          },
        });
      }
    }

    const receiptNumber=ref('GRN');
    const createdReceipt=await client.goodsReceipt.create({
      data:{
        receiptNumber,
        bookingKey,
        warehouse,
        workspaceId,
        idempotencyKey:input.idempotencyKey,
        expectedQty:expectedTotal,
        receivedQty:receivedNow,
        damagedQty:damagedNow,
        discrepancyNote:input.discrepancyNote||null,
        storageLocation:input.storageLocation,
        items:normalizedItems,
        staffUserId:staffActor.id,
        staffEmail:staffActor.email,
      },
    });

    const at=new Date().toISOString();
    const updatedBooking=await save(client,'booking',bookingKey,{
      ...booking,
      workspaceId,
      received:cumulativeReceived,
      balance:Number(booking.balance??0)+receivedNow-damagedNow,
      closedInbound:missingRemaining===0,
      status:'active',
      history:[
        ...(booking.history??[]),
        {
          type:`Goods receipt ${receiptNumber}`,
          at,
          quantity:receivedNow,
          damaged:damagedNow,
          location:input.storageLocation,
          note:input.discrepancyNote||(missingRemaining>0?`Partial delivery: ${missingRemaining} remaining`:'Complete'),
        },
      ],
    },booking.ownerId);

    // Record CARTONS_HANDLED UsageEvent in facility rate policy if configured
    const policy=await client.facilityRatePolicy.findUnique({where:{warehouse}});
    const handlingRatePaise=policy?.cartonHandlingPaise??0;
    const serviceDay=indiaDate();
    const bounds=billingPeriodBounds(serviceDay);
    if(handlingRatePaise>0) {
      await client.usageEvent.create({
        data:{
          workspaceId,
          warehouse,
          bookingKey,
          sourceEventKey:`receipt:${createdReceipt.id}`,
          metric:'CARTONS_HANDLED',
          quantity:receivedNow,
          unit:'carton',
          unitRatePaise:handlingRatePaise,
          amountPaise:receivedNow*handlingRatePaise,
          billingBasis:'ACTUAL_RECEIPT',
          serviceDate:new Date(serviceDay+'T00:00:00Z'),
          periodStart:bounds.start,
          periodEnd:bounds.end,
          description:`Inbound handling · ${receiptNumber} (${receivedNow} units)`,
        },
      });
    }

    // Discrepancy / Split delivery OpsTask management (one task per booking)
    const discrepancyDedupeKey=`discrepancy:${bookingKey}`;
    const due=new Date(Date.now()+86400_000);
    if(missingRemaining>0||damagedNow>0) {
      const issueTitle=missingRemaining>0
        ?`Review ${missingRemaining} missing carton${missingRemaining===1?'':'s'}`
        :`Review ${damagedNow} damaged carton${damagedNow===1?'':'s'}`;
      const issueDetails=[
        missingRemaining>0?`${cumulativeReceived} of ${expectedTotal} expected received (${missingRemaining} missing).`:'',
        damagedNow>0?`${damagedNow} marked damaged on ${receiptNumber}.`:'',
        input.discrepancyNote?`Note: ${input.discrepancyNote}`:'',
      ].filter(Boolean).join(' ');

      await client.opsTask.upsert({
        where:{dedupeKey:discrepancyDedupeKey},
        create:{
          dedupeKey:discrepancyDedupeKey,
          facility:warehouse,
          workspaceId,
          bookingKey,
          receiptId:createdReceipt.id,
          category:'DISCREPANCY',
          title:issueTitle,
          issue:issueDetails,
          dueAt:due,
          status:'OPEN',
          nextActionLabel:'Review receipt',
          nextActionHref:`/seller/warehouses?receipt=${createdReceipt.id}`,
        },
        update:{
          receiptId:createdReceipt.id,
          title:issueTitle,
          issue:issueDetails,
          status:'OPEN',
          resolvedAt:null,
          resolvedByUserId:null,
        },
      });
    } else {
      await client.opsTask.updateMany({
        where:{dedupeKey:discrepancyDedupeKey,status:{not:'RESOLVED'}},
        data:{
          status:'RESOLVED',
          resolutionNote:`Remaining delivery received on ${receiptNumber} (${cumulativeReceived}/${expectedTotal}).`,
          resolvedAt:new Date(),
          resolvedByUserId:staffActor.id,
        },
      });
    }

    await save(client,'audit',ref('ZA'),{
      actor:staffActor.email,
      actorId:staffActor.id,
      action:'record goods receipt',
      target:'goods_receipt',
      reference:receiptNumber,
      bookingKey,
      receivedNow,
      damagedNow,
      missingRemaining,
    },staffActor.id);

    return {
      receipt:createdReceipt,
      idempotentReplay:false,
      discrepancyRemaining:missingRemaining,
      booking:updatedBooking,
      workspaceId,
    };
  });

  if(!out.idempotentReplay) {
    // Notifications + Signed Outbound Webhook (failure-safe outside core business lock if desired, or resilient)
    await dispatchWorkspaceNotification({
      workspaceId:out.workspaceId,
      eventType:out.discrepancyRemaining>0||out.receipt.damagedQty>0?'discrepancy_opened':'goods_received',
      dedupeKey:`receipt:${out.receipt.id}`,
      title:out.discrepancyRemaining>0
        ?`Partial receipt ${out.receipt.receiptNumber} (${out.receipt.receivedQty} received, ${out.discrepancyRemaining} pending)`
        :`Goods received · ${out.receipt.receiptNumber}`,
      message:`Booking ${out.receipt.bookingKey}: ${out.receipt.receivedQty} received at ${out.receipt.storageLocation}${out.discrepancyRemaining>0?`. ${out.discrepancyRemaining} still expected.`:'.'}`,
      actionHref:`/seller/warehouses?receipt=${out.receipt.id}`,
    }).catch(()=>{});

    await emitWorkspaceWebhookEvent({
      workspaceId:out.workspaceId,
      eventId:`evt_rcpt_${out.receipt.id}`,
      eventType:'goods.received',
      data:{
        receiptId:out.receipt.id,
        receiptNumber:out.receipt.receiptNumber,
        bookingKey:out.receipt.bookingKey,
        warehouse:out.receipt.warehouse,
        expectedQty:out.receipt.expectedQty,
        receivedQty:out.receipt.receivedQty,
        damagedQty:out.receipt.damagedQty,
        discrepancyRemaining:out.discrepancyRemaining,
        storageLocation:out.receipt.storageLocation,
        createdAt:out.receipt.createdAt.toISOString(),
      },
    }).catch(()=>{});
  }

  return out;
}

export async function correctGoodsReceipt(
  staffActor:{id:string;email:string;role:string},
  receiptId:string,
  raw:unknown,
) {
  const input=z.object({
    receivedQty:z.number().int().nonnegative().max(1_000_000),
    damagedQty:z.number().int().nonnegative().max(1_000_000).default(0),
    storageLocation:z.string().trim().min(1).max(120).optional(),
    reason:z.string().trim().min(3).max(500),
  }).parse(raw);

  if(input.damagedQty>input.receivedQty) {
    throw new Problem('Damaged quantity cannot exceed received quantity.');
  }

  const target=await db.goodsReceipt.findUnique({where:{id:receiptId}});
  if(!target)throw new Problem('Receipt not found.',404);
  await requireStaffFacilityAccess(staffActor,target.warehouse);

  return transaction(async client=>{
    const current=await client.goodsReceipt.findUnique({where:{id:receiptId}});
    if(!current)throw new Problem('Receipt not found.',404);
    const booking=await get('booking',current.bookingKey,client);
    if(!booking)throw new Problem('Backing booking not found.',404);

    const deltaReceived=input.receivedQty-current.receivedQty;
    const deltaDamaged=input.damagedQty-current.damagedQty;
    const beforeSnapshot={
      receivedQty:current.receivedQty,
      damagedQty:current.damagedQty,
      storageLocation:current.storageLocation,
      discrepancyNote:current.discrepancyNote,
    };
    const nextLocation=input.storageLocation??current.storageLocation;
    const updatedReceipt=await client.goodsReceipt.update({
      where:{id:current.id},
      data:{
        receivedQty:input.receivedQty,
        damagedQty:input.damagedQty,
        storageLocation:nextLocation,
      },
    });
    const correction=await client.goodsReceiptCorrection.create({
      data:{
        receiptId:current.id,
        staffUserId:staffActor.id,
        staffEmail:staffActor.email,
        reason:input.reason,
        beforeJson:beforeSnapshot,
        afterJson:{receivedQty:input.receivedQty,damagedQty:input.damagedQty,storageLocation:nextLocation},
      },
    });

    // Sync booking totals & discrepancy task
    const allReceipts=await client.goodsReceipt.findMany({where:{bookingKey:current.bookingKey}});
    const totalReceived=allReceipts.reduce((s,r)=>s+r.receivedQty,0);
    const totalDamaged=allReceipts.reduce((s,r)=>s+r.damagedQty,0);
    const netDelta=deltaReceived-deltaDamaged;

    // Update primary inventory row for this booking safely
    const firstInv=await client.warehouseInventory.findFirst({where:{bookingKey:current.bookingKey}});
    if(firstInv) {
      await client.warehouseInventory.update({
        where:{id:firstInv.id},
        data:{
          received:Math.max(0,firstInv.received+deltaReceived),
          damaged:Math.max(0,firstInv.damaged+deltaDamaged),
        },
      });
    }

    await save(client,'booking',current.bookingKey,{
      ...booking,
      received:totalReceived,
      balance:Math.max(0,Number(booking.balance??0)+netDelta),
      closedInbound:totalReceived>=Number(booking.quantity??0),
      history:[
        ...(booking.history??[]),
        {
          type:`Receipt ${current.receiptNumber} corrected`,
          at:new Date().toISOString(),
          quantity:input.receivedQty,
          note:input.reason,
        },
      ],
    },booking.ownerId);

    const missing=Math.max(0,Number(booking.quantity??0)-totalReceived);
    const dedupeKey=`discrepancy:${current.bookingKey}`;
    if(missing>0||totalDamaged>0) {
      await client.opsTask.upsert({
        where:{dedupeKey},
        create:{
          dedupeKey,
          facility:current.warehouse,
          workspaceId:current.workspaceId,
          bookingKey:current.bookingKey,
          receiptId:current.id,
          category:'DISCREPANCY',
          title:missing>0?`Review ${missing} missing carton${missing===1?'':'s'}`:`Review ${totalDamaged} damaged carton${totalDamaged===1?'':'s'}`,
          issue:`Corrected via ${current.receiptNumber}: ${input.reason}`,
          dueAt:new Date(Date.now()+86400_000),
          status:'OPEN',
          nextActionLabel:'Review receipt',
          nextActionHref:`/seller/warehouses?receipt=${current.id}`,
        },
        update:{
          title:missing>0?`Review ${missing} missing carton${missing===1?'':'s'}`:`Review ${totalDamaged} damaged carton${totalDamaged===1?'':'s'}`,
          issue:`Corrected via ${current.receiptNumber}: ${input.reason}`,
          status:'OPEN',
          resolvedAt:null,
        },
      });
    } else {
      await client.opsTask.updateMany({
        where:{dedupeKey,status:{not:'RESOLVED'}},
        data:{
          status:'RESOLVED',
          resolutionNote:`Resolved after receipt correction: ${input.reason}`,
          resolvedAt:new Date(),
          resolvedByUserId:staffActor.id,
        },
      });
    }

    await save(client,'audit',ref('ZA'),{
      actor:staffActor.email,actorId:staffActor.id,action:'correct goods receipt',target:'goods_receipt',
      reference:current.receiptNumber,reason:input.reason,beforeSnapshot,
    },staffActor.id);

    return {receipt:updatedReceipt,correction};
  });
}

export async function listWorkspaceReceipts(workspaceId:string,bookingKey?:string) {
  const receipts=await db.goodsReceipt.findMany({
    where:{workspaceId,...(bookingKey?{bookingKey}:{})},
    orderBy:{createdAt:'desc'},
  });
  const ids=receipts.map(r=>r.id);
  const corrections=ids.length
    ?await db.goodsReceiptCorrection.findMany({where:{receiptId:{in:ids}},orderBy:{createdAt:'desc'}})
    :[];
  const bookingKeys=[...new Set(receipts.map(r=>r.bookingKey))];
  const qrs=bookingKeys.length
    ?await db.bookingQrRef.findMany({where:{bookingKey:{in:bookingKeys}}})
    :[];
  const qrMap=new Map(qrs.map(q=>[q.bookingKey,q.token]));
  return {receipts,corrections,qrByBooking:Object.fromEntries(qrMap)};
}

export async function getSingleWorkspaceReceipt(workspaceId:string,receiptId:string) {
  const receipt=await db.goodsReceipt.findFirst({where:{id:receiptId,workspaceId}});
  if(!receipt)throw new Problem('Receipt not found in active workspace.',404);
  const corrections=await db.goodsReceiptCorrection.findMany({
    where:{receiptId:receipt.id},
    orderBy:{createdAt:'desc'},
  });
  return {receipt,corrections};
}

export async function sellerRespondToReceipt(
  actor:{id:string;email:string},
  workspaceId:string,
  receiptId:string,
  raw:unknown,
) {
  const input=z.object({
    action:z.enum(['confirm_later_delivery','report_issue']),
    note:z.string().trim().min(2).max(500),
  }).parse(raw);

  const receipt=await db.goodsReceipt.findFirst({where:{id:receiptId,workspaceId}});
  if(!receipt)throw new Problem('Receipt not found.',404);
  const updated=await db.goodsReceipt.update({
    where:{id:receipt.id},
    data:{
      sellerConfirmedAt:new Date(),
      sellerConfirmationNote:`${input.action==='confirm_later_delivery'?'Later delivery confirmed':'Issue reported'}: ${input.note}`,
    },
  });
  const dedupeKey=`discrepancy:${receipt.bookingKey}`;
  if(input.action==='report_issue') {
    await db.opsTask.upsert({
      where:{dedupeKey},
      create:{
        dedupeKey,
        facility:receipt.warehouse,
        workspaceId,
        bookingKey:receipt.bookingKey,
        receiptId:receipt.id,
        category:'DISCREPANCY',
        title:`Seller reported issue on ${receipt.receiptNumber}`,
        issue:input.note,
        dueAt:new Date(Date.now()+43200_000),
        status:'OPEN',
        nextActionLabel:'Review receipt',
        nextActionHref:`/admin/receiving?ref=${encodeURIComponent(receipt.bookingKey)}`,
      },
      update:{
        issue:`Seller (${actor.email}): ${input.note}`,
        status:'OPEN',
      },
    });
  } else {
    await db.opsTask.updateMany({
      where:{dedupeKey},
      data:{
        status:'ACKNOWLEDGED',
        resolutionNote:`Seller scheduled follow-up delivery: ${input.note}`,
      },
    });
  }
  await save(db,'audit',ref('ZA'),{
    actor:actor.email,actorId:actor.id,action:'seller receipt response',target:'goods_receipt',
    reference:receipt.receiptNumber,response:input.action,note:input.note,
  },actor.id);
  return updated;
}

export async function listBookingQrForWorkspace(workspaceId:string,bookingKey:string,fallbackOwnerId?:string) {
  const booking=await get('booking',bookingKey);
  if(!bookingBelongsToWorkspace(booking,workspaceId,fallbackOwnerId)) {
    throw new Problem('Booking not found in active workspace.',404);
  }
  return ensureBookingQrRef(booking!.key,String(booking!.facility),workspaceId);
}
