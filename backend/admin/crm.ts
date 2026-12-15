import {createHash,randomUUID} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {popupCaptchaSchema,verifyEnquiryChallenge} from './crm-challenge';
import {db,get,list,save,transaction,type RecordData} from '@backend/db/db';
import {freeAuditSubmissionSchema,normalizeAuditIndianPhone} from '@shared/free-audit-shared';
import {
  crmCustomerLookupWhere,
  decryptCrmCustomer,
  decryptCustomerAddress,
  encryptCrmCustomerFields,
  encryptCustomerAddressFields,
} from '@backend/db/pii';
import {
  defaultPopupSettings,
  leadStatuses,
  normalizePhone,
  popupFieldsSchema,
  popupFieldLabels,
  popupSettingsSchema,
  requiredPopupFields,
  type CrmActivityEvent,
  type LeadStatus,
  type PopupSettings,
} from '@shared/crm-shared';

const toJson=(value:unknown)=>JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase();
const short=z.string().trim().max(220);

export async function getPopupSettings():Promise<PopupSettings> {
  const row=await get('crm-settings','popup');
  if(!row)return defaultPopupSettings;
  const parsed=popupSettingsSchema.safeParse(row);
  return parsed.success?lockRequiredFields(parsed.data):defaultPopupSettings;
}

export async function savePopupSettings(actor:{id:string;email:string},raw:unknown) {
  const settings=lockRequiredFields(popupSettingsSchema.parse(raw));
  return transaction(async client=>{
    const saved=await save(client,'crm-settings','popup',settings,actor.id);
    await save(client,'audit',ref('ZA'),{actor:actor.email,actorId:actor.id,action:'update popup settings',target:'crm-settings',reference:'popup'});
    return saved;
  });
}

function lockRequiredFields(settings:PopupSettings):PopupSettings {
  return {
    ...settings,
    enabledFields:[...new Set([...requiredPopupFields,...settings.enabledFields])],
    requiredFields:[...new Set([...requiredPopupFields,...settings.requiredFields])],
  };
}

const visitorKey=(visitor:string)=>createHash('sha256').update(visitor).digest('hex');
export async function hasSubmittedEnquiry(visitor:string) {
  return !!await get('crm-popup-submitted',visitorKey(visitor));
}

export async function hasCompletedProfile(userId:string,email?:string) {
  const [profile,crm]=await Promise.all([
    get('profile',userId),
    db.crmCustomer.findFirst({where:crmCustomerLookupWhere({userId,email}),select:{id:true}}),
  ]);
  if(crm)return true;
  return !!(profile&&profile.company?.trim()&&profile.phone?.trim()&&profile.address?.trim());
}

const popupSubmitSchema=popupFieldsSchema.extend({
  ...popupCaptchaSchema.shape,
  privacyAccepted:z.boolean().refine(Boolean,'Accept the privacy policy to continue.'),
  marketingConsent:z.boolean().refine(Boolean,'Confirm that we can contact you about this enquiry.'),
  visitorId:z.string().max(80).optional(),
  pageUrl:z.string().max(500).optional(),
  trafficSource:z.string().max(180).optional(),
  utmSource:z.string().max(120).optional(),
  utmMedium:z.string().max(120).optional(),
  utmCampaign:z.string().max(120).optional(),
  utmTerm:z.string().max(120).optional(),
  utmContent:z.string().max(120).optional(),
  website:z.string().max(120).optional(), // honeypot
});

export async function submitPopupLead(raw:unknown,meta:{
  visitor:string;
  ip?:string;
  userAgent?:string;
  user?:{id:string;email:string};
}) {
  if(raw&&typeof raw==='object'&&'website' in raw&&raw.website)throw new Problem('Submission rejected.',400);
  const input=popupSubmitSchema.parse(raw);
  const settings=await getPopupSettings();
  if(!settings.enabled)throw new Problem('This form is currently closed.',403);
  for(const field of settings.requiredFields) {
    if(settings.enabledFields.includes(field)&&String(input[field]??'').trim()==='') {
      throw new Problem(`Complete the ${popupFieldLabels[field].toLowerCase()} field.`,422);
    }
  }

  if(await hasSubmittedEnquiry(meta.visitor))return {message:settings.successMessage};
  await verifyEnquiryChallenge(input,meta.visitor);
  const email=input.email.toLowerCase();
  const phone=normalizePhone(input.phone);
  const userId=meta.user?.email.toLowerCase()===email?meta.user.id:null;
  const {service}=input;
  const skuCount=typeof input.skuCount==='number'?input.skuCount:null;
  const monthlyOrders=typeof input.monthlyOrders==='number'?input.monthlyOrders:null;
  const followUpAt=settings.followUpReminderEnabled
    ?new Date(Date.now()+settings.followUpReminderDays*86400_000)
    :null;

  await transaction(async client=>{
    if(await get('crm-popup-submitted',visitorKey(meta.visitor),client))return;
    const existing=await client.crmCustomer.findFirst({
      where:crmCustomerLookupWhere({email,phone}),
      select:{id:true},
    });
    await save(client,'crm-popup-submitted',visitorKey(meta.visitor),{});
    if(existing)return;

    const customerId=randomUUID();
    const encCust=encryptCrmCustomerFields(customerId,{
      email,
      phone,
      whatsapp:input.whatsapp?normalizePhone(input.whatsapp):null,
      gst:input.gst||null,
    });
    await client.crmCustomer.create({
      data:{
        id:customerId,
        userId,
        name:input.name,
        email:encCust.email!,
        emailHash:encCust.emailHash,
        phone:encCust.phone!,
        phoneHash:encCust.phoneHash,
        whatsapp:encCust.whatsapp??null,
        company:input.company||null,
        gst:encCust.gst??null,
        gstHash:encCust.gstHash??null,
        followUpAt,
      },
    });
    const addressId=randomUUID();
    const encAddr=encryptCustomerAddressFields(addressId,{address:input.address,pincode:input.pincode});
    await client.customerAddress.create({
      data:{id:addressId,customerId,address:encAddr.address,city:input.city,state:input.state,pincode:encAddr.pincode},
    });
    await client.serviceInterest.create({
      data:{
        customerId,service,skuCount,monthlyOrders,
        productCategory:input.productCategory||null,
        warehouseCapacity:input.warehouseCapacity||null,
      },
    });
    await client.consentRecord.create({
      data:{
        customerId,
        privacyAccepted:input.privacyAccepted,
        marketingConsent:input.marketingConsent,
        ipAddress:meta.ip?.slice(0,64)??null,
        userAgent:meta.userAgent?.slice(0,250)??null,
        pageUrl:input.pageUrl||null,
      },
    });
    const reference=ref('ZL');
    await client.crmLead.create({
      data:{
        reference,customerId,service,skuCount,monthlyOrders,followUpAt,
        productCategory:input.productCategory||null,
        warehouseCapacity:input.warehouseCapacity||null,
        warehouseLocation:input.warehouseLocation||null,
        language:input.language||null,
        message:input.message||null,
        pageUrl:input.pageUrl||null,
        trafficSource:input.trafficSource||null,
        utmSource:input.utmSource||null,
        utmMedium:input.utmMedium||null,
        utmCampaign:input.utmCampaign||null,
        utmTerm:input.utmTerm||null,
        utmContent:input.utmContent||null,
        ipAddress:meta.ip?.slice(0,64)??null,
      },
    });
    await save(client,'lead',reference,{
      name:input.name,contact:email+' · '+phone,service,company:input.company,city:input.city,
      message:input.message||`${service} enquiry`,source:'popup',status:'new',customerId,
    },userId);
    if(input.visitorId) {
      await client.customerActivity.updateMany({
        where:{visitorId:input.visitorId,customerId:null,userId},
        data:{customerId},
      });
    }
    await client.customerActivity.create({
      data:{
        customerId,visitorId:input.visitorId||null,userId,event:'form_submitted',
        detail:toJson({reference,service}),pageUrl:input.pageUrl||null,
      },
    });

    const site=await get('settings','website',client);
    await save(client,'notification',ref('ZN'),{
      title:'New warehouse consultation enquiry',
      reference,
      message:`${input.name} requested ${service} in ${input.city}. View the enquiry in Customers and Leads.`,
      adminEmail:settings.adminNotificationEmail||site?.email||undefined,
      phone:settings.whatsappNotificationNumber||undefined,
      status:'pending',
    });
  });
  return {message:settings.successMessage};
}

export async function recordCrmActivity(raw:unknown,userId?:string,actorEmail?:string) {
  const input=z.object({
    event:z.enum(['popup_opened','form_started','service_viewed','product_viewed','warehouse_map_opened','chatbot_opened','whatsapp_clicked']),
    visitorId:z.string().max(80).optional(),
    pageUrl:z.string().max(500).optional(),
    detail:z.record(z.string(),z.unknown()).optional(),
  }).parse(raw);

  let customerId:string|null=null;
  if(!customerId&&userId) {
    const c=await db.crmCustomer.findFirst({where:{userId},select:{id:true}});
    customerId=c?.id??null;
  }
  if(!customerId&&input.visitorId) {
    const prior=await db.customerActivity.findFirst({where:{visitorId:input.visitorId,customerId:{not:null}},select:{customerId:true}});
    customerId=prior?.customerId??null;
  }

  return db.customerActivity.create({
    data:{
      customerId,
      visitorId:input.visitorId??null,
      userId:userId??null,
      event:input.event,
      detail:input.detail?toJson(input.detail):Prisma.JsonNull,
      pageUrl:input.pageUrl??null,
      actorEmail:actorEmail??null,
    },
  });
}

export async function trackUserEventServer(userId:string,event:CrmActivityEvent,detail?:RecordData,pageUrl?:string) {
  try {
    const customer=await db.crmCustomer.findFirst({where:{userId},select:{id:true}});
    await db.customerActivity.create({
      data:{
        customerId:customer?.id??null,
        userId,
        event,
        detail:detail?toJson(detail):Prisma.JsonNull,
        pageUrl:pageUrl??null,
      },
    });
  } catch { /* Non-blocking telemetry */ }
}

export async function listCustomersAndLeads() {
  const [customers,staff]=await Promise.all([
    db.crmCustomer.findMany({
      include:{
        addresses:{where:{isPrimary:true},take:1},
        leads:{where:{archived:false},orderBy:{createdAt:'desc'},take:1},
        interests:{orderBy:{createdAt:'desc'},take:1},
      },
      orderBy:{createdAt:'desc'},
    }),
    db.user.findMany({where:{role:{not:'customer'}},select:{id:true,name:true,email:true,role:true},orderBy:{name:'asc'}}),
  ]);

  const now=new Date();
  const activeCustomers=customers.filter(c=>!c.archived);
  const serviceCounts=new Map<string,number>();
  for(const c of activeCustomers) {
    const svc=c.leads[0]?.service??c.interests[0]?.service;
    if(svc)serviceCounts.set(svc,(serviceCounts.get(svc)??0)+1);
  }
  const mostRequestedServices=[...serviceCounts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5);
  const convertedCount=activeCustomers.filter(c=>c.customerType==='customer'||c.leadStatus==='converted').length;
  const metrics={
    totalCustomers:activeCustomers.length,
    newLeads:activeCustomers.filter(c=>c.leadStatus==='new').length,
    contactedLeads:activeCustomers.filter(c=>c.leadStatus==='contacted').length,
    qualifiedLeads:activeCustomers.filter(c=>c.leadStatus==='qualified').length,
    convertedCustomers:convertedCount,
    followUpsDue:activeCustomers.filter(c=>c.followUpAt&&c.followUpAt<=now&&!['converted','closed','not_interested'].includes(c.leadStatus)).length,
    conversionRate:activeCustomers.length?Math.round(convertedCount/activeCustomers.length*100):0,
    mostRequestedServices,
  };

  const rows=customers.map(rawC=>{
    const c=decryptCrmCustomer(rawC);
    return {
    id:c.id,
    userId:c.userId,
    name:c.name,
    company:c.company??'',
    email:c.email,
    phone:c.phone,
    whatsapp:c.whatsapp??'',
    gst:c.gst??'',
    city:c.addresses[0]?.city??'',
    state:c.addresses[0]?.state??'',
    service:c.leads[0]?.service??c.interests[0]?.service??'',
    leadStatus:c.leadStatus as LeadStatus,
    customerType:c.customerType,
    assignedTo:c.assignedTo??'',
    submissionDate:c.createdAt.toISOString(),
    lastContactDate:c.lastContactAt?.toISOString()??'',
    followUpAt:c.followUpAt?.toISOString()??'',
    archived:c.archived,
    leadReference:c.leads[0]?.reference??'',
  };
  });

  return {metrics,rows,staff:staff.map(s=>({...s,email:s.email??''}))};
}

export async function getCustomerDetail(id:string) {
  const rawCustomer=await db.crmCustomer.findUnique({
    where:{id},
    include:{
      addresses:{orderBy:{createdAt:'desc'}},
      interests:{orderBy:{createdAt:'desc'}},
      leads:{orderBy:{createdAt:'desc'}},
      consents:{orderBy:{createdAt:'desc'}},
      activities:{orderBy:{createdAt:'desc'},take:60},
      notes:{orderBy:{createdAt:'desc'}},
    },
  });
  if(!rawCustomer)throw new Problem('Customer not found.',404);
  const customer={
    ...decryptCrmCustomer(rawCustomer),
    addresses:rawCustomer.addresses.map(a=>decryptCustomerAddress(a)),
  };

  const user=customer.userId?await db.user.findUnique({
    where:{id:customer.userId},select:{id:true,name:true,email:true,role:true,createdAt:true},
  }):null;

  const ownerId=user?.id??customer.userId;
  const [bookings,orders,payments,conversations,documents]=ownerId
    ?await Promise.all([
      list('booking',db,ownerId),
      list('order',db,ownerId),
      list('payment',db,ownerId),
      list('conversation',db,ownerId),
      list('document',db,ownerId),
    ])
    :[[],[],[],[],[]];

  return {customer,user,bookings,orders,payments,conversations,documents};
}

export async function mutateCrmCustomer(id:string,actor:{id:string;email:string},raw:unknown) {
  const input=z.object({
    action:z.enum(['status','assign','follow_up','note','contact','convert','archive','restore']),
    status:z.enum(leadStatuses).optional(),
    assignedTo:z.string().max(180).optional(),
    followUpAt:z.string().max(40).optional(),
    note:z.string().trim().max(2000).optional(),
    contactKind:z.enum(['email','call','whatsapp','note']).optional(),
  }).parse(raw);

  return transaction(async client=>{
    const customer=await client.crmCustomer.findUnique({where:{id},include:{leads:{orderBy:{createdAt:'desc'},take:1}}});
    if(!customer)throw new Problem('Customer not found.',404);
    const now=new Date();
    const latestLead=customer.leads[0];

    if(input.action==='status') {
      if(!input.status)throw new Problem('Choose a lead status.');
      const converted=input.status==='converted';
      await client.crmCustomer.update({
        where:{id},
        data:{leadStatus:input.status,customerType:converted?'customer':customer.customerType},
      });
      if(latestLead) {
        await client.crmLead.update({where:{id:latestLead.id},data:{status:input.status}});
        const legacy=await get('lead',latestLead.reference,client);
        if(legacy)await save(client,'lead',latestLead.reference,{...legacy,status:input.status},legacy.ownerId);
      }
      await client.customerActivity.create({
        data:{customerId:id,event:'lead_status_changed',detail:toJson({before:customer.leadStatus,after:input.status}),actorEmail:actor.email},
      });
      await save(client,'audit',ref('ZA'),{actor:actor.email,action:'update lead status',target:'crm-customer',reference:id,before:customer.leadStatus,after:input.status});
    } else if(input.action==='assign') {
      const assignedTo=input.assignedTo?.trim()||null;
      await client.crmCustomer.update({where:{id},data:{assignedTo}});
      if(latestLead)await client.crmLead.update({where:{id:latestLead.id},data:{assignedTo}});
      await save(client,'audit',ref('ZA'),{actor:actor.email,action:'assign lead',target:'crm-customer',reference:id,assignedTo});
    } else if(input.action==='follow_up') {
      const followUpAt=input.followUpAt?new Date(input.followUpAt):null;
      if(followUpAt&&Number.isNaN(followUpAt.getTime()))throw new Problem('Enter a valid follow-up date.');
      await client.crmCustomer.update({where:{id},data:{followUpAt}});
      if(latestLead)await client.crmLead.update({where:{id:latestLead.id},data:{followUpAt}});
      await save(client,'audit',ref('ZA'),{actor:actor.email,action:'set follow-up date',target:'crm-customer',reference:id,followUpAt:followUpAt?.toISOString()??null});
    } else if(input.action==='note'||input.action==='contact') {
      if(!input.note?.trim())throw new Problem('Enter a note or contact summary.');
      const kind=input.action==='contact'?(input.contactKind??'call'):'note';
      await client.crmNote.create({data:{customerId:id,leadId:latestLead?.id??null,kind,text:input.note.trim(),authorEmail:actor.email}});
      if(input.action==='contact') {
        await client.crmCustomer.update({where:{id},data:{lastContactAt:now}});
        if(latestLead)await client.crmLead.update({where:{id:latestLead.id},data:{lastContactAt:now}});
      }
      await client.customerActivity.create({
        data:{customerId:id,event:input.action==='contact'?'customer_contacted':'note_added',detail:toJson({kind,text:input.note.trim()}),actorEmail:actor.email},
      });
      await save(client,'audit',ref('ZA'),{actor:actor.email,action:input.action==='contact'?'log customer contact':'add crm note',target:'crm-customer',reference:id,kind});
    } else if(input.action==='convert') {
      await client.crmCustomer.update({where:{id},data:{customerType:'customer',leadStatus:'converted'}});
      if(latestLead)await client.crmLead.update({where:{id:latestLead.id},data:{status:'converted'}});
      await client.customerActivity.create({
        data:{customerId:id,event:'lead_status_changed',detail:toJson({before:customer.leadStatus,after:'converted'}),actorEmail:actor.email},
      });
      await save(client,'audit',ref('ZA'),{actor:actor.email,action:'convert lead to customer',target:'crm-customer',reference:id});
    } else if(input.action==='archive'||input.action==='restore') {
      const archived=input.action==='archive';
      await client.crmCustomer.update({where:{id},data:{archived}});
      await client.crmLead.updateMany({where:{customerId:id},data:{archived}});
      await save(client,'audit',ref('ZA'),{actor:actor.email,action:archived?'archive customer':'restore customer',target:'crm-customer',reference:id});
    }

    const updatedRow=await client.crmCustomer.findUnique({where:{id}});
    return updatedRow?decryptCrmCustomer(updatedRow):null;
  });
}

export async function bulkMutateCrm(actor:{id:string;email:string},raw:unknown) {
  const input=z.object({
    ids:z.array(z.string().uuid()).min(1).max(100),
    action:z.enum(['status','assign','archive']),
    status:z.enum(leadStatuses).optional(),
    assignedTo:short.optional(),
  }).parse(raw);

  return transaction(async client=>{
    if(input.action==='status') {
      if(!input.status)throw new Problem('Choose a status.');
      await client.crmCustomer.updateMany({
        where:{id:{in:input.ids}},
        data:{leadStatus:input.status,...(input.status==='converted'?{customerType:'customer'}:{})},
      });
      await client.crmLead.updateMany({where:{customerId:{in:input.ids}},data:{status:input.status}});
      await client.customerActivity.createMany({
        data:input.ids.map(customerId=>({customerId,event:'lead_status_changed',detail:toJson({after:input.status,bulk:true}),actorEmail:actor.email})),
      });
    } else if(input.action==='assign') {
      const assignedTo=input.assignedTo?.trim()||null;
      await client.crmCustomer.updateMany({where:{id:{in:input.ids}},data:{assignedTo}});
      await client.crmLead.updateMany({where:{customerId:{in:input.ids}},data:{assignedTo}});
    } else {
      await client.crmCustomer.updateMany({where:{id:{in:input.ids}},data:{archived:true}});
      await client.crmLead.updateMany({where:{customerId:{in:input.ids}},data:{archived:true}});
    }
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:'bulk '+input.action+' crm',target:'crm-customer',count:input.ids.length,status:input.status,assignedTo:input.assignedTo});
    return {ok:true,count:input.ids.length};
  });
}

export async function deleteCrmCustomer(id:string,actor:{id:string;email:string;role:string}) {
  if(!['super-admin','operations-manager'].includes(actor.role)) {
    throw new Problem('Only senior administrators may permanently delete customer records.',403);
  }
  return transaction(async client=>{
    const existing=await client.crmCustomer.findUnique({where:{id},select:{leads:{select:{reference:true}}}});
    if(!existing)throw new Problem('Customer not found.',404);
    for(const {reference} of existing.leads) {
      await client.entry.deleteMany({where:{OR:[
        {kind:'lead',key:reference},
        {kind:'notification',data:{path:['reference'],equals:reference}},
      ]}});
    }
    await client.crmCustomer.delete({where:{id}});
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:'delete crm customer',target:'crm-customer',reference:id});
    return {ok:true};
  });
}

const siteVisitSchema=z.object({
  facility:z.string().trim().min(1).max(120),
  facilityTitle:z.string().trim().min(2).max(160),
  visitDate:z.iso.date(),
  timeWindow:z.enum(['10:00–11:00 IST','11:30–12:30 IST','14:00–15:00 IST','15:30–16:30 IST']),
  name:z.string().trim().min(2,'Enter your full name.').max(150),
  email:z.string().trim().max(180).pipe(z.email('Enter a valid email address.')),
  phone:z.string().trim().min(7,'Enter a valid phone number.').max(40),
  company:z.string().trim().max(160).optional().default(''),
  notes:z.string().trim().max(1000).optional().default(''),
  consent:z.boolean().refine(Boolean,'Confirm consent so the facility team can contact you.'),
  pageUrl:z.string().max(400).optional(),
});

export async function submitSiteVisitRequest(raw:unknown,meta:{ip?:string;userAgent?:string;userId?:string}) {
  const input=siteVisitSchema.parse(raw);
  const email=input.email.toLowerCase();
  const phone=normalizePhone(input.phone);
  const reference=ref('ZV');

  await transaction(async client=>{
    let customer=await client.crmCustomer.findFirst({where:crmCustomerLookupWhere({email,phone}),select:{id:true}});
    if(!customer) {
      const customerId=randomUUID();
      const encCust=encryptCrmCustomerFields(customerId,{email,phone});
      customer=await client.crmCustomer.create({
        data:{
          id:customerId,
          userId:meta.userId??null,
          name:input.name,
          email:encCust.email!,
          emailHash:encCust.emailHash,
          phone:encCust.phone!,
          phoneHash:encCust.phoneHash,
          company:input.company||null,
        },
        select:{id:true},
      });
    }
    const customerId=customer.id;
    await client.consentRecord.create({
      data:{
        customerId,
        privacyAccepted:true,
        marketingConsent:true,
        ipAddress:meta.ip?.slice(0,64)??null,
        userAgent:meta.userAgent?.slice(0,250)??null,
        pageUrl:input.pageUrl||'/warehouses',
      },
    });
    const detailText=`Facility walk-through on ${input.visitDate} (${input.timeWindow})${input.notes?` — ${input.notes}`:''}`;
    await client.crmLead.create({
      data:{
        reference,
        customerId,
        service:'Warehouse storage',
        warehouseLocation:input.facilityTitle,
        message:detailText,
        pageUrl:input.pageUrl||'/warehouses',
        ipAddress:meta.ip?.slice(0,64)??null,
      },
    });
    await client.customerActivity.create({
      data:{
        customerId,
        userId:meta.userId??null,
        event:'site_visit_requested',
        detail:toJson({reference,facility:input.facility,visitDate:input.visitDate,timeWindow:input.timeWindow}),
        pageUrl:input.pageUrl||'/warehouses',
      },
    });
    await save(client,'lead',reference,{
      name:input.name,
      contact:`${email} · ${phone}`,
      service:'Warehouse Site Visit',
      company:input.company||undefined,
      facility:input.facility,
      visitDate:input.visitDate,
      timeWindow:input.timeWindow,
      message:detailText,
      source:'site_visit',
      status:'new',
      customerId,
    },meta.userId);
    const site=await get('settings','website',client);
    await save(client,'notification',ref('ZN'),{
      title:'Warehouse walk-through requested',
      reference,
      message:`${input.name} scheduled a walk-through at ${input.facilityTitle} on ${input.visitDate} (${input.timeWindow}).`,
      adminEmail:site?.email||undefined,
      status:'pending',
    });
  });

  return {reference,facilityTitle:input.facilityTitle,visitDate:input.visitDate,timeWindow:input.timeWindow};
}

const graderLeadSchema=z.object({
  name:z.string().trim().min(2,'Enter your name.').max(150),
  email:z.string().trim().max(180).pipe(z.email('Enter a valid email address.')),
  phone:z.string().trim().min(7,'Enter a valid phone number.').max(40),
  auditScore:z.number().int().min(0).max(100),
  tier:z.string().trim().max(60),
  marketplaces:z.array(z.string().trim().max(40)).max(10),
  topFixes:z.array(z.string().trim().max(140)).max(5),
  consent:z.boolean().refine(Boolean,'Confirm contact consent before submitting.'),
  pageUrl:z.string().max(400).optional(),
});

export async function submitGraderLead(raw:unknown,meta:{ip?:string;userAgent?:string;userId?:string}) {
  const input=graderLeadSchema.parse(raw);
  const email=input.email.toLowerCase();
  const phone=normalizePhone(input.phone);
  const reference=ref('ZG');

  await transaction(async client=>{
    let customer=await client.crmCustomer.findFirst({where:crmCustomerLookupWhere({email,phone}),select:{id:true}});
    if(!customer) {
      const customerId=randomUUID();
      const encCust=encryptCrmCustomerFields(customerId,{email,phone});
      customer=await client.crmCustomer.create({
        data:{
          id:customerId,
          userId:meta.userId??null,
          name:input.name,
          email:encCust.email!,
          emailHash:encCust.emailHash,
          phone:encCust.phone!,
          phoneHash:encCust.phoneHash,
        },
        select:{id:true},
      });
    }
    const customerId=customer.id;
    await client.consentRecord.create({
      data:{
        customerId,
        privacyAccepted:true,
        marketingConsent:true,
        ipAddress:meta.ip?.slice(0,64)??null,
        userAgent:meta.userAgent?.slice(0,250)??null,
        pageUrl:input.pageUrl||'/marketplace-management',
      },
    });
    const summary=`Readiness Score: ${input.auditScore}/100 (${input.tier}) | Marketplaces: ${input.marketplaces.join(', ')} | Top Fixes: ${input.topFixes.join('; ')}`;
    await client.crmLead.create({
      data:{
        reference,
        customerId,
        service:'Marketplace account management',
        message:summary,
        pageUrl:input.pageUrl||'/marketplace-management',
        ipAddress:meta.ip?.slice(0,64)??null,
      },
    });
    await client.customerActivity.create({
      data:{
        customerId,
        userId:meta.userId??null,
        event:'grader_submitted',
        detail:toJson({reference,auditScore:input.auditScore,tier:input.tier,marketplaces:input.marketplaces}),
        pageUrl:input.pageUrl||'/marketplace-management',
      },
    });
    await save(client,'lead',reference,{
      name:input.name,
      contact:`${email} · ${phone}`,
      service:'Marketplace Account Management',
      message:summary,
      source:'marketplace_grader',
      status:'new',
      customerId,
    },meta.userId);
  });

  return {reference,auditScore:input.auditScore};
}

export async function submitFreeAuditLead(
  raw:unknown,
  meta:{ip?:string;userAgent?:string;userId?:string},
) {
  if(raw&&typeof raw==='object'&&'website_url' in raw) {
    const trap=String((raw as {website_url?:unknown}).website_url??'').trim();
    if(trap.length>0) {
      return {
        ok:true,
        filtered:true,
        reference:'ZAU-RECEIVED',
        message:'Your 48-hour seller account audit request has been received.',
      };
    }
  }

  const parsed=freeAuditSubmissionSchema.safeParse(raw);
  if(!parsed.success) {
    const msg=parsed.error.issues.map(i=>i.message).join(' ');
    throw new Problem(msg||'Check your audit form details and try again.',400);
  }
  const input=parsed.data;
  const phone=normalizeAuditIndianPhone(input.phone);
  if(!phone)throw new Problem('Enter a valid 10-digit Indian mobile number (+91).',400);

  const digits10=phone.replace(/^\+91/,'');
  const cleanEmail=input.email?.trim().toLowerCase()||'';
  const storedEmail=cleanEmail||`audit-${digits10}@phone.zyntek.local`;
  const reference=ref('ZAU');
  const summary=[
    `Audit Type: ${input.auditType}`,
    `Marketplaces: ${input.marketplaces.join(', ')}`,
    `Preferred Language: ${input.language}`,
    ...(input.notes?[`Notes: ${input.notes}`]:[]),
  ].join(' | ');

  await transaction(async client=>{
    const lookupWhere=crmCustomerLookupWhere({phone,email:cleanEmail||storedEmail});
    let customer=await client.crmCustomer.findFirst({where:lookupWhere,select:{id:true,email:true,phone:true}});
    if(!customer) {
      const customerId=randomUUID();
      const encCust=encryptCrmCustomerFields(customerId,{email:storedEmail,phone});
      customer=await client.crmCustomer.create({
        data:{
          id:customerId,
          userId:meta.userId??null,
          name:input.name,
          email:encCust.email!,
          emailHash:encCust.emailHash,
          phone:encCust.phone!,
          phoneHash:encCust.phoneHash,
          leadStatus:'new',
          customerType:'lead',
        },
        select:{id:true,email:true,phone:true},
      });
    } else {
      const dec=decryptCrmCustomer(customer);
      if(cleanEmail&&dec.email.endsWith('@phone.zyntek.local')) {
        const encEmail=encryptCrmCustomerFields(customer.id,{email:cleanEmail});
        await client.crmCustomer.update({
          where:{id:customer.id},
          data:{email:encEmail.email!,emailHash:encEmail.emailHash,name:input.name},
        }).catch(()=>{});
      }
    }
    const customerId=customer.id;

    await client.crmLead.create({
      data:{
        reference,
        customerId,
        service:input.auditType,
        language:input.language,
        message:summary,
        pageUrl:input.pageUrl||'/',
        trafficSource:'FREE_AUDIT',
        ipAddress:meta.ip?.slice(0,64)??null,
      },
    });
    await client.customerActivity.create({
      data:{
        customerId,
        userId:meta.userId??null,
        event:'free_audit_submitted',
        detail:toJson({
          reference,
          source:'FREE_AUDIT',
          auditType:input.auditType,
          marketplaces:input.marketplaces,
          language:input.language,
        }),
        pageUrl:input.pageUrl||'/',
      },
    });
    await save(client,'lead',reference,{
      name:input.name,
      contact:cleanEmail?`${cleanEmail} · ${phone}`:phone,
      phone,
      email:cleanEmail||undefined,
      service:input.auditType,
      auditType:input.auditType,
      marketplaces:input.marketplaces,
      language:input.language,
      message:summary,
      source:'FREE_AUDIT',
      status:'new',
      customerId,
    },meta.userId);
    const site=await get('settings','website',client);
    await save(client,'notification',ref('ZN'),{
      title:'New 48-Hour Free Seller Audit Request',
      reference,
      message:`${input.name} (${phone}) requested a ${input.auditType} in ${input.language} for ${input.marketplaces.join(', ')}.`,
      adminEmail:site?.email||undefined,
      status:'pending',
    });
  });

  return {
    ok:true,
    filtered:false,
    reference,
    marketplaces:input.marketplaces,
    language:input.language,
    auditType:input.auditType,
    message:`Audit request ${reference} confirmed. Our specialist will reach out in ${input.language} within 48 hours.`,
  };
}
