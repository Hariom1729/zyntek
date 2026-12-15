import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {db,list,save,type Row} from '@backend/db/db';
import {OPS_TASK_CATEGORIES,OPS_TASK_STATUSES,type OpsTaskCategory,type OpsTaskStatus} from '@shared/saas-shared';
import {indiaDate} from '@shared/space-shared';
import {listStaffFacilitiesForActor,requireStaffFacilityAccess} from '@backend/auth/workspace-auth';

const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();

/**
 * Idempotently syncs actionable Daily Operations Inbox tasks from bookings, receipts,
 * pickups, expiring stays, pending payments, and ownership reconciliations.
 * Repeated runs upsert via `dedupeKey` and NEVER create duplicate tasks.
 */
export async function syncDailyOpsInbox(options:{facility?:string;workspaceId?:string}={}) {
  const today=indiaDate();
  const in3Days=new Date(Date.now()+3*86400_000).toISOString().slice(0,10);

  const [bookings,receipts,pickups,invoices]=await Promise.all([
    list('booking'),
    db.goodsReceipt.findMany({where:options.workspaceId?{workspaceId:options.workspaceId}:{}}),
    db.pickupRequest.findMany({where:{status:'SCHEDULED',...(options.workspaceId?{workspaceId:options.workspaceId}:{})}}),
    db.workspaceInvoice.findMany({where:{status:{in:['FINALIZED','PARTIALLY_PAID']},balanceDuePaise:{gt:0}}}),
  ]);

  const receivedByBooking=new Map<string,number>();
  for(const r of receipts) {
    receivedByBooking.set(r.bookingKey,(receivedByBooking.get(r.bookingKey)??0)+r.receivedQty);
  }

  for(const b of bookings) {
    const facility=String(b.facility||'unknown');
    if(options.facility&&facility!==options.facility)continue;
    if(options.workspaceId&&b.workspaceId!==options.workspaceId)continue;

    const wsId=b.workspaceId?String(b.workspaceId):null;
    const totalReceived=receivedByBooking.get(b.key)??Number(b.received??0);
    const expected=Number(b.quantity??0);

    // 1. Ownership reconciliation needed
    if(b.reconciliationRequired===true) {
      await db.opsTask.upsert({
        where:{dedupeKey:`ownership:booking:${b.key}`},
        create:{
          dedupeKey:`ownership:booking:${b.key}`,
          facility,
          bookingKey:b.key,
          category:'OWNERSHIP_RECONCILIATION',
          title:`Assign workspace owner for ${b.key}`,
          issue:'Migrated booking needs verified workspace assignment before seller access.',
          dueAt:new Date(),
          status:'OPEN',
          nextActionLabel:'Reconcile owner',
          nextActionHref:'/admin/plans',
        },
        update:{},
      });
    }

    // 2. Upcoming inbound arrival (confirmed & nothing received yet)
    if(['confirmed','rescheduled'].includes(b.status)&&totalReceived<expected&&b.appointmentDate&&b.appointmentDate<=in3Days) {
      await db.opsTask.upsert({
        where:{dedupeKey:`arrival:${b.key}`},
        create:{
          dedupeKey:`arrival:${b.key}`,
          facility,
          workspaceId:wsId,
          bookingKey:b.key,
          category:'UPCOMING_ARRIVAL',
          title:`Check-in arrival ${b.key} (${expected-totalReceived} expected)`,
          issue:`Drop-off scheduled ${b.appointmentDate} ${b.time??''} IST for ${b.company||b.name||'Seller'}.`,
          dueAt:new Date(b.appointmentDate+'T12:00:00+05:30'),
          status:'OPEN',
          nextActionLabel:'Open receiving screen',
          nextActionHref:`/admin/receiving?ref=${encodeURIComponent(b.key)}`,
        },
        update:{
          title:`Check-in arrival ${b.key} (${expected-totalReceived} expected)`,
        },
      });
    } else if(totalReceived>=expected) {
      await db.opsTask.updateMany({
        where:{dedupeKey:`arrival:${b.key}`,status:{not:'RESOLVED'}},
        data:{status:'RESOLVED',resolvedAt:new Date(),resolutionNote:'Expected quantity received.'},
      });
    }

    // 3. Expiring active bookings within 3 days
    if(['confirmed','active','rescheduled'].includes(b.status)&&b.end>=today&&b.end<=in3Days) {
      await db.opsTask.upsert({
        where:{dedupeKey:`expiring:${b.key}`},
        create:{
          dedupeKey:`expiring:${b.key}`,
          facility,
          workspaceId:wsId,
          bookingKey:b.key,
          category:'EXPIRING_BOOKING',
          title:`Booking ${b.key} ending on ${b.end}`,
          issue:`Storage period ends ${b.end}. Extend days or schedule outbound pickup.`,
          dueAt:new Date(b.end+'T18:00:00+05:30'),
          status:'OPEN',
          nextActionLabel:'Review booking',
          nextActionHref:`/seller/warehouses?booking=${encodeURIComponent(b.key)}`,
        },
        update:{},
      });
    }

    // 4. Payments needing reconciliation
    if(['payment_started','resolution'].includes(b.status)) {
      await db.opsTask.upsert({
        where:{dedupeKey:`payment-rec:${b.key}`},
        create:{
          dedupeKey:`payment-rec:${b.key}`,
          facility,
          workspaceId:wsId,
          bookingKey:b.key,
          category:'PAYMENT_RECONCILIATION',
          title:`Reconcile payment on ${b.key}`,
          issue:`Booking status is "${b.status.replaceAll('_',' ')}". Verify capture or release.`,
          dueAt:new Date(),
          status:'OPEN',
          nextActionLabel:'Open verifications',
          nextActionHref:'/admin/verifications',
        },
        update:{},
      });
    }
  }

  // 5. Overdue scheduled pickups
  for(const p of pickups) {
    if(options.facility&&p.warehouse!==options.facility)continue;
    if(p.slotDate<=today) {
      await db.opsTask.upsert({
        where:{dedupeKey:`pickup:${p.reference}`},
        create:{
          dedupeKey:`pickup:${p.reference}`,
          facility:p.warehouse,
          workspaceId:p.workspaceId,
          bookingKey:p.bookingKey,
          category:'OVERDUE_PICKUP',
          title:`Confirm pickup handover ${p.reference}`,
          issue:`Pickup scheduled ${p.slotDate} ${p.slotTime} IST awaiting warehouse handover confirmation.`,
          dueAt:new Date(p.slotDate+'T18:00:00+05:30'),
          status:'OPEN',
          nextActionLabel:'Confirm release',
          nextActionHref:`/admin/receiving?ref=${encodeURIComponent(p.bookingKey)}`,
        },
        update:{},
      });
    }
  }

  // 6. Unpaid finalized invoices
  for(const inv of invoices) {
    if(options.workspaceId&&inv.workspaceId!==options.workspaceId)continue;
    await db.opsTask.upsert({
      where:{dedupeKey:`invoice:${inv.id}`},
      create:{
        dedupeKey:`invoice:${inv.id}`,
        facility:'billing',
        workspaceId:inv.workspaceId,
        invoiceId:inv.id,
        category:'PAYMENT_RECONCILIATION',
        title:`Outstanding statement ${inv.invoiceNumber}`,
        issue:`Balance due ₹${(inv.balanceDuePaise/100).toFixed(2)} for period ${inv.periodKey}.`,
        dueAt:new Date(),
        status:'OPEN',
        nextActionLabel:'Review billing',
        nextActionHref:'/seller/billing',
      },
      update:{
        issue:`Balance due ₹${(inv.balanceDuePaise/100).toFixed(2)} for period ${inv.periodKey}.`,
      },
    });
  }
}

export async function listOpsTasksForStaff(
  actor:{id:string;role:string},
  filters:{facility?:string;status?:string;category?:string;assignedToMe?:boolean}={},
) {
  await syncDailyOpsInbox({facility:filters.facility});
  const allowedFacilities=await listStaffFacilitiesForActor(actor);

  const tasks=await db.opsTask.findMany({
    where:{
      ...(filters.facility?{facility:filters.facility}:{}),
      ...(filters.status&&OPS_TASK_STATUSES.includes(filters.status as OpsTaskStatus)?{status:filters.status}:{}),
      ...(filters.category&&OPS_TASK_CATEGORIES.includes(filters.category as OpsTaskCategory)?{category:filters.category}:{}),
      ...(filters.assignedToMe?{ownerUserId:actor.id}:{}),
      ...(allowedFacilities!==null?{facility:{in:[...allowedFacilities,'billing','unassigned']}}:{}),
    },
    orderBy:[{status:'asc'},{dueAt:'asc'},{createdAt:'desc'}],
    take:150,
  });
  return tasks;
}

export async function listOpsTasksForWorkspace(workspaceId:string,includeResolved=false) {
  await syncDailyOpsInbox({workspaceId});
  return db.opsTask.findMany({
    where:{
      workspaceId,
      ...(includeResolved?{}:{status:{not:'RESOLVED'}}),
    },
    orderBy:[{dueAt:'asc'},{createdAt:'desc'}],
    take:80,
  });
}

export async function mutateOpsTask(
  actor:{id:string;email:string;role:string},
  taskId:string,
  raw:unknown,
) {
  const input=z.object({
    action:z.enum(['assign','acknowledge','in_progress','resolve','reopen']),
    ownerUserId:z.string().optional(),
    ownerEmail:z.email().optional(),
    resolutionNote:z.string().trim().max(500).optional(),
  }).parse(raw);

  const task=await db.opsTask.findUnique({where:{id:taskId}});
  if(!task)throw new Problem('Ops task not found.',404);
  if(task.facility!=='billing'&&task.facility!=='unassigned') {
    await requireStaffFacilityAccess(actor,task.facility);
  }

  let data:Record<string,unknown>={};
  if(input.action==='assign') {
    let targetEmail=input.ownerEmail;
    let targetId=input.ownerUserId??actor.id;
    if(input.ownerEmail) {
      const targetUser=await db.user.findUnique({where:{email:input.ownerEmail.toLowerCase()},select:{id:true,email:true}});
      if(!targetUser)throw new Problem('Assignee account not found.',404);
      targetId=targetUser.id;
      targetEmail=targetUser.email??undefined;
    } else if(targetId===actor.id) {
      targetEmail=actor.email;
    }
    data={ownerUserId:targetId,ownerEmail:targetEmail??actor.email};
  } else if(input.action==='acknowledge') {
    data={status:'ACKNOWLEDGED',ownerUserId:task.ownerUserId??actor.id,ownerEmail:task.ownerEmail??actor.email};
  } else if(input.action==='in_progress') {
    data={status:'IN_PROGRESS',ownerUserId:task.ownerUserId??actor.id,ownerEmail:task.ownerEmail??actor.email};
  } else if(input.action==='resolve') {
    data={
      status:'RESOLVED',
      resolutionNote:input.resolutionNote||'Resolved by staff.',
      resolvedAt:new Date(),
      resolvedByUserId:actor.id,
    };
  } else if(input.action==='reopen') {
    data={status:'OPEN',resolvedAt:null,resolvedByUserId:null};
  }

  const updated=await db.opsTask.update({where:{id:task.id},data});
  await save(db,'audit',ref('ZA'),{
    actor:actor.email,actorId:actor.id,action:`ops task ${input.action}`,target:'ops_task',
    reference:task.id,dedupeKey:task.dedupeKey,note:input.resolutionNote,
  },actor.id);
  return updated;
}
