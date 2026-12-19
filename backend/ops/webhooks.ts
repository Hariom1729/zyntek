import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {hashWorkspaceApiKey,safeEqual,workspaceApiKeyCandidates} from '@backend/db/crypto';
import {db,save,transaction} from '@backend/db/db';
import {decryptWebhookSecret,encryptWebhookSecret} from '@backend/db/pii';
import {isCloudProduction} from './env';
import {assertSafeRemoteUrl,safeRemoteRequest} from './ssrf';
import {API_KEY_SCOPES,WEBHOOK_EVENTS,type WebhookEventType} from '@shared/saas-shared';

const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();

export function signWebhookPayload(secret:string,eventId:string,bodyJson:string):string {
  return createHmac('sha256',secret).update(`${eventId}.${bodyJson}`).digest('hex');
}

export function verifyWebhookSignature(secret:string,eventId:string,bodyJson:string,providedHex:string):boolean {
  const expected=signWebhookPayload(secret,eventId,bodyJson);
  return safeEqual(expected,providedHex.trim().toLowerCase());
}

export async function listWorkspaceApiKeys(workspaceId:string) {
  const keys=await db.workspaceApiKey.findMany({
    where:{workspaceId},
    orderBy:{createdAt:'desc'},
  });
  return keys.map(k=>({
    id:k.id,
    workspaceId:k.workspaceId,
    name:k.name,
    keyPrefix:k.keyPrefix,
    scopes:Array.isArray(k.scopes)?k.scopes.map(String):[],
    revokedAt:k.revokedAt?k.revokedAt.toISOString():null,
    lastUsedAt:k.lastUsedAt?k.lastUsedAt.toISOString():null,
    createdAt:k.createdAt.toISOString(),
  }));
}

export async function createWorkspaceApiKey(
  actor:{id:string;email:string},
  workspaceId:string,
  raw:unknown,
) {
  const input=z.object({
    name:z.string().trim().min(2).max(80),
    scopes:z.array(z.enum(API_KEY_SCOPES)).min(1),
  }).parse(raw);
  const rawKey='zk_live_'+randomBytes(24).toString('hex');
  const keyPrefix=rawKey.slice(0,14);
  const keyHash=hashWorkspaceApiKey(rawKey);
  const created=await transaction(async client=>{
    const row=await client.workspaceApiKey.create({
      data:{
        workspaceId,
        name:input.name,
        keyPrefix,
        keyHash,
        scopes:input.scopes,
        createdByUserId:actor.id,
      },
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'create api key',target:'workspace_api_key',
      reference:workspaceId,keyId:row.id,keyPrefix,scopes:input.scopes,
    },actor.id);
    return row;
  });
  return {
    id:created.id,
    name:created.name,
    keyPrefix:created.keyPrefix,
    scopes:input.scopes,
    secretKey:rawKey, // Shown once at creation
    createdAt:created.createdAt.toISOString(),
  };
}

export async function revokeWorkspaceApiKey(
  actor:{id:string;email:string},
  workspaceId:string,
  keyId:string,
) {
  return transaction(async client=>{
    const row=await client.workspaceApiKey.findFirst({where:{id:keyId,workspaceId}});
    if(!row)throw new Problem('API key not found.',404);
    const updated=await client.workspaceApiKey.update({
      where:{id:row.id},
      data:{revokedAt:new Date()},
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'revoke api key',target:'workspace_api_key',
      reference:workspaceId,keyId:row.id,
    },actor.id);
    return updated;
  });
}

export async function authenticateWorkspaceApiKey(rawHeader:string|null,requiredScope?:string) {
  if(!rawHeader)throw new Problem('Missing API key.',401);
  const token=rawHeader.replace(/^Bearer\s+/i,'').trim();
  if(!token.startsWith('zk_live_'))throw new Problem('Invalid API key format.',401);
  const row=await db.workspaceApiKey.findFirst({where:{keyHash:{in:workspaceApiKeyCandidates(token)}}});
  if(!row||row.revokedAt)throw new Problem('API key is invalid or revoked.',401);
  const scopes=Array.isArray(row.scopes)?row.scopes.map(String):[];
  if(requiredScope&&!scopes.includes(requiredScope)) {
    throw new Problem(`API key lacks "${requiredScope}" permission.`,403);
  }
  await db.workspaceApiKey.update({where:{id:row.id},data:{lastUsedAt:new Date()}}).catch(()=>{});
  return {workspaceId:row.workspaceId,keyId:row.id,scopes};
}

export async function listWorkspaceWebhooks(workspaceId:string) {
  const [hooks,deliveries]=await Promise.all([
    db.workspaceWebhook.findMany({where:{workspaceId},orderBy:{createdAt:'desc'}}),
    db.webhookDelivery.findMany({where:{workspaceId},orderBy:{createdAt:'desc'},take:50}),
  ]);
  return {
    webhooks:hooks.map(h=>({
      id:h.id,
      workspaceId:h.workspaceId,
      url:h.url,
      events:Array.isArray(h.events)?h.events.map(String):[],
      active:h.active,
      secretPreview:decryptWebhookSecret(h).slice(0,10)+'…',
      createdAt:h.createdAt.toISOString(),
    })),
    deliveries:deliveries.map(d=>({
      id:d.id,
      webhookId:d.webhookId,
      eventId:d.eventId,
      eventType:d.eventType,
      status:d.status,
      httpStatus:d.httpStatus,
      attempts:d.attempts,
      lastError:d.lastError,
      deliveredAt:d.deliveredAt?d.deliveredAt.toISOString():null,
      createdAt:d.createdAt.toISOString(),
    })),
  };
}

export async function createWorkspaceWebhook(
  actor:{id:string;email:string},
  workspaceId:string,
  raw:unknown,
) {
  const input=z.object({
    url:z.url({protocol:/^https?$/}).max(300),
    events:z.array(z.enum(WEBHOOK_EVENTS)).min(1),
  }).parse(raw);
  const {url:safeUrl}=await assertSafeRemoteUrl(input.url,{
    allowHttp:!isCloudProduction(),
    allowUnresolvableTestDomain:true,
    label:'webhook URL',
  });
  const normalizedUrl=safeUrl.toString();
  const secret='whsec_'+randomBytes(24).toString('hex');
  const webhookId=randomUUID();
  const encryptedSecret=encryptWebhookSecret(webhookId,secret);
  const created=await transaction(async client=>{
    const hook=await client.workspaceWebhook.create({
      data:{
        id:webhookId,
        workspaceId,
        url:normalizedUrl,
        secret:encryptedSecret,
        events:input.events,
        active:true,
      },
    });
    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'create outbound webhook',target:'workspace_webhook',
      reference:workspaceId,webhookId:hook.id,events:input.events,
    },actor.id);
    return hook;
  });
  return {
    id:created.id,
    url:created.url,
    events:input.events,
    secret,
    active:created.active,
  };
}

export async function toggleWorkspaceWebhook(
  actor:{id:string;email:string},
  workspaceId:string,
  webhookId:string,
  activeState:boolean,
) {
  const hook=await db.workspaceWebhook.findFirst({where:{id:webhookId,workspaceId},select:{id:true}});
  if(!hook)throw new Problem('Webhook endpoint not found.',404);
  const updated=await db.workspaceWebhook.update({
    where:{id:hook.id},
    data:{active:activeState},
    select:{
      id:true,
      workspaceId:true,
      url:true,
      events:true,
      active:true,
      createdAt:true,
    },
  });
  await save(db,'audit',ref('ZA'),{
    actor:actor.email,actorId:actor.id,action:activeState?'enable webhook':'disable webhook',
    target:'workspace_webhook',reference:workspaceId,webhookId:hook.id,
  },actor.id);
  return updated;
}

async function deliverSingleWebhook(
  deliveryId:string,
  url:string,
  eventId:string,
  eventType:string,
  bodyJson:string,
  signature:string,
  attempts:number,
) {
  let status='FAILED',httpStatus:number|null=null,lastError:string|null=null,deliveredAt:Date|null=null;
  try {
    const res=await safeRemoteRequest(url,{
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        'X-Zyntek-Event-Id':eventId,
        'X-Zyntek-Event-Type':eventType,
        'X-Zyntek-Signature':`sha256=${signature}`,
      },
      body:bodyJson,
      timeoutMs:5000,
      maxBytes:512*1024,
      maxRedirects:0,
      allowHttp:!isCloudProduction(),
      label:'webhook URL',
    });
    httpStatus=res.status;
    if(res.isRedirect) {
      status='RETRYING';
      lastError=`Target returned disallowed redirect HTTP ${res.status}`;
    } else if(res.ok) {
      status='DELIVERED';
      deliveredAt=new Date();
    } else {
      status='RETRYING';
      lastError=`Target responded HTTP ${res.status}`;
    }
  } catch(err) {
    status='RETRYING';
    lastError=err instanceof Problem?err.message:'Webhook delivery unreachable or timed out';
  }
  return db.webhookDelivery.update({
    where:{id:deliveryId},
    data:{
      status,
      httpStatus,
      attempts:attempts+1,
      lastError,
      deliveredAt,
      nextRetryAt:status==='RETRYING'?new Date(Date.now()+60_000):null,
    },
  });
}

export async function emitWorkspaceWebhookEvent(params:{
  workspaceId:string;
  eventId:string;
  eventType:WebhookEventType;
  data:Record<string,unknown>;
}) {
  const hooks=await db.workspaceWebhook.findMany({
    where:{workspaceId:params.workspaceId,active:true},
  });
  const matching=hooks.filter(h=>Array.isArray(h.events)&&h.events.includes(params.eventType));
  if(!matching.length)return [];

  const results=[];
  const envelope={
    eventId:params.eventId,
    eventType:params.eventType,
    workspaceId:params.workspaceId,
    occurredAt:new Date().toISOString(),
    data:params.data,
  };
  const bodyJson=JSON.stringify(envelope);

  for(const hook of matching) {
    const plainSecret=decryptWebhookSecret(hook);
    const signature=signWebhookPayload(plainSecret,params.eventId,bodyJson);
    const existing=await db.webhookDelivery.findUnique({
      where:{webhookId_eventId:{webhookId:hook.id,eventId:params.eventId}},
    });
    if(existing) {
      results.push(existing);
      continue;
    }
    const created=await db.webhookDelivery.create({
      data:{
        webhookId:hook.id,
        workspaceId:params.workspaceId,
        eventId:params.eventId,
        eventType:params.eventType,
        payload:envelope as object,
        signature,
        status:'PENDING',
        attempts:0,
      },
    });
    results.push(await deliverSingleWebhook(
      created.id,
      hook.url,
      params.eventId,
      params.eventType,
      bodyJson,
      signature,
      0,
    ));
  }
  return results;
}

export async function retryWebhookDelivery(workspaceId:string,deliveryId:string) {
  const delivery=await db.webhookDelivery.findFirst({where:{id:deliveryId,workspaceId}});
  if(!delivery)throw new Problem('Webhook delivery not found.',404);
  const hook=await db.workspaceWebhook.findUnique({where:{id:delivery.webhookId}});
  if(!hook)throw new Problem('Webhook configuration missing.',404);
  return deliverSingleWebhook(
    delivery.id,
    hook.url,
    delivery.eventId,
    delivery.eventType,
    JSON.stringify(delivery.payload),
    delivery.signature,
    delivery.attempts,
  );
}
