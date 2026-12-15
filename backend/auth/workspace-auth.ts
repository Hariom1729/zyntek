import {randomBytes,randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import {z} from 'zod';
import {allowed,Problem,requireUser,sessionName} from './auth';
import {
  hashWorkspaceInviteToken,
  sessionTokenHashCandidates,
  workspaceInviteTokenCandidates,
} from '@backend/db/crypto';
import {db,get,list,save,transaction,type Row,type Store} from '@backend/db/db';
import {
  decryptSellerProfile,
  decryptWorkspacePii,
  encryptWorkspacePiiFields,
} from '@backend/db/pii';
import {isAdminRole} from '@shared/portal-shared';
import {
  hasWorkspacePermission,
  WORKSPACE_ROLES,
  type WorkspacePermission,
  type WorkspaceRole,
} from '@shared/saas-shared';

const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();

export type WorkspaceSummary={
  id:string;
  name:string;
  slug:string;
  gstin:string|null;
  billingEmail:string|null;
  timezone:string;
  status:string;
  role:WorkspaceRole;
  createdAt:string;
};

export async function ensurePersonalSellerWorkspace(userId:string,client:Store=db) {
  const existingMembership=await client.workspaceMember.findFirst({
    where:{userId,status:'ACTIVE'},
    include:{workspace:true},
    orderBy:{createdAt:'asc'},
  });
  if(existingMembership)return existingMembership;

  const account=await client.user.findUnique({
    where:{id:userId},
    include:{sellerProfile:true},
  });
  if(!account)throw new Problem('Account not found.',404);
  const decSeller=account.sellerProfile?decryptSellerProfile(account.sellerProfile):null;
  const name=decSeller?.businessName?.trim()||account.name||(account.email?account.email.split('@')[0]:'Seller');
  const baseSlug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,36)||'workspace';
  const slug=`${baseSlug}-${account.id.slice(0,6)}`;
  const existingWs=await client.workspace.findUnique({where:{slug}});
  let ws=existingWs;
  if(!ws) {
    const wsId=randomUUID();
    const encWs=encryptWorkspacePiiFields(wsId,{gstin:decSeller?.gstin??null,billingEmail:account.email});
    ws=await client.workspace.create({
      data:{
        id:wsId,
        name,
        slug,
        gstin:encWs.gstin??null,
        billingEmail:encWs.billingEmail??null,
        createdByUserId:account.id,
      },
    });
  }
  return client.workspaceMember.upsert({
    where:{workspaceId_userId:{workspaceId:ws.id,userId:account.id}},
    create:{workspaceId:ws.id,userId:account.id,role:'SELLER_OWNER',status:'ACTIVE'},
    update:{role:'SELLER_OWNER',status:'ACTIVE'},
    include:{workspace:true},
  });
}

export async function listUserWorkspaces(userId:string):Promise<WorkspaceSummary[]> {
  const memberships=await db.workspaceMember.findMany({
    where:{userId,status:'ACTIVE'},
    include:{workspace:true},
    orderBy:{createdAt:'asc'},
  });
  return memberships
    .filter(m=>m.workspace.status==='ACTIVE')
    .map(m=>{
      const ws=decryptWorkspacePii(m.workspace);
      return {
        id:ws.id,
        name:ws.name,
        slug:ws.slug,
        gstin:ws.gstin??null,
        billingEmail:ws.billingEmail??null,
        timezone:ws.timezone,
        status:ws.status,
        role:m.role as WorkspaceRole,
        createdAt:m.createdAt.toISOString(),
      };
    });
}

export async function resolveActiveWorkspace(
  actor:{id:string;role:string;activeWorkspaceId?:string|null},
  requestedWorkspaceId?:string|null,
) {
  const memberships=await db.workspaceMember.findMany({
    where:{userId:actor.id,status:'ACTIVE'},
    include:{workspace:true},
    orderBy:{createdAt:'asc'},
  });
  if(requestedWorkspaceId) {
    const match=memberships.find(m=>m.workspaceId===requestedWorkspaceId&&m.workspace.status==='ACTIVE');
    if(!match)throw new Problem('You do not have access to the requested workspace.',403);
    return match;
  }
  if(actor.activeWorkspaceId) {
    const activeMatch=memberships.find(m=>m.workspaceId===actor.activeWorkspaceId&&m.workspace.status==='ACTIVE');
    if(activeMatch)return activeMatch;
  }
  if(memberships.length) {
    const firstActive=memberships.find(m=>m.workspace.status==='ACTIVE');
    if(firstActive)return firstActive;
  }
  return ensurePersonalSellerWorkspace(actor.id);
}

export async function requireWorkspaceContext(
  permission?:WorkspacePermission,
  requestedWorkspaceId?:string|null,
) {
  const actor=await requireUser();
  const membership=await resolveActiveWorkspace(actor,requestedWorkspaceId);
  if(permission&&!hasWorkspacePermission(membership.role,permission)) {
    throw new Problem(`Workspace role ${membership.role} lacks "${permission}" permission.`,403);
  }
  return {
    actor,
    workspace:decryptWorkspacePii(membership.workspace),
    membership,
    workspaceRole:membership.role as WorkspaceRole,
  };
}

export async function switchActiveWorkspace(actor:{id:string},workspaceId:string) {
  const membership=await db.workspaceMember.findUnique({
    where:{workspaceId_userId:{workspaceId,userId:actor.id}},
    include:{workspace:true},
  });
  if(!membership||membership.status!=='ACTIVE'||membership.workspace.status!=='ACTIVE') {
    throw new Problem('You are not an active member of this workspace.',403);
  }
  const token=(await cookies()).get(sessionName)?.value;
  if(token&&/^[a-f0-9]{64}$/.test(token)) {
    await db.session.updateMany({
      where:{tokenHash:{in:sessionTokenHashCandidates(token)},userId:actor.id},
      data:{activeWorkspaceId:workspaceId},
    });
  }
  const decWs=decryptWorkspacePii(membership.workspace);
  return {
    activeWorkspaceId:workspaceId,
    workspace:{
      id:decWs.id,
      name:decWs.name,
      slug:decWs.slug,
      role:membership.role as WorkspaceRole,
      gstin:decWs.gstin??null,
      timezone:decWs.timezone,
    },
  };
}

export async function createWorkspace(actor:{id:string;email:string},raw:unknown) {
  const input=z.object({
    name:z.string().trim().min(2).max(120),
    gstin:z.string().trim().toUpperCase().max(20).optional(),
    billingEmail:z.email().max(180).optional(),
    timezone:z.string().trim().min(2).max(60).default('Asia/Kolkata'),
  }).parse(raw);
  const slugBase=input.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,36)||'company';
  const slug=`${slugBase}-${randomBytes(3).toString('hex')}`;
  const created=await transaction(async client=>{
    const wsId=randomUUID();
    const encWs=encryptWorkspacePiiFields(wsId,{
      gstin:input.gstin||null,
      billingEmail:input.billingEmail||actor.email,
    });
    const ws=await client.workspace.create({
      data:{
        id:wsId,
        name:input.name,
        slug,
        gstin:encWs.gstin??null,
        billingEmail:encWs.billingEmail??null,
        timezone:input.timezone,
        createdByUserId:actor.id,
      },
    });
    await client.workspaceMember.create({
      data:{
        workspaceId:ws.id,
        userId:actor.id,
        role:'SELLER_OWNER',
        status:'ACTIVE',
      },
    });
    const acct=await client.user.findUnique({where:{id:actor.id},select:{role:true}});
    if(acct&&acct.role==='customer') {
      await client.user.update({where:{id:actor.id},data:{role:'seller'}});
    }
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:'create workspace',
      target:'workspace',
      reference:ws.id,
      name:ws.name,
    },actor.id);
    return ws;
  });
  await switchActiveWorkspace(actor,created.id).catch(()=>{});
  return decryptWorkspacePii(created);
}

export async function listWorkspaceTeam(workspaceId:string) {
  const [members,invites]=await Promise.all([
    db.workspaceMember.findMany({where:{workspaceId},orderBy:{createdAt:'asc'}}),
    db.workspaceInvite.findMany({where:{workspaceId},orderBy:{createdAt:'desc'}}),
  ]);
  const userIds=[...new Set(members.map(m=>m.userId))];
  const users=userIds.length
    ?await db.user.findMany({where:{id:{in:userIds}},select:{id:true,name:true,email:true}})
    :[];
  const userMap=new Map(users.map(u=>[u.id,u]));
  const now=new Date();
  return {
    members:members.map(m=>{
      const u=userMap.get(m.userId);
      return {
        id:m.id,
        workspaceId:m.workspaceId,
        userId:m.userId,
        name:u?.name??'Member',
        email:u?.email??'—',
        role:m.role as WorkspaceRole,
        status:m.status,
        createdAt:m.createdAt.toISOString(),
      };
    }),
    invites:invites.map(inv=>({
      id:inv.id,
      workspaceId:inv.workspaceId,
      email:inv.email,
      role:inv.role as WorkspaceRole,
      status:inv.status==='PENDING'&&inv.expiresAt<=now?'EXPIRED':inv.status,
      expiresAt:inv.expiresAt.toISOString(),
      acceptedAt:inv.acceptedAt?inv.acceptedAt.toISOString():null,
      createdAt:inv.createdAt.toISOString(),
    })),
  };
}

export async function inviteWorkspaceMember(
  actor:{id:string;email:string},
  workspaceId:string,
  raw:unknown,
) {
  const input=z.object({
    email:z.email().max(180),
    role:z.enum(WORKSPACE_ROLES),
    expiresHours:z.number().int().min(1).max(720).default(72),
  }).parse(raw);
  const targetEmail=input.email.toLowerCase();
  const rawToken='ZINV_'+randomBytes(24).toString('hex');
  const tokenHash=hashWorkspaceInviteToken(rawToken);
  const expiresAt=new Date(Date.now()+input.expiresHours*3600_000);
  const invite=await transaction(async client=>{
    const existingUser=await client.user.findUnique({where:{email:targetEmail},select:{id:true}});
    if(existingUser) {
      const existingMember=await client.workspaceMember.findUnique({
        where:{workspaceId_userId:{workspaceId,userId:existingUser.id}},
      });
      if(existingMember&&existingMember.status==='ACTIVE') {
        throw new Problem('This user is already an active member of the workspace.',409);
      }
    }
    const created=await client.workspaceInvite.create({
      data:{
        workspaceId,
        email:targetEmail,
        role:input.role,
        tokenHash,
        status:'PENDING',
        invitedByUserId:actor.id,
        expiresAt,
      },
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:'invite workspace member',
      target:'workspace_invite',
      reference:workspaceId,
      inviteId:created.id,
      invitedEmail:targetEmail,
      role:input.role,
    },actor.id);
    return created;
  });
  return {
    id:invite.id,
    workspaceId:invite.workspaceId,
    email:invite.email,
    role:invite.role,
    status:invite.status,
    expiresAt:invite.expiresAt.toISOString(),
    inviteToken:rawToken,
  };
}

export async function acceptWorkspaceInvite(actor:{id:string;email:string},rawToken:string) {
  const candidates=workspaceInviteTokenCandidates(rawToken.trim());
  const result=await transaction(async client=>{
    const invite=await client.workspaceInvite.findFirst({
      where:{tokenHash:{in:candidates}},
      include:{workspace:true},
    });
    if(!invite)throw new Problem('Invitation not found.',404);
    if(invite.status==='REVOKED')throw new Problem('This invitation was revoked.',403);
    if(invite.status==='ACCEPTED')throw new Problem('This invitation has already been accepted.',409);
    if(invite.expiresAt<=new Date()) {
      await client.workspaceInvite.update({where:{id:invite.id},data:{status:'EXPIRED'}});
      throw new Problem('This invitation has expired.',410);
    }
    if(invite.email.toLowerCase()!==actor.email.toLowerCase()) {
      throw new Problem(`Sign in with ${invite.email} to accept this invitation.`,403);
    }
    await client.workspaceMember.upsert({
      where:{workspaceId_userId:{workspaceId:invite.workspaceId,userId:actor.id}},
      create:{workspaceId:invite.workspaceId,userId:actor.id,role:invite.role,status:'ACTIVE'},
      update:{role:invite.role,status:'ACTIVE'},
    });
    const acct=await client.user.findUnique({where:{id:actor.id},select:{role:true}});
    if(acct&&acct.role==='customer') {
      await client.user.update({where:{id:actor.id},data:{role:'seller'}});
    }
    await client.workspaceInvite.update({
      where:{id:invite.id},
      data:{status:'ACCEPTED',acceptedAt:new Date()},
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:'accept workspace invite',
      target:'workspace_invite',
      reference:invite.workspaceId,
      inviteId:invite.id,
      role:invite.role,
    },actor.id);
    return {workspace:invite.workspace,role:invite.role as WorkspaceRole};
  });
  await switchActiveWorkspace(actor,result.workspace.id).catch(()=>{});
  return result;
}

export async function revokeWorkspaceInvite(actor:{id:string;email:string},workspaceId:string,inviteId:string) {
  return transaction(async client=>{
    const invite=await client.workspaceInvite.findFirst({where:{id:inviteId,workspaceId}});
    if(!invite)throw new Problem('Invitation not found.',404);
    const updated=await client.workspaceInvite.update({where:{id:invite.id},data:{status:'REVOKED'}});
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'revoke workspace invite',target:'workspace_invite',reference:workspaceId,inviteId,
    },actor.id);
    return updated;
  });
}

export async function updateWorkspaceMemberRole(
  actor:{id:string;email:string},
  workspaceId:string,
  memberUserId:string,
  rawRole:unknown,
) {
  const role=z.enum(WORKSPACE_ROLES).parse(rawRole);
  return transaction(async client=>{
    const existing=await client.workspaceMember.findUnique({
      where:{workspaceId_userId:{workspaceId,userId:memberUserId}},
    });
    if(!existing||existing.status!=='ACTIVE')throw new Problem('Workspace member not found.',404);
    if(existing.role==='SELLER_OWNER'&&role!=='SELLER_OWNER') {
      const ownerCount=await client.workspaceMember.count({
        where:{workspaceId,role:'SELLER_OWNER',status:'ACTIVE'},
      });
      if(ownerCount<=1)throw new Problem('Every workspace must keep at least one active Seller Owner.',409);
    }
    const updated=await client.workspaceMember.update({
      where:{id:existing.id},
      data:{role},
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'update member role',target:'workspace_member',
      reference:workspaceId,memberUserId,before:existing.role,after:role,
    },actor.id);
    return updated;
  });
}

export async function revokeWorkspaceMember(
  actor:{id:string;email:string},
  workspaceId:string,
  memberUserId:string,
) {
  return transaction(async client=>{
    const existing=await client.workspaceMember.findUnique({
      where:{workspaceId_userId:{workspaceId,userId:memberUserId}},
    });
    if(!existing)throw new Problem('Workspace member not found.',404);
    if(existing.role==='SELLER_OWNER'&&existing.status==='ACTIVE') {
      const ownerCount=await client.workspaceMember.count({
        where:{workspaceId,role:'SELLER_OWNER',status:'ACTIVE'},
      });
      if(ownerCount<=1)throw new Problem('Cannot revoke the last Seller Owner of a workspace.',409);
    }
    const updated=await client.workspaceMember.update({
      where:{id:existing.id},
      data:{status:'REVOKED'},
    });
    await client.session.updateMany({
      where:{userId:memberUserId,activeWorkspaceId:workspaceId},
      data:{activeWorkspaceId:null},
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'revoke workspace member',target:'workspace_member',
      reference:workspaceId,memberUserId,
    },actor.id);
    return updated;
  });
}

export async function hasStaffFacilityAccess(userId:string,role:string,warehouse:string):Promise<boolean> {
  if(role==='super-admin'||role==='operations-manager')return true;
  if(!isAdminRole(role))return false;
  if(!(await allowed(role,'warehouse'))&&!(await allowed(role,'booking')))return false;
  const grant=await db.staffFacilityAccess.findUnique({
    where:{userId_warehouse:{userId,warehouse}},
  });
  return Boolean(grant);
}

export async function requireStaffFacilityAccess(
  actor:{id:string;role:string;email?:string},
  warehouse?:string,
) {
  if(!isAdminRole(actor.role))throw new Problem('Warehouse staff sign-in required.',403);
  if(!(await allowed(actor.role,'warehouse'))&&!(await allowed(actor.role,'booking'))) {
    throw new Problem('You do not have warehouse operations permission.',403);
  }
  if(!warehouse)return true;
  if(actor.role==='super-admin'||actor.role==='operations-manager')return true;
  const grant=await db.staffFacilityAccess.findUnique({
    where:{userId_warehouse:{userId:actor.id,warehouse}},
  });
  if(!grant)throw new Problem(`You do not have facility access for "${warehouse}".`,403);
  return true;
}

export async function grantStaffFacilityAccess(
  adminActor:{id:string;email:string},
  targetUserId:string,
  warehouse:string,
  allow:boolean,
) {
  return transaction(async client=>{
    if(allow) {
      await client.staffFacilityAccess.upsert({
        where:{userId_warehouse:{userId:targetUserId,warehouse}},
        create:{userId:targetUserId,warehouse},
        update:{},
      });
    } else {
      await client.staffFacilityAccess.deleteMany({where:{userId:targetUserId,warehouse}});
    }
    await save(client,'audit',ref('ZA'),{
      actor:adminActor.email,actorId:adminActor.id,action:allow?'grant facility access':'revoke facility access',
      target:'staff_facility_access',reference:warehouse,targetUserId,
    },adminActor.id);
  });
}

export async function listStaffFacilitiesForActor(actor:{id:string;role:string}):Promise<string[]|null> {
  if(actor.role==='super-admin'||actor.role==='operations-manager')return null; // global
  const rows=await db.staffFacilityAccess.findMany({where:{userId:actor.id}});
  return rows.map(r=>r.warehouse);
}

export function bookingBelongsToWorkspace(booking:Row|null,workspaceId:string,legacyOwnerId?:string):boolean {
  if(!booking||booking.reconciliationRequired===true)return false;
  if(booking.workspaceId)return booking.workspaceId===workspaceId;
  return Boolean(legacyOwnerId&&booking.ownerId===legacyOwnerId);
}

/**
 * Backfills existing bookings, WarehouseInventory, StorageAllocation, WarehouseSpaceHold, and payments
 * into each owner's Workspace without changing totals. Records with missing/ambiguous ownership are
 * flagged `reconciliationRequired = true` and given an OpsTask for admin resolution.
 */
export async function migrateExistingRecordsToWorkspaces(actor:{id:string;email:string}) {
  const ownerWorkspaceCache=new Map<string,string>();
  let migratedBookings=0,migratedPayments=0,flaggedRecords=0;

  async function resolveOwnerWorkspace(ownerId:string,client:Store):Promise<string|null> {
    if(ownerWorkspaceCache.has(ownerId))return ownerWorkspaceCache.get(ownerId)!;
    const usr=await client.user.findUnique({where:{id:ownerId},select:{id:true}});
    if(!usr)return null;
    const mem=await ensurePersonalSellerWorkspace(ownerId,client);
    ownerWorkspaceCache.set(ownerId,mem.workspaceId);
    return mem.workspaceId;
  }

  return transaction(async client=>{
    const [bookings,payments,holds,allocs,inv]=await Promise.all([
      list('booking',client),
      list('payment',client),
      client.warehouseSpaceHold.findMany({where:{workspaceId:null,reconciliationRequired:false}}),
      client.storageAllocation.findMany({where:{workspaceId:null,reconciliationRequired:false}}),
      client.warehouseInventory.findMany({where:{workspaceId:null,reconciliationRequired:false}}),
    ]);

    for(const b of bookings) {
      if(b.workspaceId||b.reconciliationRequired)continue;
      const wsId=b.ownerId?await resolveOwnerWorkspace(b.ownerId,client):null;
      if(wsId) {
        await save(client,'booking',b.key,{...b,workspaceId:wsId},b.ownerId);
        migratedBookings++;
      } else {
        await save(client,'booking',b.key,{...b,reconciliationRequired:true},b.ownerId);
        await client.opsTask.upsert({
          where:{dedupeKey:`ownership:booking:${b.key}`},
          create:{
            dedupeKey:`ownership:booking:${b.key}`,
            facility:b.facility||'unassigned',
            bookingKey:b.key,
            category:'OWNERSHIP_RECONCILIATION',
            title:`Assign owner workspace for booking ${b.key}`,
            issue:'Legacy booking has no identifiable owner account.',
            dueAt:new Date(),
            status:'OPEN',
            nextActionLabel:'Reconcile ownership',
            nextActionHref:'/admin/plans',
          },
          update:{},
        });
        flaggedRecords++;
      }
    }

    for(const p of payments) {
      if(p.workspaceId||p.reconciliationRequired)continue;
      const wsId=p.ownerId?await resolveOwnerWorkspace(p.ownerId,client):null;
      if(wsId) {
        await save(client,'payment',p.key,{...p,workspaceId:wsId},p.ownerId);
        migratedPayments++;
      } else {
        await save(client,'payment',p.key,{...p,reconciliationRequired:true},p.ownerId);
        flaggedRecords++;
      }
    }

    for(const h of holds) {
      const wsId=h.ownerId?await resolveOwnerWorkspace(h.ownerId,client):null;
      await client.warehouseSpaceHold.update({
        where:{id:h.id},
        data:wsId?{workspaceId:wsId}:{reconciliationRequired:true},
      });
    }
    for(const a of allocs) {
      const wsId=a.ownerId?await resolveOwnerWorkspace(a.ownerId,client):null;
      await client.storageAllocation.update({
        where:{id:a.id},
        data:wsId?{workspaceId:wsId}:{reconciliationRequired:true},
      });
    }
    for(const item of inv) {
      const wsId=item.ownerId?await resolveOwnerWorkspace(item.ownerId,client):null;
      await client.warehouseInventory.update({
        where:{id:item.id},
        data:wsId?{workspaceId:wsId}:{reconciliationRequired:true},
      });
      if(!wsId)flaggedRecords++;
    }

    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'migrate records to workspaces',target:'workspace',
      migratedBookings,migratedPayments,flaggedRecords,
    },actor.id);
    return {migratedBookings,migratedPayments,flaggedRecords};
  });
}

export async function adminReconcileUnownedBooking(
  adminActor:{id:string;email:string},
  bookingKey:string,
  workspaceId:string,
) {
  return transaction(async client=>{
    const [booking,ws]=await Promise.all([
      get('booking',bookingKey,client),
      client.workspace.findUnique({where:{id:workspaceId}}),
    ]);
    if(!booking)throw new Problem('Booking not found.',404);
    if(!ws)throw new Problem('Target workspace not found.',404);
    await save(client,'booking',bookingKey,{
      ...booking,
      workspaceId:ws.id,
      reconciliationRequired:false,
    },booking.ownerId??ws.createdByUserId);
    await client.storageAllocation.updateMany({
      where:{bookingKey},
      data:{workspaceId:ws.id,reconciliationRequired:false},
    });
    await client.warehouseInventory.updateMany({
      where:{bookingKey},
      data:{workspaceId:ws.id,reconciliationRequired:false},
    });
    await client.opsTask.updateMany({
      where:{dedupeKey:`ownership:booking:${bookingKey}`},
      data:{
        status:'RESOLVED',
        workspaceId:ws.id,
        resolutionNote:`Assigned to workspace ${ws.name} by ${adminActor.email}`,
        resolvedAt:new Date(),
        resolvedByUserId:adminActor.id,
      },
    });
    await save(client,'audit',ref('ZA'),{
      actor:adminActor.email,actorId:adminActor.id,action:'reconcile booking ownership',
      target:'booking',reference:bookingKey,workspaceId:ws.id,
    },adminActor.id);
    return {ok:true,bookingKey,workspaceId:ws.id};
  });
}
