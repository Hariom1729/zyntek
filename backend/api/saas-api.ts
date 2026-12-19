import {NextResponse} from 'next/server';
import {z} from 'zod';
import {Problem,requireAdminSession,requireUser} from '@backend/auth/auth';
import {
  assignWorkspaceSubscription,
  configureWorkspaceAutoDebit,
  createInvoiceAdjustment,
  createInvoiceRazorpayOrder,
  currentPeriodKey,
  generateWorkspaceInvoice,
  getInvoiceDetail,
  getWorkspaceCurrentCharges,
  listFacilityRatePolicies,
  listSubscriptionPlans,
  saveFacilityRatePolicy,
  upsertSubscriptionPlan,
  verifyInvoiceRazorpayPayment,
} from '@backend/commerce/billing-engine';
import {
  adminRecordOpeningBalance,
  commitInventoryCsv,
  CSV_TEMPLATE_TEXT,
  exportWorkspaceInventoryCsv,
  listWorkspaceExpectedAndBatches,
  previewInventoryCsv,
} from '@backend/ops/csv-importer';
import {db,get,list} from '@backend/db/db';
import {
  getNotificationPreferences,
  listWorkspaceNotifications,
  markNotificationRead,
  retryFailedNotification,
  updateNotificationPreferences,
} from '@backend/ops/notifications';
import {listOpsTasksForStaff,listOpsTasksForWorkspace,mutateOpsTask} from '@backend/ops/ops-inbox';
import {
  correctGoodsReceipt,
  getSingleWorkspaceReceipt,
  listBookingQrForWorkspace,
  listWorkspaceReceipts,
  lookupBookingForReceiving,
  recordGoodsReceipt,
  sellerRespondToReceipt,
} from '@backend/warehouse/receiving';
import {getAdminSaasAnalytics} from '@ml/analytics/server/saas-analytics';
import {
  bookingBelongsToWorkspace,
  createWorkspace,
  grantStaffFacilityAccess,
  inviteWorkspaceMember,
  listStaffFacilitiesForActor,
  listUserWorkspaces,
  listWorkspaceTeam,
  migrateExistingRecordsToWorkspaces,
  adminReconcileUnownedBooking,
  requireWorkspaceContext,
  revokeWorkspaceInvite,
  revokeWorkspaceMember,
  switchActiveWorkspace,
  updateWorkspaceMemberRole,
  acceptWorkspaceInvite,
} from '@backend/auth/workspace-auth';
import {
  commitBookingExtension,
  confirmPickupHandover,
  createPickupRequest,
  listWarehousePickupsForStaff,
  listWorkspacePickups,
  previewBookingExtension,
  rescheduleBookingDropoff,
} from '@backend/commerce/self-service';
import {
  authenticateWorkspaceApiKey,
  createWorkspaceApiKey,
  listWorkspaceApiKeys,
  listWorkspaceWebhooks,
  retryWebhookDelivery,
  revokeWorkspaceApiKey,
  createWorkspaceWebhook,
  toggleWorkspaceWebhook,
} from '@backend/ops/webhooks';

const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

export async function saasGet(req:Request,parts:string[]) {
  const [resource,sub,id]=parts;
  const query=new URL(req.url).searchParams;
  const wsHeader=req.headers.get('x-workspace-id')??query.get('workspaceId')??undefined;
  const apiKeyHeader=req.headers.get('x-api-key')??req.headers.get('authorization');

  // External API-key authenticated endpoints
  if(apiKeyHeader&&apiKeyHeader.includes('zk_live_')) {
    if(resource==='v1'&&sub==='inventory') {
      const keyCtx=await authenticateWorkspaceApiKey(apiKeyHeader,'inventory:read');
      const [inv,expected]=await Promise.all([
        db.warehouseInventory.findMany({where:{workspaceId:keyCtx.workspaceId}}),
        db.sellerExpectedStock.findMany({where:{workspaceId:keyCtx.workspaceId}}),
      ]);
      return json({workspaceId:keyCtx.workspaceId,inventory:inv,expected});
    }
    if(resource==='v1'&&sub==='receipts') {
      const keyCtx=await authenticateWorkspaceApiKey(apiKeyHeader,'receipts:read');
      return json(await listWorkspaceReceipts(keyCtx.workspaceId));
    }
    if(resource==='v1'&&sub==='invoices') {
      const keyCtx=await authenticateWorkspaceApiKey(apiKeyHeader,'billing:read');
      const invoices=await db.workspaceInvoice.findMany({where:{workspaceId:keyCtx.workspaceId},orderBy:{periodKey:'desc'}});
      return json({workspaceId:keyCtx.workspaceId,invoices});
    }
  }

  if(resource==='workspaces') {
    const actor=await requireUser();
    const workspaces=await listUserWorkspaces(actor.id);
    if(sub==='team'&&id) {
      const ctx=await requireWorkspaceContext('team:manage',id);
      return json({workspace:ctx.workspace,...(await listWorkspaceTeam(ctx.workspace.id))});
    }
    if(sub==='team') {
      const ctx=await requireWorkspaceContext('team:manage',wsHeader);
      return json({workspace:ctx.workspace,...(await listWorkspaceTeam(ctx.workspace.id))});
    }
    return json({activeWorkspaceId:actor.activeWorkspaceId,workspaces});
  }

  if(resource==='bookings') {
    const ctx=await requireWorkspaceContext('bookings:read',wsHeader);
    if(sub&&id==='qr') {
      return json(await listBookingQrForWorkspace(ctx.workspace.id,sub,ctx.actor.id));
    }
    if(sub&&id==='extend-preview') {
      const newEnd=query.get('newEnd')??'';
      return json(await previewBookingExtension(ctx.workspace.id,sub,newEnd,ctx.actor.id));
    }
    const allBookings=await list('booking');
    if(sub) {
      const found=allBookings.find(b=>b.key===sub);
      if(!bookingBelongsToWorkspace(found??null,ctx.workspace.id,ctx.actor.id)) {
        throw new Problem('Booking not found in active workspace.',404);
      }
      return json(found);
    }
    const filtered=allBookings.filter(b=>bookingBelongsToWorkspace(b,ctx.workspace.id,ctx.actor.id));
    return json({workspaceId:ctx.workspace.id,bookings:filtered});
  }

  if(resource==='receipts') {
    const ctx=await requireWorkspaceContext('bookings:read',wsHeader);
    if(sub) {
      return json(await getSingleWorkspaceReceipt(ctx.workspace.id,sub));
    }
    return json(await listWorkspaceReceipts(ctx.workspace.id,query.get('bookingKey')??undefined));
  }

  if(resource==='pickups') {
    const ctx=await requireWorkspaceContext('bookings:read',wsHeader);
    return json({workspaceId:ctx.workspace.id,pickups:await listWorkspacePickups(ctx.workspace.id)});
  }

  if(resource==='billing') {
    if(sub==='plans') {
      return json({plans:await listSubscriptionPlans(true)});
    }
    const ctx=await requireWorkspaceContext('billing:read',wsHeader);
    if(sub==='invoices'&&id) {
      return json(await getInvoiceDetail(ctx.workspace.id,id));
    }
    return json(await getWorkspaceCurrentCharges(ctx.workspace.id,query.get('periodKey')??undefined));
  }

  if(resource==='inventory') {
    if(sub==='template') {
      return new Response(CSV_TEMPLATE_TEXT,{
        status:200,
        headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="zyntek-inventory-template.csv"'},
      });
    }
    const ctx=await requireWorkspaceContext('inventory:read',wsHeader);
    if(sub==='export') {
      const csv=await exportWorkspaceInventoryCsv(ctx.workspace.id);
      const safeSlug=ctx.workspace.slug.replace(/[^a-z0-9-]/gi,'')||'workspace';
      return new Response(csv,{
        status:200,
        headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="inventory-${safeSlug}.csv"`},
      });
    }
    const [physical,expectedData]=await Promise.all([
      db.warehouseInventory.findMany({where:{workspaceId:ctx.workspace.id},orderBy:[{warehouse:'asc'},{position:'asc'}]}),
      listWorkspaceExpectedAndBatches(ctx.workspace.id),
    ]);
    return json({workspaceId:ctx.workspace.id,physical,...expectedData});
  }

  if(resource==='notifications') {
    const ctx=await requireWorkspaceContext('workspace:read',wsHeader);
    const [preferences,deliveries]=await Promise.all([
      getNotificationPreferences(ctx.workspace.id,ctx.actor.id),
      listWorkspaceNotifications(ctx.workspace.id),
    ]);
    return json({preferences,deliveries});
  }

  if(resource==='integrations') {
    const ctx=await requireWorkspaceContext('integrations:manage',wsHeader);
    const [keys,hooks]=await Promise.all([
      listWorkspaceApiKeys(ctx.workspace.id),
      listWorkspaceWebhooks(ctx.workspace.id),
    ]);
    return json({apiKeys:keys,...hooks});
  }

  if(resource==='receiving'&&sub==='lookup') {
    const actor=await requireUser();
    const refOrQr=query.get('ref')??'';
    return json(await lookupBookingForReceiving(actor,refOrQr));
  }

  if(resource==='inbox') {
    if(sub==='seller') {
      const ctx=await requireWorkspaceContext('workspace:read',wsHeader);
      return json({workspaceId:ctx.workspace.id,tasks:await listOpsTasksForWorkspace(ctx.workspace.id,query.get('all')==='1')});
    }
    const actor=await requireUser();
    if(!actor.role||actor.role==='customer'||actor.role==='seller') {
      throw new Problem('Staff operations access required.',403);
    }
    const [tasks,facilities,pickups]=await Promise.all([
      listOpsTasksForStaff(actor,{
        facility:query.get('facility')??undefined,
        status:query.get('status')??undefined,
        category:query.get('category')??undefined,
        assignedToMe:query.get('mine')==='1',
      }),
      listStaffFacilitiesForActor(actor),
      listWarehousePickupsForStaff(query.get('facility')??undefined),
    ]);
    return json({tasks,assignedFacilities:facilities,pickups});
  }

  if(resource==='admin') {
    await requireAdminSession('analytics');
    if(sub==='analytics')return json(await getAdminSaasAnalytics());
    if(sub==='plans')return json({plans:await listSubscriptionPlans(false)});
    if(sub==='rates')return json({policies:await listFacilityRatePolicies()});
    if(sub==='ownership-queue') {
      const bookings=await list('booking');
      const unowned=bookings.filter(b=>b.reconciliationRequired===true);
      const workspaces=await db.workspace.findMany({orderBy:{name:'asc'},select:{id:true,name:true,slug:true}});
      return json({unownedBookings:unowned,workspaces});
    }
    if(sub==='staff-access') {
      const [users,grants,warehouses]=await Promise.all([
        db.user.findMany({where:{role:{notIn:['customer','seller']}},select:{id:true,name:true,email:true,role:true}}),
        db.staffFacilityAccess.findMany(),
        list('warehouse'),
      ]);
      return json({staff:users,grants,warehouses:warehouses.map(w=>({key:w.key,title:w.title}))});
    }
  }

  throw new Problem('SaaS endpoint not found.',404);
}

export async function saasPost(req:Request,parts:string[],data:unknown) {
  const [resource,sub,id,tail]=parts;
  const query=new URL(req.url).searchParams;
  const wsHeader=req.headers.get('x-workspace-id')??query.get('workspaceId')??undefined;

  if(resource==='workspaces') {
    const actor=await requireUser();
    if(!sub) {
      const ws=await createWorkspace(actor,data);
      return json(ws,201);
    }
    if(sub==='switch') {
      const {workspaceId}=z.object({workspaceId:z.string().min(1)}).parse(data);
      return json(await switchActiveWorkspace(actor,workspaceId));
    }
    if(sub==='invites'&&id==='accept') {
      const {token}=z.object({token:z.string().min(6)}).parse(data);
      return json(await acceptWorkspaceInvite(actor,token));
    }
    if(sub==='invites'&&!id) {
      const ctx=await requireWorkspaceContext('team:manage',wsHeader);
      return json(await inviteWorkspaceMember(ctx.actor,ctx.workspace.id,data),201);
    }
    if(sub==='invites'&&id&&tail==='revoke') {
      const ctx=await requireWorkspaceContext('team:manage',wsHeader);
      return json(await revokeWorkspaceInvite(ctx.actor,ctx.workspace.id,id));
    }
    if(sub==='members'&&id&&tail==='role') {
      const ctx=await requireWorkspaceContext('team:manage',wsHeader);
      const {role}=(data as {role?:unknown})??{};
      return json(await updateWorkspaceMemberRole(ctx.actor,ctx.workspace.id,id,role));
    }
    if(sub==='members'&&id&&tail==='revoke') {
      const ctx=await requireWorkspaceContext('team:manage',wsHeader);
      return json(await revokeWorkspaceMember(ctx.actor,ctx.workspace.id,id));
    }
  }

  if(resource==='receiving') {
    const actor=await requireUser();
    if(sub==='confirm') {
      return json(await recordGoodsReceipt(actor,data),201);
    }
    if(sub==='receipts'&&id&&tail==='correct') {
      return json(await correctGoodsReceipt(actor,id,data));
    }
  }

  if(resource==='receipts'&&sub&&id==='respond') {
    const ctx=await requireWorkspaceContext('discrepancies:write',wsHeader);
    return json(await sellerRespondToReceipt(ctx.actor,ctx.workspace.id,sub,data));
  }

  if(resource==='inbox'&&sub==='tasks'&&id) {
    const actor=await requireUser();
    if(actor.role==='customer'||actor.role==='seller')throw new Problem('Staff access required.',403);
    return json(await mutateOpsTask(actor,id,data));
  }

  if(resource==='bookings'&&sub) {
    const ctx=await requireWorkspaceContext('bookings:write',wsHeader);
    if(id==='extend')return json(await commitBookingExtension(ctx.actor,ctx.workspace.id,sub,data));
    if(id==='reschedule')return json(await rescheduleBookingDropoff(ctx.actor,ctx.workspace.id,sub,data));
  }

  if(resource==='pickups') {
    if(!sub) {
      const ctx=await requireWorkspaceContext('pickups:write',wsHeader);
      return json(await createPickupRequest(ctx.actor,ctx.workspace.id,data),201);
    }
    if(sub&&id==='handover') {
      const actor=await requireUser();
      return json(await confirmPickupHandover(actor,sub,data));
    }
  }

  if(resource==='billing') {
    if(sub==='subscribe') {
      const ctx=await requireWorkspaceContext('billing:pay',wsHeader);
      return json(await assignWorkspaceSubscription(ctx.actor,ctx.workspace.id,data));
    }
    if(sub==='autodebit') {
      const ctx=await requireWorkspaceContext('billing:pay',wsHeader);
      return json(await configureWorkspaceAutoDebit(ctx.actor,ctx.workspace.id,data));
    }
    if(sub==='invoices'&&id==='generate') {
      const ctx=await requireWorkspaceContext('billing:read',wsHeader);
      const periodKey=(data as {periodKey?:string})?.periodKey??currentPeriodKey();
      return json(await generateWorkspaceInvoice(ctx.workspace.id,periodKey,ctx.actor));
    }
    if(sub==='invoices'&&id&&tail==='pay-order') {
      const ctx=await requireWorkspaceContext('billing:pay',wsHeader);
      return json(await createInvoiceRazorpayOrder(ctx.workspace.id,id,ctx.actor));
    }
    if(sub==='invoices'&&id&&tail==='verify') {
      const ctx=await requireWorkspaceContext('billing:pay',wsHeader);
      return json(await verifyInvoiceRazorpayPayment(ctx.workspace.id,data));
    }
  }

  if(resource==='notifications') {
    const ctx=await requireWorkspaceContext('notifications:manage',wsHeader);
    if(sub==='preferences')return json(await updateNotificationPreferences(ctx.workspace.id,ctx.actor.id,data));
    if(sub&&id==='read')return json(await markNotificationRead(ctx.workspace.id,sub));
    if(sub&&id==='retry')return json(await retryFailedNotification(ctx.workspace.id,sub));
  }

  if(resource==='inventory') {
    const ctx=await requireWorkspaceContext('inventory:write',wsHeader);
    if(sub==='csv-preview')return json(await previewInventoryCsv(ctx.workspace.id,data));
    if(sub==='csv-commit')return json(await commitInventoryCsv(ctx.actor,ctx.workspace.id,data),201);
  }

  if(resource==='integrations') {
    const ctx=await requireWorkspaceContext('integrations:manage',wsHeader);
    if(sub==='api-keys'&&!id)return json(await createWorkspaceApiKey(ctx.actor,ctx.workspace.id,data),201);
    if(sub==='api-keys'&&id&&tail==='revoke')return json(await revokeWorkspaceApiKey(ctx.actor,ctx.workspace.id,id));
    if(sub==='webhooks'&&!id)return json(await createWorkspaceWebhook(ctx.actor,ctx.workspace.id,data),201);
    if(sub==='webhooks'&&id&&tail==='toggle') {
      const activeState=Boolean((data as {active?:boolean})?.active);
      return json(await toggleWorkspaceWebhook(ctx.actor,ctx.workspace.id,id,activeState));
    }
    if(sub==='deliveries'&&id&&tail==='retry')return json(await retryWebhookDelivery(ctx.workspace.id,id));
  }

  if(resource==='admin') {
    if(sub==='plans') {
      const actor=await requireAdminSession('warehouse');
      return json(await upsertSubscriptionPlan(actor,data));
    }
    if(sub==='rates'&&id) {
      const actor=await requireAdminSession('warehouse');
      return json(await saveFacilityRatePolicy(actor,id,data));
    }
    if(sub==='invoices'&&id==='generate') {
      const actor=await requireAdminSession('payment');
      const input=z.object({workspaceId:z.string().min(1),periodKey:z.string().optional()}).parse(data);
      return json(await generateWorkspaceInvoice(input.workspaceId,input.periodKey??currentPeriodKey(),actor));
    }
    if(sub==='invoices'&&id&&tail==='adjust') {
      const actor=await requireAdminSession('payment');
      return json(await createInvoiceAdjustment(actor,id,data));
    }
    if(sub==='opening-balance') {
      const actor=await requireAdminSession('warehouse');
      return json(await adminRecordOpeningBalance(actor,data),201);
    }
    if(sub==='migrate-workspaces') {
      const actor=await requireAdminSession('warehouse');
      return json(await migrateExistingRecordsToWorkspaces(actor));
    }
    if(sub==='reconcile-owner') {
      const actor=await requireAdminSession('warehouse');
      const input=z.object({bookingKey:z.string().min(1),workspaceId:z.string().min(1)}).parse(data);
      return json(await adminReconcileUnownedBooking(actor,input.bookingKey,input.workspaceId));
    }
    if(sub==='staff-access') {
      const actor=await requireAdminSession('team');
      const input=z.object({userId:z.string().min(1),warehouse:z.string().min(1),allow:z.boolean()}).parse(data);
      await grantStaffFacilityAccess(actor,input.userId,input.warehouse,input.allow);
      return json({ok:true});
    }
  }

  throw new Problem('SaaS action not found.',404);
}
