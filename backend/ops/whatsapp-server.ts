import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {db,get,save} from '@backend/db/db';
import {isCloudProduction} from './env';
import {sendTransactionalNotification} from './notifications';
import {revalidateStorefront} from '@backend/api/revalidate';
import {normalizeWhatsAppDigits,formatWhatsAppE164} from '@shared/whatsapp-shared';
import {Problem} from '@backend/auth/auth';

export type WhatsAppProviderMode='CLOUD_API'|'MSG91_FALLBACK'|'DEV_OUTBOX'|'UNCONFIGURED';

export type WhatsAppStatusSnapshot={
  providerMode:WhatsAppProviderMode;
  cloudApiConfigured:boolean;
  phoneNumberIdMasked:string|null;
  apiVersion:string;
  defaultCountryCode:string;
  msg91Configured:boolean;
  storefrontNumber:string;
  storefrontEnabled:boolean;
  recentCounts:{
    total:number;
    sent:number;
    simulatedDev:number;
    failed:number;
  };
};

function maskId(raw:string|undefined):string|null {
  const v=(raw??'').trim();
  if(!v)return null;
  if(v.length<=6)return `${v.slice(0,2)}••••`;
  return `${v.slice(0,4)}••••${v.slice(-3)}`;
}

export function getWhatsAppApiConfig() {
  const accessToken=(process.env.WHATSAPP_ACCESS_TOKEN||process.env.WHATSAPP_API_TOKEN||process.env.WHATSAPP_TOKEN||'').trim();
  const phoneNumberId=(process.env.WHATSAPP_PHONE_NUMBER_ID||process.env.WHATSAPP_PHONE_ID||'').trim();
  const apiVersion=(process.env.WHATSAPP_API_VERSION||'v21.0').trim()||'v21.0';
  const defaultCountryCode=(process.env.WHATSAPP_DEFAULT_COUNTRY_CODE||'91').replace(/\D/g,'')||'91';
  const msg91Configured=Boolean(process.env.MSG91_AUTH_KEY?.trim()&&process.env.MSG91_TEMPLATE_ID?.trim());
  const cloudApiConfigured=Boolean(accessToken&&phoneNumberId);
  const providerMode:WhatsAppProviderMode=cloudApiConfigured
    ?'CLOUD_API'
    :msg91Configured
      ?'MSG91_FALLBACK'
      :!isCloudProduction()
        ?'DEV_OUTBOX'
        :'UNCONFIGURED';
  return {
    accessToken,
    phoneNumberId,
    apiVersion,
    defaultCountryCode,
    cloudApiConfigured,
    msg91Configured,
    providerMode,
  };
}

export async function getWhatsAppStatus():Promise<WhatsAppStatusSnapshot> {
  const cfg=getWhatsAppApiConfig();
  const [site,grouped]=await Promise.all([
    get('settings','website'),
    db.notificationLog.groupBy({
      by:['status'],
      where:{channel:'WHATSAPP'},
      _count:true,
    }),
  ]);
  const counts={total:0,sent:0,simulatedDev:0,failed:0};
  for(const row of grouped) {
    counts.total+=row._count;
    if(row.status==='SENT')counts.sent+=row._count;
    else if(row.status==='SIMULATED_DEV')counts.simulatedDev+=row._count;
    else if(row.status==='FAILED'||row.status==='DEAD_LETTER')counts.failed+=row._count;
  }
  return {
    providerMode:cfg.providerMode,
    cloudApiConfigured:cfg.cloudApiConfigured,
    phoneNumberIdMasked:maskId(cfg.phoneNumberId),
    apiVersion:cfg.apiVersion,
    defaultCountryCode:cfg.defaultCountryCode,
    msg91Configured:cfg.msg91Configured,
    storefrontNumber:String(site?.whatsapp??''),
    storefrontEnabled:site?.whatsappEnabled!==false,
    recentCounts:counts,
  };
}

export async function sendWhatsAppMessage(params:{
  recipient:string;
  eventType:string;
  subject:string;
  text:string;
  idempotencyKey?:string;
  payload?:Record<string,unknown>;
}) {
  const cfg=getWhatsAppApiConfig();
  const e164=formatWhatsAppE164(params.recipient,cfg.defaultCountryCode);
  if(!e164)throw new Problem('Enter a valid 10-digit Indian or international WhatsApp phone number.',400);

  return sendTransactionalNotification({
    idempotencyKey:params.idempotencyKey??`wa:${params.eventType}:${randomUUID()}`,
    channel:'WHATSAPP',
    recipient:e164,
    eventType:params.eventType,
    subject:params.subject,
    text:params.text,
    whatsappText:params.text,
    payload:{
      ...(params.payload??{}),
      apiVersion:cfg.apiVersion,
      providerMode:cfg.providerMode,
    },
  });
}

export async function sendTestWhatsApp(actor:{id:string;email:string},raw:unknown) {
  const input=z.object({
    phone:z.string().trim().min(8).max(24),
    message:z.string().trim().max(600).optional(),
  }).parse(raw);

  const cfg=getWhatsAppApiConfig();
  const digits=normalizeWhatsAppDigits(input.phone,cfg.defaultCountryCode);
  if(!digits)throw new Problem('Enter a valid WhatsApp phone number (e.g. 9876543210 or +919876543210).',400);

  const text=input.message?.trim()||
    `ZYNTEK Admin Test Alert: WhatsApp integration is active (${cfg.providerMode}). Sent by ${actor.email} at ${new Date().toISOString()}.`;

  const dispatched=await sendWhatsAppMessage({
    recipient:digits,
    eventType:'admin_whatsapp_test',
    subject:'ZYNTEK Admin WhatsApp Test',
    text,
    payload:{triggeredBy:actor.email,actorId:actor.id,test:true},
  });
  const log=dispatched?.log??null;

  return {
    ok:Boolean(log&&(log.status==='SENT'||log.status==='SIMULATED_DEV')),
    status:log?.status??'FAILED',
    providerMode:cfg.providerMode,
    recipient:`+${digits}`,
    logId:log?.id??null,
    providerMessageId:log?.providerMessageId??null,
    lastError:log?.lastError??null,
  };
}

export async function updateWhatsAppSettings(actor:{id:string;email:string},raw:unknown) {
  const input=z.object({
    whatsapp:z.string().trim().min(8).max(20),
    whatsappEnabled:z.boolean(),
  }).parse(raw);

  const cfg=getWhatsAppApiConfig();
  const normalized=normalizeWhatsAppDigits(input.whatsapp,cfg.defaultCountryCode);
  if(!normalized)throw new Problem('Enter a valid WhatsApp number (8-15 digits, e.g. 919876543210 or 9876543210).',400);

  const existing=await get('settings','website');
  if(!existing)throw new Problem('Website settings record not found.',404);

  const updated=await save(db,'settings','website',{
    ...existing,
    whatsapp:normalized,
    whatsappEnabled:input.whatsappEnabled,
  },existing.ownerId);

  revalidateStorefront('settings','website');

  return {
    ok:true,
    whatsapp:String(updated.whatsapp),
    whatsappEnabled:updated.whatsappEnabled!==false,
    updatedBy:actor.email,
  };
}
