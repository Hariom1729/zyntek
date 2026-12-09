import {z} from 'zod';
import {Problem} from './auth';
import {db,type Store} from './db';
import {NOTIFICATION_EVENTS,type NotificationEventKey} from './saas-shared';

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
    client.workspace.findUnique({where:{id:params.workspaceId},select:{billingEmail:true}}),
  ]);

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
  const recipientEmail=params.emailRecipient||ws?.billingEmail||targetUser?.email;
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
