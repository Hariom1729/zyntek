import {randomUUID} from 'node:crypto';
import type {SellerProfile} from '@prisma/client';
import {z} from 'zod';
import {schemas} from './admin';
import {Problem} from '@backend/auth/auth';
import {ref as commerceRef} from '@backend/commerce/commerce';
import {active,db,get,list,save,transaction,type RecordData,type Row} from '@backend/db/db';
import {isCloudProduction} from '@backend/ops/env';
import {buildBookingGatePass} from '@backend/warehouse/gate-pass';
import {listAsns,listDispatchRequests,listDockAppointments} from '@backend/warehouse/logistics';
import {getLogisticsOverview} from '@backend/warehouse/marketplace-sync';
import {isMediaAsset,mediaVisual} from '@backend/ops/media';
import {
  listUserBookingsNormalized,
  listUserOrdersNormalized,
  listUserPaymentsNormalized,
  syncOrderRecord,
  syncWarehouseBookingRecord,
  writeAuditLog,
} from '@backend/commerce/normalized-commerce';
import {notifySellerKycReviewed} from '@backend/ops/notifications';
import {revalidateStorefront} from '@backend/api/revalidate';
import {
  crmCustomerLookupWhere,
  decryptCrmCustomer,
  decryptCustomerAddress,
  decryptSellerProfile,
  decryptUserPhone,
  encryptCrmCustomerFields,
  encryptSellerProfileFields,
} from '@backend/db/pii';
import {
  BUSINESS_TYPES,
  GSTIN_REGEX,
  PAN_REGEX,
  SELLER_MARKETPLACES,
  isAdminRole,
  isSellerRole,
  type SellerDocumentMeta,
  type SellerProfileDto,
  type SellerVerificationStatus,
} from '@shared/portal-shared';
import {computeGstBreakdown} from '@backend/commerce/receipt-pdf';
import {indiaDate} from '@shared/space-shared';
import {isSafeNavigationHref,maskPan} from '@shared/url-safety';

const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
type Actor={id:string;email:string;name?:string;role:string};

export function serializeSellerProfile(rawRow:SellerProfile|null):SellerProfileDto|null {
  if(!rawRow)return null;
  const row=decryptSellerProfile(rawRow);
  const marketplaces=Array.isArray(row.marketplaces)?row.marketplaces.map(String):[];
  const documents=Array.isArray(row.documents)?(row.documents as unknown as SellerDocumentMeta[]):[];
  return {
    id:row.id,
    userId:row.userId,
    businessName:row.businessName,
    gstin:row.gstin,
    panMasked:maskPan(row.pan),
    businessType:row.businessType,
    registeredAddress:row.registeredAddress,
    marketplaces,
    warehouseCity:row.warehouseCity,
    verificationStatus:row.verificationStatus as SellerVerificationStatus,
    verificationNotes:row.verificationNotes,
    verifiedByUserId:row.verifiedByUserId,
    verifiedAt:row.verifiedAt?row.verifiedAt.toISOString():null,
    documents,
    createdAt:row.createdAt.toISOString(),
    updatedAt:row.updatedAt.toISOString(),
  };
}

export async function getCustomerPortalData(userId:string) {
  const account=await db.user.findUnique({
    where:{id:userId},
    include:{sellerProfile:true},
  });
  if(!account)throw new Problem('Account not found.',404);
  const [profile,orders,payments,leads,tickets,bookings,crmCustomer]=await Promise.all([
    get('profile',userId),
    listUserOrdersNormalized(userId),
    listUserPaymentsNormalized(userId),
    list('lead',db,userId),
    list('ticket',db,userId),
    listUserBookingsNormalized(userId),
    db.crmCustomer.findFirst({
      where:crmCustomerLookupWhere({userId,email:account.email}),
      include:{addresses:true},
    }),
  ]);
  const paymentByRef=new Map(payments.map(p=>[p.reference,p]));
  const enrichedOrders=orders.map(o=>{
    const pay=paymentByRef.get(o.key);
    return {
      key:o.key,
      status:String(o.status??'placed'),
      total:o.total!=null?Number(o.total):undefined,
      amount:o.amount!=null?Number(o.amount):undefined,
      createdAt:o.createdAt,
      paidAt:o.paidAt?String(o.paidAt):undefined,
      paymentId:(pay?.razorpayPaymentId??o.paymentId) as string|undefined,
      receipt:(pay?.receipt??o.receipt) as string|undefined,
      paymentVerified:Boolean(o.paymentVerified||pay?.status==='captured'||o.paidAt),
      invoiceNumber:(pay?.invoice?.number??o.invoiceNumber) as string|undefined,
      items:Array.isArray(o.items)?o.items:undefined,
    };
  });
  const enrichedPayments=payments.map((p:Row)=>({
    key:p.key,
    receipt:String(p.receipt??p.key),
    reference:String(p.reference??''),
    amount:Number(p.amount??0),
    refunded:Number(p.refunded??0),
    status:String(p.status??'captured'),
    paidAt:String(p.paidAt??p.createdAt),
    invoice:(p.invoice??{}) as Record<string,any>,
  }));
  const enrichedLeads=leads.map((l:Row)=>({
    key:l.key,
    status:String(l.status??'new'),
    service:l.service?String(l.service):undefined,
    message:l.message?String(l.message):undefined,
    contact:l.contact?String(l.contact):undefined,
    createdAt:l.createdAt,
  }));
  const enrichedTickets=tickets.map((t:Row)=>({
    key:t.key,
    title:String(t.title??'Support request'),
    status:String(t.status??'open'),
    description:t.description?String(t.description):undefined,
    reply:t.reply?String(t.reply):undefined,
    reference:t.reference?String(t.reference):undefined,
    createdAt:t.createdAt,
    thread:Array.isArray(t.thread)?t.thread:undefined,
  }));
  const enrichedBookings=bookings.map((b:Row)=>{
    const confirmed=b.mapped&&['confirmed','rescheduled','active'].includes(b.status);
    const gp=confirmed?buildBookingGatePass(b):null;
    return {
      ...b,
      key:b.key,
      kind:b.kind,
      ownerId:b.ownerId,
      createdAt:b.createdAt,
      updatedAt:b.updatedAt,
      facilityName:b.facilityName?String(b.facilityName):undefined,
      status:String(b.status??'pending'),
      start:String(b.start??''),
      end:String(b.end??''),
      quantity:b.quantity!=null?Number(b.quantity):0,
      received:b.received!=null?Number(b.received):0,
      balance:b.balance!=null?Number(b.balance):0,
      total:b.total!=null?Number(b.total):undefined,
      amount:b.amount!=null?Number(b.amount):undefined,
      receipt:b.receipt?String(b.receipt):undefined,
      receivingAddress:b.receivingAddress?String(b.receivingAddress):undefined,
      positionCodes:Array.isArray(b.positionCodes)?b.positionCodes.map(String):undefined,
      razorpayPaymentId:b.razorpayPaymentId?String(b.razorpayPaymentId):undefined,
      mapped:Boolean(b.mapped),
      gatePass:gp?{...gp.payload,token:gp.token}:undefined,
    };
  });

  const decryptedPhone=decryptUserPhone(account);
  return {
    user:{
      id:account.id,
      name:account.name,
      email:account.email??decryptedPhone??'',
      role:account.role,
      emailVerifiedAt:account.emailVerifiedAt?account.emailVerifiedAt.toISOString():null,
      phoneVerifiedAt:account.phoneVerifiedAt?account.phoneVerifiedAt.toISOString():null,
    },
    profile,
    addresses:(crmCustomer?.addresses??[]).map(rawA=>{
      const a=decryptCustomerAddress(rawA);
      return {
        id:a.id,
        address:a.address,
        city:a.city,
        state:a.state,
        pincode:a.pincode,
        isPrimary:a.isPrimary,
      };
    }),
    orders:enrichedOrders,
    payments:enrichedPayments,
    leads:enrichedLeads,
    tickets:enrichedTickets,
    bookings:enrichedBookings,
    sellerProfile:serializeSellerProfile(account.sellerProfile),
  };
}

const ticketCreateSchema=z.object({
  title:z.string().trim().min(3).max(160),
  description:z.string().trim().min(5).max(2000),
  reference:z.string().trim().max(80).optional(),
});

export async function createCustomerTicket(actor:Actor,raw:unknown) {
  const input=ticketCreateSchema.parse(raw);
  const key=ref('ZT');
  return save(db,'ticket',key,{
    title:input.title,
    description:input.description,
    reference:input.reference,
    status:'open',
    thread:[{author:actor.name||actor.email,role:actor.role,text:input.description,at:new Date().toISOString()}],
  },actor.id);
}

export async function replyCustomerTicket(actor:Actor,key:string,raw:unknown) {
  const input=z.object({message:z.string().trim().min(2).max(1500)}).parse(raw);
  const ticket=await get('ticket',key);
  if(!ticket||(!isAdminRole(actor.role)&&ticket.ownerId!==actor.id))throw new Problem('Support ticket not found.',404);
  const thread=Array.isArray(ticket.thread)?ticket.thread:[];
  const at=new Date().toISOString();
  return save(db,'ticket',key,{
    ...ticket,
    thread:[...thread,{author:actor.name||actor.email,role:actor.role,text:input.message,at}],
  },ticket.ownerId);
}

export async function verifyCustomerContact(actor:Actor,raw:unknown) {
  if(isCloudProduction()) {
    throw new Problem('Verify your email or phone using the 6-digit OTP verification flow.',403);
  }
  const {field}=z.object({field:z.enum(['email','phone'])}).parse(raw);
  const now=new Date();
  const updated=await db.user.update({
    where:{id:actor.id},
    data:field==='email'?{emailVerifiedAt:now}:{phoneVerifiedAt:now},
  });
  return {
    emailVerifiedAt:updated.emailVerifiedAt?updated.emailVerifiedAt.toISOString():null,
    phoneVerifiedAt:updated.phoneVerifiedAt?updated.phoneVerifiedAt.toISOString():null,
  };
}

export const sellerKycSchema=z.object({
  businessName:z.string().trim().min(2).max(160),
  gstin:z.string().trim().toUpperCase().optional().transform(v=>v||undefined).refine(v=>!v||GSTIN_REGEX.test(v),'Enter a valid 15-character Indian GSTIN.'),
  pan:z.string().trim().toUpperCase().optional().transform(v=>v||undefined).refine(v=>!v||PAN_REGEX.test(v),'Enter a valid 10-character PAN.'),
  businessType:z.enum(BUSINESS_TYPES).default('Proprietorship'),
  registeredAddress:z.string().trim().min(5).max(500).optional(),
  marketplaces:z.array(z.enum(SELLER_MARKETPLACES)).max(10).default([]),
  warehouseCity:z.string().trim().max(80).optional(),
  documents:z.array(z.object({
    key:z.string().trim().min(1).max(120),
    name:z.string().trim().min(1).max(200),
    url:z.string().trim().min(1).max(400).refine(
      v=>/^\/api\/document\/[a-zA-Z0-9_-]{4,120}$/.test(v)||(/^https:\/\//i.test(v)&&isSafeNavigationHref(v,{allowHttp:false,allowMailTel:false})),
      'Document URL must be a valid uploaded document path or clean HTTPS URL.',
    ),
    uploadedAt:z.string().trim().max(60),
  })).max(10).optional(),
});

async function upsertSellerCrmLink(user:{id:string;email:string;name:string},kyc:{businessName:string;gstin?:string;registeredAddress?:string;customerType:string}) {
  const existing=await db.crmCustomer.findFirst({where:crmCustomerLookupWhere({userId:user.id,email:user.email})});
  if(existing){
    const encGst=kyc.gstin?encryptCrmCustomerFields(existing.id,{gst:kyc.gstin}):{};
    await db.crmCustomer.update({
      where:{id:existing.id},
      data:{
        userId:user.id,
        company:kyc.businessName,
        ...(kyc.gstin?{gst:encGst.gst,gstHash:encGst.gstHash}:{}),
        customerType:kyc.customerType,
      },
    });
  }else{
    const customerId=randomUUID();
    const encCust=encryptCrmCustomerFields(customerId,{
      email:user.email.toLowerCase(),
      phone:'pending-'+user.id.slice(0,8),
      gst:kyc.gstin??null,
    });
    await db.crmCustomer.create({
      data:{
        id:customerId,
        userId:user.id,
        name:user.name,
        email:encCust.email!,
        emailHash:encCust.emailHash,
        phone:encCust.phone!,
        phoneHash:encCust.phoneHash,
        company:kyc.businessName,
        gst:encCust.gst??null,
        gstHash:encCust.gstHash??null,
        customerType:kyc.customerType,
        leadStatus:'qualified',
      },
    }).catch(()=>{});
  }
}

export async function applyForSellerAccount(actor:Actor,raw:unknown) {
  const input=sellerKycSchema.parse(raw);
  return transaction(async client=>{
    const account=await client.user.findUnique({where:{id:actor.id}});
    if(!account)throw new Problem('Account not found.',404);
    const nextRole=isAdminRole(account.role)?account.role:'seller';
    if(nextRole!==account.role){
      await client.user.update({where:{id:actor.id},data:{role:nextRole}});
    }
    const rawExistingProfile=await client.sellerProfile.findUnique({where:{userId:actor.id}});
    const existingProfile=rawExistingProfile?decryptSellerProfile(rawExistingProfile):null;
    const profileId=rawExistingProfile?.id??randomUUID();
    const encCreate=encryptSellerProfileFields(profileId,{
      gstin:input.gstin??null,
      pan:input.pan??null,
      registeredAddress:input.registeredAddress??null,
    });
    const encUpdate=encryptSellerProfileFields(profileId,{
      gstin:input.gstin??existingProfile?.gstin??null,
      pan:input.pan??existingProfile?.pan??null,
      registeredAddress:input.registeredAddress??existingProfile?.registeredAddress??null,
    });
    const profile=await client.sellerProfile.upsert({
      where:{userId:actor.id},
      create:{
        id:profileId,
        userId:actor.id,
        businessName:input.businessName,
        gstin:encCreate.gstin??null,
        gstinHash:encCreate.gstinHash??null,
        pan:encCreate.pan??null,
        panHash:encCreate.panHash??null,
        businessType:input.businessType,
        registeredAddress:encCreate.registeredAddress??null,
        marketplaces:input.marketplaces,
        warehouseCity:input.warehouseCity??null,
        verificationStatus:'PENDING_REVIEW',
        documents:input.documents??[],
      },
      update:{
        businessName:input.businessName,
        gstin:encUpdate.gstin??null,
        gstinHash:encUpdate.gstinHash??null,
        pan:encUpdate.pan??null,
        panHash:encUpdate.panHash??null,
        businessType:input.businessType,
        registeredAddress:encUpdate.registeredAddress??null,
        marketplaces:input.marketplaces,
        warehouseCity:input.warehouseCity??existingProfile?.warehouseCity??null,
        verificationStatus:existingProfile?.verificationStatus==='VERIFIED'?'VERIFIED':'PENDING_REVIEW',
        verificationNotes:existingProfile?.verificationStatus==='VERIFIED'?existingProfile.verificationNotes:null,
        ...(input.documents?{documents:input.documents}:{}),
      },
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:'seller onboarding applied',
      target:'seller_profile',
      reference:actor.id,
      businessName:input.businessName,
    },actor.id);
    const decryptedAccountPhone=decryptUserPhone(account);
    await upsertSellerCrmLink({id:account.id,email:account.email??decryptedAccountPhone??`${account.id}@phone.zyntek.local`,name:account.name},{businessName:input.businessName,gstin:input.gstin,customerType:'seller'});
    return {role:nextRole,home:'/seller',sellerProfile:serializeSellerProfile(profile)};
  });
}

export async function submitSellerKyc(actor:Actor,raw:unknown) {
  const input=sellerKycSchema.parse(raw);
  const account=await db.user.findUnique({where:{id:actor.id}});
  if(!account)throw new Problem('Account not found.',404);
  if(!isSellerRole(account.role)&&!isAdminRole(account.role)){
    throw new Problem('Seller account role required.',403);
  }
  const existing=await db.sellerProfile.findUnique({where:{userId:actor.id}});
  const decryptedExisting=existing?decryptSellerProfile(existing):null;
  const docs=input.documents??(Array.isArray(existing?.documents)?existing.documents:[]);
  const profileId=existing?.id??randomUUID();
  const encFields=encryptSellerProfileFields(profileId,{
    gstin:input.gstin??null,
    pan:input.pan!==undefined?input.pan:(decryptedExisting?.pan??null),
    registeredAddress:input.registeredAddress??null,
  });
  const updated=await db.sellerProfile.upsert({
    where:{userId:actor.id},
    create:{
      id:profileId,
      userId:actor.id,
      businessName:input.businessName,
      gstin:encFields.gstin??null,
      gstinHash:encFields.gstinHash??null,
      pan:encFields.pan??null,
      panHash:encFields.panHash??null,
      businessType:input.businessType,
      registeredAddress:encFields.registeredAddress??null,
      marketplaces:input.marketplaces,
      warehouseCity:input.warehouseCity??null,
      verificationStatus:'PENDING_REVIEW',
      documents:docs as object,
    },
    update:{
      businessName:input.businessName,
      gstin:encFields.gstin??null,
      gstinHash:encFields.gstinHash??null,
      pan:encFields.pan??null,
      panHash:encFields.panHash??null,
      businessType:input.businessType,
      registeredAddress:encFields.registeredAddress??null,
      marketplaces:input.marketplaces,
      warehouseCity:input.warehouseCity??null,
      verificationStatus:'PENDING_REVIEW',
      verificationNotes:null,
      documents:docs as object,
    },
  });
  await save(db,'audit',ref('ZA'),{
    actor:actor.email,
    actorId:actor.id,
    action:'seller kyc submitted',
    target:'seller_profile',
    reference:actor.id,
    businessName:input.businessName,
    hasGstin:Boolean(input.gstin),
  },actor.id);
  const decryptedAccountPhone=decryptUserPhone(account);
  await upsertSellerCrmLink({id:account.id,email:account.email??decryptedAccountPhone??`${account.id}@phone.zyntek.local`,name:account.name},{businessName:input.businessName,gstin:input.gstin,customerType:'seller'});
  return serializeSellerProfile(updated);
}

export async function getSellerHubData(userId:string,activeWorkspaceId?:string|null) {
  const account=await db.user.findUnique({where:{id:userId},select:{id:true,name:true,email:true,phone:true,role:true,emailVerifiedAt:true,phoneVerifiedAt:true}});
  if(!account)throw new Problem('Seller account not found.',404);
  let targetWorkspaceId=activeWorkspaceId??null;
  if(!targetWorkspaceId) {
    const firstMem=await db.workspaceMember.findFirst({where:{userId,status:'ACTIVE'},orderBy:{createdAt:'asc'},select:{workspaceId:true}});
    targetWorkspaceId=firstMem?.workspaceId??null;
  }
  const [sellerProfile,overview,asns,dispatches,docks,allBookings,payments,sellerCatalog]=await Promise.all([
    db.sellerProfile.findUnique({where:{userId}}),
    getLogisticsOverview({ownerId:userId}),
    listAsns({ownerId:userId}),
    listDispatchRequests({ownerId:userId}),
    listDockAppointments({ownerId:userId}),
    list('booking'),
    listUserPaymentsNormalized(userId),
    listSellerProducts(userId),
  ]);
  const bookings=allBookings.filter(b=>
    b.reconciliationRequired!==true&&
    (targetWorkspaceId?(b.workspaceId===targetWorkspaceId||(!b.workspaceId&&b.ownerId===userId)):b.ownerId===userId)
  );

  const today=indiaDate();
  const mappedBookings=bookings
    .filter(b=>b.mapped)
    .map(b=>{
      const confirmed=['confirmed','rescheduled','active'].includes(b.status);
      const gp=confirmed?buildBookingGatePass(b):null;
      const bays=Array.isArray(b.positionCodes)?b.positionCodes:[];
      const stored=overview.inventory.filter(i=>i.bookingKey===b.key).reduce((s,i)=>s+i.available,0);
      const cap=Math.max(1,overview.inventory.filter(i=>i.bookingKey===b.key).reduce((s,i)=>s+i.capacityUnits,0)||(bays.length*100));
      return {
        key:b.key,
        warehouse:b.facility,
        warehouseName:b.facilityName??b.facility,
        start:b.start,
        end:b.end,
        status:b.status,
        positionCodes:bays,
        appointmentDate:b.appointmentDate,
        time:b.time,
        total:Number(b.total??0),
        amount:Number(b.amount??0),
        deposit:Math.max(0,Number(b.total??0)-Number(b.amount??0)),
        receipt:b.receipt,
        razorpayPaymentId:b.razorpayPaymentId,
        storedUnits:stored,
        capacityPct:Math.min(100,Math.round((stored/cap)*100)),
        gatePass:gp?{...gp.payload,token:gp.token}:undefined,
      };
    });

  const activeBookings=mappedBookings.filter(b=>['confirmed','rescheduled','active'].includes(b.status)&&b.end>=today);
  const activeBays=activeBookings.reduce((s,b)=>s+b.positionCodes.length,0);
  const totalStoredUnits=overview.inventory.reduce((s,i)=>s+i.available,0);
  const pendingAsns=asns.filter(a=>a.status!=='RECEIVED').length;
  const openDispatches=dispatches.filter(d=>d.status!=='DISPATCHED').length;
  const nextDueBooking=activeBookings.sort((a,b)=>a.end.localeCompare(b.end))[0];
  const enrichedPayments=payments.map(p=>({
    key:p.key,
    receipt:p.receipt,
    reference:p.reference,
    amount:Number(p.amount??0),
    refunded:Number(p.refunded??0),
    status:p.status,
    paidAt:p.paidAt,
    razorpayPaymentId:p.razorpayPaymentId??p.key,
    invoice:p.invoice,
    gstBreakdown:computeGstBreakdown(Number(p.invoice?.tax??0),p.invoice?.merchantGST,p.invoice?.customerGST),
  }));
  const totalPaidPaise=enrichedPayments.reduce((s,p)=>s+p.amount-(p.refunded??0),0);

  const decryptedPhone=decryptUserPhone(account);
  return {
    user:{
      id:account.id,
      name:account.name,
      email:account.email??decryptedPhone??'',
      role:account.role,
    },
    sellerProfile:serializeSellerProfile(sellerProfile),
    kpis:{
      activeBays,
      totalStoredUnits,
      pendingAsns,
      openDispatches,
      nextDueDate:nextDueBooking?.end??null,
      totalPaidPaise,
    },
    bookings:mappedBookings,
    logistics:{...overview,asns,dispatches,docks},
    payments:enrichedPayments,
    products:sellerCatalog.products,
    sellerMedia:sellerCatalog.media,
  };
}

export async function getAdminVerificationsData() {
  const [profiles,asns,bookings,orders,payments,warehouses]=await Promise.all([
    db.sellerProfile.findMany({
      include:{user:{select:{id:true,name:true,email:true,phone:true,role:true,createdAt:true}}},
      orderBy:{updatedAt:'desc'},
    }),
    listAsns(),
    list('booking'),
    list('order'),
    list('payment'),
    list('warehouse'),
  ]);
  return {
    sellerProfiles:profiles.map(p=>({
      ...serializeSellerProfile(p)!,
      userName:p.user.name,
      userEmail:p.user.email??decryptUserPhone(p.user)??'',
      userRole:p.user.role,
      userCreatedAt:p.user.createdAt.toISOString(),
    })),
    asns,
    warehouses:warehouses.filter(active).map(w=>({key:w.key,title:w.title})),
    payments:payments.slice(0,40).map(p=>({
      key:p.key,
      receipt:p.receipt,
      reference:p.reference,
      amount:Number(p.amount??0),
      status:p.status,
      paidAt:p.paidAt,
      razorpayPaymentId:p.razorpayPaymentId??p.key,
      customer:p.invoice?.customer??'—',
    })),
    pendingRecords:[
      ...bookings.filter(b=>['pending','payment_started','resolution'].includes(b.status)).map(b=>({
        kind:'booking' as const,key:b.key,status:b.status,customer:b.company||b.name||'Customer',amount:Number(b.total??0),facility:b.facilityName??b.facility,createdAt:b.createdAt,
      })),
      ...orders.filter(o=>['pending','payment_started','resolution'].includes(o.status)).map(o=>({
        kind:'order' as const,key:o.key,status:o.status,customer:o.company||o.name||'Customer',amount:Number(o.total??0),facility:'E-Commerce Store',createdAt:o.createdAt,
      })),
    ].sort((a,b)=>String(b.createdAt??'').localeCompare(String(a.createdAt??''))).slice(0,30),
  };
}

export async function reviewSellerKyc(adminActor:Actor,sellerUserId:string,raw:unknown) {
  const input=z.object({
    action:z.enum(['APPROVE','REJECT','SUSPEND']),
    notes:z.string().trim().max(1000).optional(),
  }).parse(raw);
  if((input.action==='REJECT'||input.action==='SUSPEND')&&!input.notes?.trim()){
    throw new Problem('Provide review notes explaining why changes are requested or suspended.');
  }
  const outcome=await transaction(async client=>{
    const existing=await client.sellerProfile.findUnique({where:{userId:sellerUserId},include:{user:true}});
    if(!existing)throw new Problem('Seller profile not found.',404);
    const nextStatus:SellerVerificationStatus=
      input.action==='APPROVE'?'VERIFIED':input.action==='REJECT'?'REJECTED':'SUSPENDED';
    const updated=await client.sellerProfile.update({
      where:{userId:sellerUserId},
      data:{
        verificationStatus:nextStatus,
        verificationNotes:input.notes?.trim()||null,
        verifiedByUserId:adminActor.id,
        verifiedAt:input.action==='APPROVE'?new Date():existing.verifiedAt,
      },
    });
    if(!isSellerRole(existing.user.role)&&!isAdminRole(existing.user.role)&&input.action==='APPROVE'){
      await client.user.update({where:{id:sellerUserId},data:{role:'seller'}});
    }
    const crm=await client.crmCustomer.findFirst({where:crmCustomerLookupWhere({userId:sellerUserId,email:existing.user.email})});
    if(crm){
      await client.crmCustomer.update({
        where:{id:crm.id},
        data:{customerType:input.action==='APPROVE'?'verified_seller':'seller'},
      });
      await client.crmNote.create({
        data:{
          customerId:crm.id,
          kind:'kyc_review',
          text:`Seller KYC ${nextStatus}${input.notes?': '+input.notes:''}`,
          authorEmail:adminActor.email,
        },
      });
    }
    await save(client,'notification',ref('ZN'),{
      title:`Seller KYC ${nextStatus}`,
      reference:existing.id,
      message:input.action==='APPROVE'
        ?'Your business KYC has been approved. Live ASN scheduling, loading dock booking, and outbound dispatch are unlocked.'
        :`Your seller verification was marked ${nextStatus}: ${input.notes}`,
      status:'pending',
    },sellerUserId);
    await save(client,'audit',ref('ZA'),{
      actor:adminActor.email,
      actorId:adminActor.id,
      action:'seller kyc '+input.action.toLowerCase(),
      target:'seller_profile',
      reference:sellerUserId,
      before:existing.verificationStatus,
      after:nextStatus,
      notes:input.notes,
    },adminActor.id);
    await writeAuditLog(client,{
      actorUserId:adminActor.id,
      actorEmail:adminActor.email,
      actorRole:adminActor.role,
      action:input.action==='APPROVE'?'SELLER_KYC_APPROVED':input.action==='REJECT'?'SELLER_KYC_REJECTED':'SELLER_KYC_SUSPENDED',
      entityType:'seller_profile',
      entityId:sellerUserId,
      beforeJson:{verificationStatus:existing.verificationStatus},
      afterJson:{verificationStatus:nextStatus,notes:input.notes??null},
    });
    return {
      profile:serializeSellerProfile(updated),
      notify:existing.user.email?{
        userId:sellerUserId,
        email:existing.user.email,
        businessName:updated.businessName,
        status:nextStatus as 'VERIFIED'|'REJECTED'|'SUSPENDED',
        notes:input.notes?.trim()||null,
        stamp:updated.updatedAt.toISOString(),
      }:null,
    };
  });
  if(outcome.notify)void notifySellerKycReviewed(outcome.notify);
  return outcome.profile;
}

export async function reconcilePendingRecord(adminActor:Actor,raw:unknown) {
  const input=z.object({
    kind:z.enum(['booking','order']),
    key:z.string().trim().min(1).max(80),
    status:z.enum(['confirmed','paid','cancelled']),
    paymentRef:z.string().trim().max(100).optional(),
    note:z.string().trim().min(3).max(400),
  }).parse(raw);
  return transaction(async client=>{
    const record=await get(input.kind,input.key,client);
    if(!record)throw new Problem(`${input.kind} record not found.`,404);
    const prev=record.status;
    const at=new Date().toISOString();
    const updated=await save(client,input.kind,input.key,{
      ...record,
      status:input.status,
      ...(input.paymentRef?{razorpayPaymentId:input.paymentRef}:{}),
      note:input.note,
      history:[...(record.history??[]),{type:`Admin reconciled (${input.status})`,at,note:input.note}],
    },record.ownerId);
    await save(client,'audit',ref('ZA'),{
      actor:adminActor.email,
      actorId:adminActor.id,
      action:`reconcile ${input.kind}`,
      target:input.kind,
      reference:input.key,
      before:prev,
      after:input.status,
      note:input.note,
    },adminActor.id);
    await writeAuditLog(client,{
      actorUserId:adminActor.id,
      actorEmail:adminActor.email,
      actorRole:adminActor.role,
      action:'PAYMENT_RECONCILED',
      entityType:input.kind,
      entityId:input.key,
      beforeJson:{status:prev},
      afterJson:{status:input.status,paymentRef:input.paymentRef??null,note:input.note},
    });
    if(input.kind==='order')await syncOrderRecord(client,updated);
    else await syncWarehouseBookingRecord(client,updated);
    return updated;
  });
}

export async function listSegmentedUsers() {
  const [users,profiles,crmCustomers,bookings,orders]=await Promise.all([
    db.user.findMany({orderBy:{createdAt:'desc'},select:{id:true,name:true,email:true,phone:true,role:true,emailVerifiedAt:true,phoneVerifiedAt:true,createdAt:true}}),
    db.sellerProfile.findMany(),
    db.crmCustomer.findMany({select:{id:true,userId:true,email:true,phone:true}}),
    list('booking'),
    list('order'),
  ]);
  const profileByUser=new Map(profiles.map(p=>[p.userId,decryptSellerProfile(p)]));
  const crmByUser=new Map<string,string>();
  for(const rawC of crmCustomers){
    const c=decryptCrmCustomer(rawC);
    if(c.userId)crmByUser.set(c.userId,c.id);
    crmByUser.set(c.email.toLowerCase(),c.id);
  }
  const bookingCount=new Map<string,number>();
  for(const b of bookings)if(b.ownerId)bookingCount.set(b.ownerId,(bookingCount.get(b.ownerId)??0)+1);
  const orderCount=new Map<string,number>();
  for(const o of orders)if(o.ownerId)orderCount.set(o.ownerId,(orderCount.get(o.ownerId)??0)+1);

  return users.map(u=>{
    const prof=profileByUser.get(u.id)??null;
    const portalKind:'customer'|'seller'|'admin'=isAdminRole(u.role)?'admin':isSellerRole(u.role)?'seller':'customer';
    const decryptedPhone=decryptUserPhone(u);
    return {
      id:u.id,
      name:u.name,
      email:u.email??decryptedPhone??'',
      role:u.role,
      portalKind,
      emailVerified:Boolean(u.emailVerifiedAt),
      phoneVerified:Boolean(u.phoneVerifiedAt),
      createdAt:u.createdAt.toISOString(),
      businessName:prof?.businessName??null,
      gstin:prof?.gstin??null,
      verificationStatus:(prof?.verificationStatus??null) as SellerVerificationStatus|null,
      crmCustomerId:crmByUser.get(u.id)??(u.email?crmByUser.get(u.email.toLowerCase()):undefined)??null,
      bookingsCount:bookingCount.get(u.id)??0,
      ordersCount:orderCount.get(u.id)??0,
    };
  });
}

function slugifyProductKey(value:string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80);
}

export async function listSellerProducts(userId:string) {
  const [rawProducts,rawMedia,profile]=await Promise.all([
    list('product',db,userId),
    list('media',db,userId),
    db.sellerProfile.findUnique({where:{userId},select:{verificationStatus:true}}),
  ]);
  const media=rawMedia
    .filter(asset=>!asset.archived&&isMediaAsset(asset))
    .map(asset=>{
      const visual=mediaVisual(asset,false);
      return {
        key:asset.key,
        title:String(asset.title??'Product image'),
        alt:String(asset.alt??asset.title??'Product image'),
        src:visual.src,
        folder:String(asset.folder??'Products'),
      };
    });
  return {
    products:rawProducts.filter(p=>!p.archived),
    media,
    verified:profile?.verificationStatus==='VERIFIED',
  };
}

export async function saveSellerProduct(
  actor:{id:string;email:string;role:string},
  rawInput:unknown,
) {
  const body=rawInput&&typeof rawInput==='object'&&!Array.isArray(rawInput)?(rawInput as Record<string,unknown>):null;
  if(!body)throw new Problem('Invalid product payload.');

  const profile=await db.sellerProfile.findUnique({where:{userId:actor.id},select:{verificationStatus:true}});
  const verified=isAdminRole(actor.role)||profile?.verificationStatus==='VERIFIED';

  const rawKey=typeof body.key==='string'?body.key.trim():'';
  if(rawKey&&!/^[a-zA-Z0-9_-]{1,120}$/.test(rawKey))throw new Problem('Invalid product key.',400);

  if(body.archive===true) {
    if(!rawKey)throw new Problem('Product key is required to archive.',400);
    const archived=await transaction(async client=>{
      const existing=await get('product',rawKey,client);
      if(!existing||existing.archived)throw new Problem('Product not found.',404);
      if(existing.ownerId!==actor.id&&!isAdminRole(actor.role))throw new Problem('You do not have permission to modify this product.',403);
      const next=await save(client,'product',rawKey,{...existing,archived:true,published:false},existing.ownerId);
      await save(client,'audit',commerceRef('ZA'),{actor:actor.email,action:'archive',target:'product',reference:rawKey,summary:`Seller archived product ${rawKey}`});
      await writeAuditLog(client,{
        actorUserId:actor.id,
        actorEmail:actor.email,
        actorRole:actor.role,
        action:'SELLER_PRODUCT_ARCHIVED',
        entityType:'product',
        entityId:rawKey,
        beforeJson:{published:existing.published},
        afterJson:{archived:true,published:false},
      });
      return next;
    });
    revalidateStorefront('product',rawKey);
    return {ok:true,product:archived,verified};
  }

  const rawData=body.data&&typeof body.data==='object'&&!Array.isArray(body.data)?(body.data as RecordData):null;
  if(!rawData)throw new Problem('Invalid product data.');

  let targetKey=rawKey;
  const cleaned=schemas.product.parse(rawData);

  const saved=await transaction(async client=>{
    if(targetKey) {
      const existing=await get('product',targetKey,client);
      if(existing) {
        if(existing.ownerId!==actor.id&&!isAdminRole(actor.role)) {
          throw new Problem('You do not have permission to modify this product.',403);
        }
      }
    } else {
      const baseSlug=slugifyProductKey(String(cleaned.title??'seller-product'))||'seller-product';
      const candidate=`seller-${baseSlug}`.slice(0,95);
      const conflict=await get('product',candidate,client);
      targetKey=conflict?`${candidate.slice(0,82)}-${randomUUID().slice(0,6)}`:candidate;
    }

    const mediaRefs=new Set<string>();
    const collectKey=(val:unknown)=>{if(typeof val==='string'&&val.trim())mediaRefs.add(val.trim());};
    collectKey(cleaned.imageMedia);
    collectKey(cleaned.thumbnailMedia);
    if(Array.isArray(cleaned.media))cleaned.media.forEach(collectKey);
    else collectKey(cleaned.media);
    if(Array.isArray(cleaned.variants))cleaned.variants.forEach((v:RecordData)=>collectKey(v.imageMedia));

    for(const mediaKey of mediaRefs) {
      const asset=await get('media',mediaKey,client);
      if(!asset||asset.archived||!isMediaAsset(asset)) {
        throw new Problem('One of the selected images is unavailable.',404);
      }
      if(asset.ownerId!==actor.id&&!isAdminRole(actor.role)) {
        throw new Problem('You can only attach images uploaded to your account.',403);
      }
    }

    const before=await get('product',targetKey,client);
    const mergedPayload:RecordData={
      ...(before??{}),
      ...cleaned,
      published:verified?Boolean(cleaned.published):false,
      sellerListing:true,
    };
    const result=await save(client,'product',targetKey,mergedPayload,before?.ownerId??actor.id);
    await save(client,'audit',commerceRef('ZA'),{
      actor:actor.email,
      action:before?'update':'create',
      target:'product',
      reference:targetKey,
      summary:`Seller ${before?'updated':'created'} product ${String(result.title??targetKey)}`,
    });
    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:before?'SELLER_PRODUCT_UPDATED':'SELLER_PRODUCT_CREATED',
      entityType:'product',
      entityId:targetKey,
      beforeJson:before??undefined,
      afterJson:result,
    });
    return result;
  });

  revalidateStorefront('product',targetKey);
  return {ok:true,product:saved,verified,key:targetKey};
}
