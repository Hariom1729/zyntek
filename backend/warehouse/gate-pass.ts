import {createHmac} from 'node:crypto';
import {CryptoConfigError,getGatePassDevFallbackSecret,safeEqual} from '@backend/db/crypto';
import {db,get,type Row,type Store} from '@backend/db/db';
import {isCloudProduction} from '@backend/ops/env';
import {indiaDate} from '@shared/space-shared';

export type GatePassPayload={
  id:string;
  type:'booking'|'asn'|'dock';
  ref:string;
  warehouse:string;
  warehouseName:string;
  holder:string;
  bays:string[];
  dockWindow?:string;
  vehicle?:string;
  validFrom:string;
  validUntil:string;
};

export type GatePassVerification={
  valid:boolean;
  status:'authorized'|'expired'|'cancelled'|'invalid';
  reason:string;
  pass?:GatePassPayload;
  liveStatus?:string;
};

function gatePassSecret():string|Buffer {
  const configured=process.env.GATE_PASS_SECRET?.trim()||process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if(configured)return configured;
  if(isCloudProduction()) {
    throw new CryptoConfigError('GATE_PASS_SECRET is required in cloud production.');
  }
  return getGatePassDevFallbackSecret();
}

const computeSig=(encoded:string)=>
  createHmac('sha256',gatePassSecret()).update(encoded).digest('hex');

/** Signs a tamper-evident gate pass payload into a compact ZGP1 token. */
export function signGatePass(payload:GatePassPayload):string {
  const canonical=JSON.stringify(payload);
  const encoded=Buffer.from(canonical,'utf8').toString('base64url');
  const sig=computeSig(encoded);
  return `ZGP1.${encoded}.${sig}`;
}

/** Verifies HMAC-SHA256 signature and date validity window without touching the database. */
export function verifyGatePassToken(token:string,today=indiaDate()):{ok:boolean;reason?:string;payload?:GatePassPayload} {
  const trimmed=(token??'').trim();
  const parts=trimmed.split('.');
  if(parts.length!==3||parts[0]!=='ZGP1'||!parts[1]||!/^[0-9a-f]{64}$/i.test(parts[2])){
    return {ok:false,reason:'Invalid gate pass token format.'};
  }
  const [,encoded,providedHex]=parts;
  const expectedHex=computeSig(encoded);
  if(!safeEqual(providedHex.toLowerCase(),expectedHex.toLowerCase())){
    return {ok:false,reason:'Gate pass signature mismatch. Token may be altered.'};
  }
  let payload:GatePassPayload;
  try{
    payload=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8')) as GatePassPayload;
  }catch{
    return {ok:false,reason:'Corrupted gate pass payload.'};
  }
  if(!payload?.id||!payload?.ref||!payload?.warehouse||!payload?.validFrom||!payload?.validUntil){
    return {ok:false,reason:'Incomplete gate pass fields.'};
  }
  if(today>payload.validUntil){
    return {ok:false,reason:`Pass expired on ${payload.validUntil}.`,payload};
  }
  return {ok:true,payload};
}

/** Full live verification against database records (booking, ASN, or dock appointment). */
export async function verifyGatePassLive(inputTokenOrRef:string,client:Store=db):Promise<GatePassVerification> {
  const input=(inputTokenOrRef??'').trim();
  if(!input){
    return {valid:false,status:'invalid',reason:'Enter or scan a ZGP1 gate pass token or booking/ASN reference.'};
  }
  let token=input;
  if(!input.startsWith('ZGP1.')){
    const upper=input.toUpperCase();
    const record=
      (await get('booking',upper,client))??
      (await get('asn',upper,client))??
      (await get('dock_appointment',upper,client));
    if(!record){
      return {valid:false,status:'invalid',reason:`No booking, ASN, or dock record found for ${upper}.`};
    }
    if(record.gatePassToken){
      token=String(record.gatePassToken);
    }else{
      token=buildGatePassFromRecord(record).token;
    }
  }

  const sigCheck=verifyGatePassToken(token);
  if(!sigCheck.ok||!sigCheck.payload){
    const isDateExpired=sigCheck.reason?.includes('expired');
    return {
      valid:false,
      status:isDateExpired?'expired':'invalid',
      reason:sigCheck.reason??'Gate pass verification failed.',
      pass:sigCheck.payload,
    };
  }

  const pass=sigCheck.payload;
  const kind=pass.type==='booking'?'booking':pass.type==='asn'?'asn':'dock_appointment';
  const record=await get(kind,pass.ref,client);
  if(!record){
    return {valid:false,status:'invalid',reason:`Backing ${pass.type} record ${pass.ref} no longer exists.`,pass};
  }
  const liveStatus=String(record.status||'');
  const blockedStatuses=new Set(['cancelled','expired','refunded','payment_failed','CANCELLED']);
  if(blockedStatuses.has(liveStatus)){
    return {valid:false,status:'cancelled',reason:`${pass.ref} is currently marked "${liveStatus}".`,pass,liveStatus};
  }
  return {
    valid:true,
    status:'authorized',
    reason:`Authorized for ${pass.warehouseName} (${pass.type.toUpperCase()} · ${pass.ref}).`,
    pass,
    liveStatus,
  };
}

export function buildBookingGatePass(booking:Row):{payload:GatePassPayload;token:string} {
  const dockWindow=booking.appointmentDate&&booking.time?`${booking.appointmentDate} · ${booking.time} IST`:undefined;
  const payload:GatePassPayload={
    id:`GP-${booking.key}`,
    type:'booking',
    ref:booking.key,
    warehouse:booking.facility,
    warehouseName:booking.facilityName??booking.facility,
    holder:booking.company||booking.name||'Seller',
    bays:Array.isArray(booking.positionCodes)?booking.positionCodes:[],
    dockWindow,
    validFrom:booking.start||indiaDate(),
    validUntil:booking.end||indiaDate(),
  };
  return {payload,token:signGatePass(payload)};
}

function buildGatePassFromRecord(record:Row):{payload:GatePassPayload;token:string} {
  if(record.kind==='asn'||String(record.key).startsWith('ASN-')){
    const payload:GatePassPayload={
      id:`GP-${record.key}`,
      type:'asn',
      ref:record.key,
      warehouse:record.warehouse,
      warehouseName:record.warehouseName??record.warehouse,
      holder:record.company||record.ownerEmail||'Seller',
      bays:Array.isArray(record.bays)?record.bays:[],
      dockWindow:record.dockWindow,
      vehicle:record.vehicleNumber||record.awbNumber,
      validFrom:record.expectedArrival||indiaDate(),
      validUntil:record.expectedArrival||indiaDate(),
    };
    return {payload,token:signGatePass(payload)};
  }
  if(record.kind==='dock_appointment'||String(record.key).startsWith('DK-')){
    const payload:GatePassPayload={
      id:`GP-${record.key}`,
      type:'dock',
      ref:record.key,
      warehouse:record.warehouse,
      warehouseName:record.warehouseName??record.warehouse,
      holder:record.company||'Carrier',
      bays:record.dock?[record.dock]:[],
      dockWindow:`${record.date} · ${record.startTime}–${record.endTime} IST`,
      vehicle:record.vehicleNumber,
      validFrom:record.date||indiaDate(),
      validUntil:record.date||indiaDate(),
    };
    return {payload,token:signGatePass(payload)};
  }
  return buildBookingGatePass(record);
}
