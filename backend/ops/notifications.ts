import {randomUUID} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {db,get,type Row,type Store} from '@backend/db/db';
import {getAppBaseUrl,isCloudProduction,isLoopbackUrl} from './env';
import {captureException} from './error-tracking';
import {logger} from './logger';
import {decryptCrmCustomer,decryptWorkspacePii} from '@backend/db/pii';
import {
  buildAsnEventTemplate,
  buildBookingConfirmedTemplate,
  buildOrderConfirmedTemplate,
  buildOrderDispatchedTemplate,
  buildSellerKycTemplate,
  normalizeIndianPhone,
} from './notification-templates';
import {NOTIFICATION_EVENTS,type NotificationEventKey} from '@shared/saas-shared';

const defaultEventPrefs:Record<NotificationEventKey,boolean>={
  goods_received:true,
  discrepancy_opened:true,
  booking_expiring:true,
  pickup_confirmed:true,
  invoice_issued:true,
};

export async function getNotificationPreferences(workspaceId:string,userId:string) {
  const row=await db.notificationPreference.findUnique({
    where:{workspaceId_userId:{workspaceId,userId}},
  });
  return {
    workspaceId,
    userId,
    inApp:row?.inApp??true,
    emailEnabled:row?.emailEnabled??true,
    whatsappEnabled:row?.whatsappEnabled??false,
    whatsappOptInAt:row?.whatsappOptInAt?row.whatsappOptInAt.toISOString():null,
    events:{
      ...defaultEventPrefs,
      ...((row?.events as Record<string,boolean>|null)??{}),
    },
  };
}

export async function updateNotificationPreferences(workspaceId:string,userId:string,raw:unknown) {
  const input=z.object({
    inApp:z.boolean().default(true),
    emailEnabled:z.boolean().default(true),
    whatsappEnabled:z.boolean().default(false),
    events:z.record(z.enum(NOTIFICATION_EVENTS),z.boolean()).optional(),
  }).parse(raw);
  const existing=await db.notificationPreference.findUnique({
    where:{workspaceId_userId:{workspaceId,userId}},
  });
  const nextEvents={
    ...defaultEventPrefs,
    ...((existing?.events as Record<string,boolean>|null)??{}),
    ...(input.events??{}),
  };
  const updated=await db.notificationPreference.upsert({
    where:{workspaceId_userId:{workspaceId,userId}},
    create:{
      workspaceId,
      userId,
      inApp:input.inApp,
      emailEnabled:input.emailEnabled,
      whatsappEnabled:input.whatsappEnabled,
      whatsappOptInAt:input.whatsappEnabled?new Date():null,
      events:nextEvents,
    },
    update:{
      inApp:input.inApp,
      emailEnabled:input.emailEnabled,
      whatsappEnabled:input.whatsappEnabled,
      whatsappOptInAt:input.whatsappEnabled?(existing?.whatsappOptInAt??new Date()):existing?.whatsappOptInAt??null,
      events:nextEvents,
    },
  });
  return {
    workspaceId,
    userId,
    inApp:updated.inApp,
    emailEnabled:updated.emailEnabled,
    whatsappEnabled:updated.whatsappEnabled,
    whatsappOptInAt:updated.whatsappOptInAt?updated.whatsappOptInAt.toISOString():null,
    events:nextEvents,
  };
}

export async function sendExternalProviderMessage(params:{
  channel:'EMAIL'|'WHATSAPP';
  recipient:string;
  title:string;
  message:string;
  actionHref:string;
}):Promise<{ok:boolean;error?:string}> {
  if(process.env.ZYNTEK_SIMULATE_NOTIFICATION_OUTAGE==='1') {
    return {ok:false,error:'Simulated notification provider outage'};
  }
  if(params.channel==='WHATSAPP') {
    const token=process.env.WHATSAPP_API_TOKEN?.trim();
    const phoneId=process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    if(!token||!phoneId) {
      return {ok:false,error:'WhatsApp Cloud API credentials are not configured'};
    }
    try {
      const res=await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`,{
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
        body:JSON.stringify({
          messaging_product:'whatsapp',
          to:params.recipient.replace(/\D/g,''),
          type:'text',
          text:{body:`${params.title}\n${params.message}\n${params.actionHref}`},
        }),
        signal:AbortSignal.timeout(8000),
      });
      if(!res.ok)return {ok:false,error:`WhatsApp provider HTTP ${res.status}`};
      return {ok:true};
    } catch(err) {
      return {ok:false,error:err instanceof Error?err.message:'WhatsApp request failed'};
    }
  }
  // EMAIL channel
  const webhook=process.env.SMTP_WEBHOOK_URL?.trim()||process.env.RESEND_API_KEY?.trim();
  if(process.env.SMTP_WEBHOOK_URL?.trim()) {
    try {
      const res=await fetch(process.env.SMTP_WEBHOOK_URL.trim(),{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          to:params.recipient,
          subject:params.title,
          text:`${params.message}\n\nAction: ${params.actionHref}`,
        }),
        signal:AbortSignal.timeout(8000),
      });
      if(!res.ok)return {ok:false,error:`Email relay HTTP ${res.status}`};
      return {ok:true};
    } catch(err) {
      return {ok:false,error:err instanceof Error?err.message:'Email relay failed'};
    }
  }
  if(process.env.RESEND_API_KEY?.trim()) {
    try {
      const res=await fetch('https://api.resend.com/emails',{
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:`Bearer ${process.env.RESEND_API_KEY.trim()}`},
        body:JSON.stringify({
          from:process.env.EMAIL_FROM?.trim()||'ZYNTEK <notifications@zyntek.in>',
          to:[params.recipient],
          subject:params.title,
          text:`${params.message}\n\nOpen: ${params.actionHref}`,
        }),
        signal:AbortSignal.timeout(8000),
      });
      if(!res.ok)return {ok:false,error:`Resend HTTP ${res.status}`};
      return {ok:true};
    } catch(err) {
      return {ok:false,error:err instanceof Error?err.message:'Resend request failed'};
    }
  }
  if(!webhook&&process.env.NODE_ENV==='production') {
    return {ok:false,error:'Email delivery provider (SMTP_WEBHOOK_URL or RESEND_API_KEY) not configured'};
  }
  // Local/test sandbox logs email safely unless outage simulation is enabled.
  return {ok:true};
}

/**
 * Safely dispatches in-app, email, and optional opt-in WhatsApp notifications.
 * Provider failures record status='FAILED' with retry tracking and never abort the caller's business transaction.
 */
export async function dispatchWorkspaceNotification(params:{
  workspaceId:string;
  eventType:NotificationEventKey;
  dedupeKey:string;
  title:string;
  message:string;
  actionHref:string;
  userId?:string;
  emailRecipient?:string;
  whatsappPhone?:string;
  client?:Store;
}) {
  const client=params.client??db;
  const members=await client.workspaceMember.findMany({
    where:{workspaceId:params.workspaceId,status:'ACTIVE'},
  });
  const targetUserId=params.userId??members.find(m=>m.role==='SELLER_OWNER')?.userId??members[0]?.userId;
  const [pref,targetUser,ws]=await Promise.all([
    targetUserId
      ?client.notificationPreference.findUnique({where:{workspaceId_userId:{workspaceId:params.workspaceId,userId:targetUserId}}})
      :null,
    targetUserId
      ?client.user.findUnique({where:{id:targetUserId},select:{email:true}})
      :null,
    client.workspace.findUnique({where:{id:params.workspaceId},select:{id:true,billingEmail:true}}),
  ]);
  const decWs=ws?decryptWorkspacePii(ws):null;

  const eventsMap=(pref?.events as Record<string,boolean>|null)??{};
  const eventEnabled=eventsMap[params.eventType]??true;
  if(!eventEnabled)return [];

  const createdDeliveries=[];
  // 1. In-app notification (always atomic & safe)
  if(pref?.inApp??true) {
    const inAppKey=`inapp:${params.dedupeKey}`;
    const existing=await client.notificationDelivery.findUnique({where:{dedupeKey:inAppKey}});
    if(!existing) {
      createdDeliveries.push(await client.notificationDelivery.create({
        data:{
          workspaceId:params.workspaceId,
          userId:targetUserId??null,
          channel:'IN_APP',
          eventType:params.eventType,
          dedupeKey:inAppKey,
          title:params.title,
          message:params.message,
          actionHref:params.actionHref,
          recipient:targetUserId??params.workspaceId,
          status:'DELIVERED',
          attempts:1,
        },
      }));
    }
  }

  // 2. Email delivery (resilient to provider outages)
  const recipientEmail=params.emailRecipient||decWs?.billingEmail||targetUser?.email;
  if((pref?.emailEnabled??true)&&recipientEmail) {
    const emailKey=`email:${params.dedupeKey}`;
    const existing=await client.notificationDelivery.findUnique({where:{dedupeKey:emailKey}});
    if(!existing) {
      let result:{ok:boolean;error?:string}={ok:false,error:'Not attempted'};
      try {
        result=await sendExternalProviderMessage({
          channel:'EMAIL',
          recipient:recipientEmail,
          title:params.title,
          message:params.message,
          actionHref:params.actionHref,
        });
      } catch(err) {
        result={ok:false,error:err instanceof Error?err.message:'Email transport failure'};
      }
      createdDeliveries.push(await client.notificationDelivery.create({
        data:{
          workspaceId:params.workspaceId,
          userId:targetUserId??null,
          channel:'EMAIL',
          eventType:params.eventType,
          dedupeKey:emailKey,
          title:params.title,
          message:params.message,
          actionHref:params.actionHref,
          recipient:recipientEmail,
          status:result.ok?'DELIVERED':'FAILED',
          attempts:1,
          lastError:result.ok?null:result.error??'Delivery failed',
        },
      }));
    }
  }

  // 3. WhatsApp only when recipient opted in
  if(pref?.whatsappEnabled&&pref?.whatsappOptInAt&&params.whatsappPhone) {
    const waKey=`whatsapp:${params.dedupeKey}`;
    const existing=await client.notificationDelivery.findUnique({where:{dedupeKey:waKey}});
    if(!existing) {
      let result:{ok:boolean;error?:string}={ok:false,error:'Not attempted'};
      try {
        result=await sendExternalProviderMessage({
          channel:'WHATSAPP',
          recipient:params.whatsappPhone,
          title:params.title,
          message:params.message,
          actionHref:params.actionHref,
        });
      } catch(err) {
        result={ok:false,error:err instanceof Error?err.message:'WhatsApp failure'};
      }
      createdDeliveries.push(await client.notificationDelivery.create({
        data:{
          workspaceId:params.workspaceId,
          userId:targetUserId??null,
          channel:'WHATSAPP',
          eventType:params.eventType,
          dedupeKey:waKey,
          title:params.title,
          message:params.message,
          actionHref:params.actionHref,
          recipient:params.whatsappPhone,
          status:result.ok?'DELIVERED':'FAILED',
          attempts:1,
          lastError:result.ok?null:result.error??'WhatsApp delivery failed',
        },
      }));
    }
  }

  return createdDeliveries;
}

export async function listWorkspaceNotifications(workspaceId:string) {
  return db.notificationDelivery.findMany({
    where:{workspaceId},
    orderBy:{createdAt:'desc'},
    take:100,
  });
}

export async function markNotificationRead(workspaceId:string,deliveryId:string) {
  const row=await db.notificationDelivery.findFirst({where:{id:deliveryId,workspaceId}});
  if(!row)throw new Problem('Notification not found.',404);
  return db.notificationDelivery.update({
    where:{id:row.id},
    data:{readAt:new Date()},
  });
}

export async function retryFailedNotification(workspaceId:string,deliveryId:string) {
  const row=await db.notificationDelivery.findFirst({where:{id:deliveryId,workspaceId}});
  if(!row)throw new Problem('Notification delivery not found.',404);
  if(row.channel==='IN_APP') {
    return db.notificationDelivery.update({
      where:{id:row.id},
      data:{status:'DELIVERED',lastError:null,attempts:row.attempts+1},
    });
  }
  const result=await sendExternalProviderMessage({
    channel:row.channel as 'EMAIL'|'WHATSAPP',
    recipient:row.recipient,
    title:row.title,
    message:row.message,
    actionHref:row.actionHref,
  });
  return db.notificationDelivery.update({
    where:{id:row.id},
    data:{
      status:result.ok?'DELIVERED':'FAILED',
      attempts:row.attempts+1,
      lastError:result.ok?null:result.error??'Retry failed',
    },
  });
}

// =============================================================================
// Phase 1: Production Transactional Outbox (NotificationLog + Resend/WhatsApp)
// =============================================================================

export type NotificationChannel='EMAIL'|'WHATSAPP'|'SMS';
export type NotificationStatus='PENDING'|'SENT'|'SIMULATED_DEV'|'FAILED'|'DEAD_LETTER';

export const RETRY_BACKOFF_MS=[5*60_000,30*60_000,120*60_000] as const;

export interface ChannelDeliveryResult {
  ok:boolean;
  simulated?:boolean;
  providerMessageId?:string;
  error?:string;
}

export async function deliverNotificationChannel(params:{
  channel:NotificationChannel;
  recipient:string;
  subject:string;
  html?:string;
  text:string;
  whatsappText?:string;
  idempotencyKey:string;
}):Promise<ChannelDeliveryResult> {
  if(process.env.ZYNTEK_SIMULATE_NOTIFICATION_OUTAGE==='1') {
    return {ok:false,error:'Simulated notification provider outage'};
  }

  if(params.channel==='EMAIL') {
    const resendKey=process.env.RESEND_API_KEY?.trim();
    const smtpWebhook=process.env.SMTP_WEBHOOK_URL?.trim();
    const emailFrom=process.env.EMAIL_FROM?.trim()||'ZYNTEK <notifications@zyntek.in>';

    if(resendKey) {
      try {
        const res=await fetch('https://api.resend.com/emails',{
          method:'POST',
          headers:{
            Authorization:`Bearer ${resendKey}`,
            'Content-Type':'application/json',
            'Idempotency-Key':params.idempotencyKey.slice(0,120),
          },
          body:JSON.stringify({
            from:emailFrom,
            to:[params.recipient],
            subject:params.subject,
            text:params.text,
            ...(params.html?{html:params.html}:{}),
          }),
          signal:AbortSignal.timeout(8000),
        });
        if(!res.ok) {
          const detail=await res.text().catch(()=>'');
          return {ok:false,error:`Resend HTTP ${res.status}${detail?': '+detail.slice(0,180):''}`};
        }
        const json=(await res.json().catch(()=>({}))) as {id?:string};
        return {ok:true,providerMessageId:json.id??`resend-${randomUUID().slice(0,8)}`};
      } catch(err) {
        return {ok:false,error:err instanceof Error?err.message:'Resend transport error'};
      }
    }

    if(smtpWebhook) {
      try {
        const res=await fetch(smtpWebhook,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            to:params.recipient,
            from:emailFrom,
            subject:params.subject,
            text:params.text,
            html:params.html,
          }),
          signal:AbortSignal.timeout(8000),
        });
        if(!res.ok)return {ok:false,error:`SMTP relay HTTP ${res.status}`};
        return {ok:true,providerMessageId:`smtp-${randomUUID().slice(0,8)}`};
      } catch(err) {
        return {ok:false,error:err instanceof Error?err.message:'SMTP relay error'};
      }
    }

    if(!isCloudProduction()) {
      return {ok:true,simulated:true,providerMessageId:`sim-email-${randomUUID().slice(0,8)}`};
    }
    return {ok:false,error:'Email delivery provider (RESEND_API_KEY or SMTP_WEBHOOK_URL) not configured'};
  }

  if(params.channel==='WHATSAPP') {
    const token=(process.env.WHATSAPP_ACCESS_TOKEN||process.env.WHATSAPP_API_TOKEN||process.env.WHATSAPP_TOKEN)?.trim();
    const phoneId=(process.env.WHATSAPP_PHONE_NUMBER_ID||process.env.WHATSAPP_PHONE_ID)?.trim();
    const apiVersion=(process.env.WHATSAPP_API_VERSION||'v21.0').trim()||'v21.0';
    const digits=params.recipient.replace(/\D/g,'');

    if(token&&phoneId) {
      try {
        const res=await fetch(`https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${phoneId}/messages`,{
          method:'POST',
          headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
          body:JSON.stringify({
            messaging_product:'whatsapp',
            recipient_type:'individual',
            to:digits,
            type:'text',
            text:{preview_url:true,body:(params.whatsappText||params.text).slice(0,3800)},
          }),
          signal:AbortSignal.timeout(8000),
        });
        if(!res.ok) {
          const detail=await res.text().catch(()=>'');
          return {ok:false,error:`WhatsApp API HTTP ${res.status}${detail?': '+detail.slice(0,180):''}`};
        }
        const json=(await res.json().catch(()=>({}))) as {messages?:Array<{id?:string}>};
        return {ok:true,providerMessageId:json.messages?.[0]?.id??`wa-${randomUUID().slice(0,8)}`};
      } catch(err) {
        return {ok:false,error:err instanceof Error?err.message:'WhatsApp request failed'};
      }
    }

    if(!isCloudProduction()) {
      return {ok:true,simulated:true,providerMessageId:`sim-wa-${randomUUID().slice(0,8)}`};
    }
    return {ok:false,error:'WhatsApp Cloud API credentials not configured'};
  }

  // SMS via MSG91 hook
  const msg91Key=process.env.MSG91_AUTH_KEY?.trim();
  const msg91Template=process.env.MSG91_TEMPLATE_ID?.trim();
  if(msg91Key&&msg91Template) {
    try {
      const digits=params.recipient.replace(/\D/g,'');
      const res=await fetch('https://control.msg91.com/api/v5/flow/',{
        method:'POST',
        headers:{authkey:msg91Key,'Content-Type':'application/json'},
        body:JSON.stringify({
          template_id:msg91Template,
          short_url:'0',
          recipients:[{mobiles:digits,var1:params.subject,var2:params.text.slice(0,160)}],
        }),
        signal:AbortSignal.timeout(8000),
      });
      if(!res.ok)return {ok:false,error:`MSG91 HTTP ${res.status}`};
      return {ok:true,providerMessageId:`msg91-${randomUUID().slice(0,8)}`};
    } catch(err) {
      return {ok:false,error:err instanceof Error?err.message:'MSG91 request failed'};
    }
  }

  if(!isCloudProduction()) {
    return {ok:true,simulated:true,providerMessageId:`sim-sms-${randomUUID().slice(0,8)}`};
  }
  return {ok:false,error:'SMS provider (MSG91_AUTH_KEY) not configured'};
}

export async function sendTransactionalNotification(params:{
  idempotencyKey:string;
  channel:NotificationChannel;
  recipient:string;
  eventType:string;
  subject:string;
  text:string;
  html?:string;
  whatsappText?:string;
  payload?:Record<string,unknown>;
}) {
  try {
    const cleanRecipient=params.channel==='EMAIL'
      ?params.recipient.trim().toLowerCase()
      :(normalizeIndianPhone(params.recipient)??'');
    if(!cleanRecipient)return null;

    const existing=await db.notificationLog.findUnique({where:{idempotencyKey:params.idempotencyKey}});
    if(existing&&['SENT','SIMULATED_DEV'].includes(existing.status)) {
      return {log:existing,deduplicated:true};
    }

    const isAuthSensitiveEvent=new Set(['password_reset','email_verify_otp','phone_otp']).has(params.eventType);
    const shouldRedactAuth=
      isAuthSensitiveEvent&&
      (isCloudProduction()||
        process.env.ZYNTEK_STRICT_PROD_SECRETS==='1'||
        process.env.ZYNTEK_REDACT_NOTIFICATIONS==='1'||
        (process.env.NODE_ENV==='production'&&
          (!isLoopbackUrl(getAppBaseUrl())||Boolean(process.env.RESEND_API_KEY?.trim()||process.env.SMTP_WEBHOOK_URL?.trim()))));
    const storedPayload=(
      shouldRedactAuth
        ?{redacted:true,eventType:params.eventType}
        :{
          ...(params.payload??{}),
          text:params.text,
          ...(params.html?{html:params.html}:{}),
          ...(params.whatsappText?{whatsappText:params.whatsappText}:{}),
        }
    ) as Prisma.InputJsonValue;

    let row=existing;
    if(!row) {
      row=await db.notificationLog.create({
        data:{
          idempotencyKey:params.idempotencyKey,
          channel:params.channel,
          recipient:cleanRecipient,
          eventType:params.eventType,
          subject:params.subject.slice(0,240),
          payload:storedPayload,
          status:'PENDING',
          attempts:0,
        },
      });
    }

    const result=await deliverNotificationChannel({
      channel:params.channel,
      recipient:cleanRecipient,
      subject:params.subject,
      html:params.html,
      text:params.text,
      whatsappText:params.whatsappText,
      idempotencyKey:params.idempotencyKey,
    });

    const nextAttempts=row.attempts+1;
    const now=new Date();
    const updated=await db.notificationLog.update({
      where:{id:row.id},
      data:result.ok
        ?{
          status:result.simulated?'SIMULATED_DEV':'SENT',
          providerMessageId:result.providerMessageId??null,
          attempts:nextAttempts,
          lastError:null,
          nextRetryAt:null,
          sentAt:now,
        }
        :{
          status:nextAttempts>=3?'DEAD_LETTER':'FAILED',
          attempts:nextAttempts,
          lastError:result.error?.slice(0,500)??'Notification delivery failed',
          nextRetryAt:nextAttempts>=3?null:new Date(now.getTime()+RETRY_BACKOFF_MS[Math.min(nextAttempts-1,2)]),
        },
    });

    if(!result.ok) {
      logger.warn('notification.delivery.failed',{
        notificationId:updated.id,
        channel:params.channel,
        eventType:params.eventType,
        attempts:nextAttempts,
        status:updated.status,
        error:result.error,
      });
    }
    return {log:updated,deduplicated:false};
  } catch(err) {
    logger.error('notification.dispatch.exception',{
      idempotencyKey:params.idempotencyKey,
      channel:params.channel,
      eventType:params.eventType,
      error:err,
    });
    void captureException(err,{idempotencyKey:params.idempotencyKey,eventType:params.eventType});
    return null;
  }
}

export async function retryNotificationLog(id:string,options?:{force?:boolean}) {
  const row=await db.notificationLog.findUnique({where:{id}});
  if(!row)throw new Problem('Notification log not found.',404);
  if(['SENT','SIMULATED_DEV'].includes(row.status))return row;
  if(!options?.force&&row.status==='DEAD_LETTER') {
    throw new Problem('Notification has moved to DEAD_LETTER after 3 failed attempts.',409);
  }

  const p=(row.payload&&typeof row.payload==='object'?row.payload:{}) as Record<string,unknown>;
  const text=typeof p.text==='string'?p.text:row.subject;
  const html=typeof p.html==='string'?p.html:undefined;
  const whatsappText=typeof p.whatsappText==='string'?p.whatsappText:text;

  const result=await deliverNotificationChannel({
    channel:row.channel as NotificationChannel,
    recipient:row.recipient,
    subject:row.subject,
    text,
    html,
    whatsappText,
    idempotencyKey:`${row.idempotencyKey}:retry:${row.attempts+1}`,
  });

  const nextAttempts=row.attempts+1;
  const now=new Date();
  return db.notificationLog.update({
    where:{id:row.id},
    data:result.ok
      ?{
        status:result.simulated?'SIMULATED_DEV':'SENT',
        providerMessageId:result.providerMessageId??row.providerMessageId,
        attempts:nextAttempts,
        lastError:null,
        nextRetryAt:null,
        sentAt:now,
      }
      :{
        status:nextAttempts>=3?'DEAD_LETTER':'FAILED',
        attempts:nextAttempts,
        lastError:result.error?.slice(0,500)??'Retry failed',
        nextRetryAt:nextAttempts>=3?null:new Date(now.getTime()+RETRY_BACKOFF_MS[Math.min(nextAttempts-1,2)]),
      },
  });
}

export async function retryFailedNotificationLogs(options?:{force?:boolean;limit?:number}) {
  const now=new Date();
  const limit=Math.min(100,Math.max(1,options?.limit??50));
  const due=await db.notificationLog.findMany({
    where:options?.force
      ?{status:{in:['FAILED','PENDING']}}
      :{
        OR:[
          {status:'FAILED',nextRetryAt:{lte:now}},
          {status:'FAILED',nextRetryAt:null,attempts:{lt:3}},
        ],
      },
    orderBy:{createdAt:'asc'},
    take:limit,
  });

  let sent=0,simulated=0,failed=0,deadLettered=0;
  for(const item of due) {
    const updated=await retryNotificationLog(item.id,{force:options?.force});
    if(updated.status==='SENT')sent+=1;
    else if(updated.status==='SIMULATED_DEV')simulated+=1;
    else if(updated.status==='DEAD_LETTER')deadLettered+=1;
    else failed+=1;
  }

  return {attempted:due.length,sent,simulated,failed,deadLettered};
}

async function resolveOwnerContacts(ownerId?:string|null,explicitEmail?:string|null,explicitPhone?:string|null) {
  let email=explicitEmail?.trim()||null;
  let phone=explicitPhone?.trim()||null;
  if(ownerId&&(!email||!phone)) {
    const [account,profile,rawCrm]=await Promise.all([
      db.user.findUnique({where:{id:ownerId},select:{email:true}}).catch(()=>null),
      get('profile',ownerId).catch(()=>null),
      db.crmCustomer.findFirst({where:{userId:ownerId},select:{id:true,email:true,phone:true,whatsapp:true}}).catch(()=>null),
    ]);
    const crm=rawCrm?decryptCrmCustomer(rawCrm):null;
    if(!email)email=account?.email||crm?.email||null;
    if(!phone)phone=(profile?.phone?String(profile.phone):null)||crm?.whatsapp||crm?.phone||null;
  }
  return {email,phone:normalizeIndianPhone(phone)};
}

export async function notifyBookingConfirmed(booking:Row,payment:{id?:string;amount?:number}) {
  try {
    const contacts=await resolveOwnerContacts(booking.ownerId,booking.email,booking.phone);
    const facility=booking.facility?await get('warehouse',String(booking.facility)).catch(()=>null):null;
    const tpl=buildBookingConfirmedTemplate({
      bookingKey:String(booking.key),
      facilityName:String(booking.facilityName??facility?.title??booking.facility??'ZYNTEK Warehouse'),
      city:facility?.city?String(facility.city):undefined,
      positionCodes:Array.isArray(booking.positionCodes)?booking.positionCodes.map(String):[],
      start:String(booking.start??''),
      end:String(booking.end??''),
      totalPaise:Number(booking.amount??payment.amount??0),
      paymentId:String(payment.id??booking.razorpayPaymentId??''),
    });
    if(contacts.email) {
      await sendTransactionalNotification({
        idempotencyKey:`booking_confirmed:${booking.key}:EMAIL`,
        channel:'EMAIL',
        recipient:contacts.email,
        eventType:'booking_confirmed',
        ...tpl,
      });
    }
    if(contacts.phone) {
      await sendTransactionalNotification({
        idempotencyKey:`booking_confirmed:${booking.key}:WHATSAPP`,
        channel:'WHATSAPP',
        recipient:contacts.phone,
        eventType:'booking_confirmed',
        ...tpl,
      });
    }
  } catch(err) {
    void captureException(err,{hook:'notifyBookingConfirmed',bookingKey:booking.key});
  }
}

export async function notifyOrderConfirmed(order:Row,payment:{id?:string;amount?:number}) {
  try {
    const contacts=await resolveOwnerContacts(order.ownerId,order.email,order.phone);
    const items=Array.isArray(order.items)?order.items:[];
    const itemsSummary=items.length
      ?items.map((it:Record<string,unknown>)=>`${String(it.title??it.product??'Item')} × ${Number(it.quantity??1)}`).join(', ')
      :'Storefront items';
    const tpl=buildOrderConfirmedTemplate({
      orderKey:String(order.key),
      itemsSummary,
      totalPaise:Number(order.amount??payment.amount??0),
      paymentId:String(payment.id??order.razorpayPaymentId??''),
    });
    if(contacts.email) {
      await sendTransactionalNotification({
        idempotencyKey:`order_confirmed:${order.key}:EMAIL`,
        channel:'EMAIL',
        recipient:contacts.email,
        eventType:'order_confirmed',
        ...tpl,
      });
    }
    if(contacts.phone) {
      await sendTransactionalNotification({
        idempotencyKey:`order_confirmed:${order.key}:WHATSAPP`,
        channel:'WHATSAPP',
        recipient:contacts.phone,
        eventType:'order_confirmed',
        ...tpl,
      });
    }
  } catch(err) {
    void captureException(err,{hook:'notifyOrderConfirmed',orderKey:order.key});
  }
}

export async function notifyOrderDispatched(order:Row) {
  try {
    const contacts=await resolveOwnerContacts(order.ownerId,order.email,order.phone);
    const items=Array.isArray(order.items)?order.items:[];
    const itemsSummary=items.length
      ?items.map((it:Record<string,unknown>)=>`${String(it.title??it.product??'Item')} × ${Number(it.quantity??1)}`).join(', ')
      :'Storefront items';
    const status=String(order.status??'shipped');
    const tpl=buildOrderDispatchedTemplate({
      orderKey:String(order.key),
      status,
      itemsSummary,
    });
    if(contacts.email) {
      await sendTransactionalNotification({
        idempotencyKey:`order_dispatched:${order.key}:${status}:EMAIL`,
        channel:'EMAIL',
        recipient:contacts.email,
        eventType:'order_dispatched',
        ...tpl,
      });
    }
    if(contacts.phone) {
      await sendTransactionalNotification({
        idempotencyKey:`order_dispatched:${order.key}:${status}:WHATSAPP`,
        channel:'WHATSAPP',
        recipient:contacts.phone,
        eventType:'order_dispatched',
        ...tpl,
      });
    }
  } catch(err) {
    void captureException(err,{hook:'notifyOrderDispatched',orderKey:order.key});
  }
}

export async function notifySellerKycReviewed(params:{
  userId:string;
  email:string;
  businessName:string;
  status:'VERIFIED'|'REJECTED'|'SUSPENDED';
  notes?:string|null;
  stamp?:string;
}) {
  try {
    const contacts=await resolveOwnerContacts(params.userId,params.email,null);
    const tpl=buildSellerKycTemplate({
      businessName:params.businessName,
      status:params.status,
      notes:params.notes,
    });
    const stamp=params.stamp||new Date().toISOString().slice(0,16);
    if(contacts.email) {
      await sendTransactionalNotification({
        idempotencyKey:`seller_kyc:${params.userId}:${params.status}:${stamp}:EMAIL`,
        channel:'EMAIL',
        recipient:contacts.email,
        eventType:`seller_kyc_${params.status.toLowerCase()}`,
        ...tpl,
      });
    }
    if(contacts.phone) {
      await sendTransactionalNotification({
        idempotencyKey:`seller_kyc:${params.userId}:${params.status}:${stamp}:WHATSAPP`,
        channel:'WHATSAPP',
        recipient:contacts.phone,
        eventType:`seller_kyc_${params.status.toLowerCase()}`,
        ...tpl,
      });
    }
  } catch(err) {
    void captureException(err,{hook:'notifySellerKycReviewed',userId:params.userId});
  }
}

export async function notifyAsnLifecycle(params:{
  asnKey:string;
  bookingKey:string;
  warehouseName:string;
  ownerId?:string|null;
  ownerEmail?:string|null;
  status:'SCHEDULED'|'RECEIVED'|'DISCREPANCY';
  cartonCount:number;
  skuCount:number;
  note?:string|null;
}) {
  try {
    const contacts=await resolveOwnerContacts(params.ownerId,params.ownerEmail,null);
    const tpl=buildAsnEventTemplate(params);
    const eventType=`asn_${params.status.toLowerCase()}`;
    if(contacts.email) {
      await sendTransactionalNotification({
        idempotencyKey:`${eventType}:${params.asnKey}:EMAIL`,
        channel:'EMAIL',
        recipient:contacts.email,
        eventType,
        ...tpl,
      });
    }
    if(contacts.phone) {
      await sendTransactionalNotification({
        idempotencyKey:`${eventType}:${params.asnKey}:WHATSAPP`,
        channel:'WHATSAPP',
        recipient:contacts.phone,
        eventType,
        ...tpl,
      });
    }
  } catch(err) {
    void captureException(err,{hook:'notifyAsnLifecycle',asnKey:params.asnKey});
  }
}
