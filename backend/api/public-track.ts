import {createHmac} from 'node:crypto';
import {z} from 'zod';
import {clearThrottleKey,isThrottleExceeded,Problem,recordThrottleHit} from '@backend/auth/auth';
import {getPublicTrackSecret,safeEqual} from '@backend/db/crypto';
import {db,get,list,type Row} from '@backend/db/db';
import {decryptOrderPii,decryptUserPhone,decryptWarehouseBookingPii} from '@backend/db/pii';

export const publicTrackInputSchema=z.object({
  referenceId:z.string().trim().min(3,'Enter a valid booking or order reference ID.').max(80),
  verificationHint:z.string().trim().min(3,'Enter the last 4 phone digits or registered email address.').max(180),
});

export type PublicTrackMilestone={
  id:string;
  label:string;
  done:boolean;
  active:boolean;
  detail:string;
};

export type PublicTrackResult={
  type:'booking'|'order';
  reference:string;
  status:string;
  verifiedPayment:boolean;
  maskedCustomer:{name:string;contact:string};
  facilityName:string|null;
  facilityCity:string|null;
  positionCodes:string[];
  dates:{start?:string;end?:string;appointmentDate?:string;time?:string}|null;
  carrier:string|null;
  trackingCode:string|null;
  milestones:PublicTrackMilestone[];
  summaryAmountInr:number|null;
  receiptDownloadUrl:string|null;
};

function signPayload(data:string) {
  return createHmac('sha256',getPublicTrackSecret()).update(data).digest('base64url');
}

export function createPublicTrackReceiptToken(payload:{kind:'booking'|'payment';key:string;exp?:number}) {
  const exp=payload.exp??Date.now()+15*60_000;
  const encoded=Buffer.from(JSON.stringify({kind:payload.kind,key:payload.key,exp})).toString('base64url');
  return `${encoded}.${signPayload(encoded)}`;
}

export function verifyPublicTrackReceiptToken(token:string):{kind:'booking'|'payment';key:string;exp:number} {
  const parts=token.split('.');
  if(parts.length!==2)throw new Problem('Invalid receipt download link.',403);
  const [encoded,sig]=parts;
  const expected=signPayload(encoded);
  if(!safeEqual(sig,expected)) {
    throw new Problem('Invalid or expired receipt link.',403);
  }
  const parsed=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8')) as {kind:'booking'|'payment';key:string;exp:number};
  if(!parsed||!['booking','payment'].includes(parsed.kind)||!parsed.key||!Number.isFinite(parsed.exp)||parsed.exp<Date.now()) {
    throw new Problem('This receipt link has expired. Verify your tracking reference again.',403);
  }
  return parsed;
}

export function maskName(name?:string|null) {
  const clean=String(name??'').trim();
  if(!clean)return 'Verified ZYNTEK Client';
  return clean.split(/\s+/).map(part=>{
    if(part.length<=2)return part[0]+'*';
    return part[0]+'*'.repeat(Math.min(4,part.length-2))+part.at(-1);
  }).join(' ');
}

export function maskPhone(phone?:string|null) {
  const digits=String(phone??'').replace(/\D/g,'');
  if(digits.length<4)return '';
  return '••••••'+digits.slice(-4);
}

export function maskEmail(email?:string|null) {
  const clean=String(email??'').trim().toLowerCase();
  const at=clean.indexOf('@');
  if(at<=0)return '';
  const local=clean.slice(0,at);
  const domain=clean.slice(at+1);
  return `${local[0]}${'*'.repeat(Math.min(4,Math.max(2,local.length-1)))}${local.length>2?local.at(-1):''}@${domain}`;
}

function buildBookingMilestones(row:Row):PublicTrackMilestone[] {
  const status=String(row.status??'pending').toLowerCase();
  const hasConfirmed=['confirmed','rescheduled','active','completed'].includes(status);
  const hasPositions=Array.isArray(row.positionCodes)&&row.positionCodes.length>0;
  const isActive=['active','completed'].includes(status)||Number(row.received??0)>0;
  const isCompleted=status==='completed';
  const cancelled=status==='cancelled';
  if(cancelled) {
    return [
      {id:'confirmed',label:'Reservation Created',done:true,active:false,detail:row.key},
      {id:'assigned',label:'Cancelled',done:true,active:true,detail:String(row.note||'Reservation cancelled')},
    ];
  }
  return [
    {
      id:'confirmed',
      label:'Confirmed',
      done:hasConfirmed,
      active:!hasConfirmed,
      detail:hasConfirmed?'Payment & reservation verified':'Awaiting confirmation',
    },
    {
      id:'assigned',
      label:'Bay Assigned',
      done:hasConfirmed&&(hasPositions||!!row.facilityName),
      active:hasConfirmed&&!isActive,
      detail:hasPositions?`${row.positionCodes.slice(0,4).join(', ')}${row.positionCodes.length>4?' +'+(row.positionCodes.length-4):''}`:(row.unitTitle??'Facility bay allocation'),
    },
    {
      id:'active',
      label:'Active Storage',
      done:isActive,
      active:isActive&&!isCompleted,
      detail:isActive?`In storage (${row.received??0} received)`:(row.appointmentDate?`Receiving scheduled ${row.appointmentDate}`:'Scheduled for intake'),
    },
    {
      id:'completed',
      label:'Completed',
      done:isCompleted,
      active:isCompleted,
      detail:isCompleted?'Storage term closed cleanly':(row.end?`Active until ${row.end}`:'Completion pending'),
    },
  ];
}

function buildOrderMilestones(row:Row):PublicTrackMilestone[] {
  const status=String(row.status??'pending').toLowerCase();
  const paid=['paid','packed','shipped','completed'].includes(status);
  const packed=['packed','shipped','completed'].includes(status);
  const shipped=['shipped','completed'].includes(status);
  const completed=status==='completed';
  return [
    {id:'confirmed',label:'Order Confirmed',done:paid,active:!paid,detail:paid?'Payment verified':'Pending payment confirmation'},
    {id:'packed',label:'Packed at Warehouse',done:packed,active:paid&&!packed,detail:packed?'Carton sealed & QC stamped':'Preparing items in fulfillment center'},
    {id:'dispatched',label:'Dispatched',done:shipped,active:packed&&!shipped,detail:shipped?`${row.carrier||'Partner Courier'}${row.tracking?' · '+row.tracking:''}`:'Awaiting carrier pickup'},
    {id:'completed',label:'Delivered',done:completed,active:completed,detail:completed?'Delivered to destination':'In transit to delivery address'},
  ];
}

function collectVerificationContacts(row:Row,accountEmail?:string|null,profile?:Row|null) {
  const emails=new Set<string>();
  const phones:string[]=[];
  const candidatesEmail=[row.email,row.invoice?.customerEmail,accountEmail];
  for(const item of candidatesEmail) {
    if(typeof item==='string'&&item.includes('@'))emails.add(item.trim().toLowerCase());
  }
  const candidatesPhone=[row.phone,row.contact,row.emergency,profile?.phone];
  for(const item of candidatesPhone) {
    if(typeof item==='string') {
      const digits=item.replace(/\D/g,'');
      if(digits.length>=4)phones.push(digits);
      if(item.includes('@'))emails.add(item.trim().toLowerCase());
    }
  }
  return {emails,phones};
}

export async function lookupPublicTracking(raw:unknown):Promise<PublicTrackResult> {
  const parsed=publicTrackInputSchema.parse(raw);
  const refInput=parsed.referenceId.trim();
  const refThrottleKey='track-ref-fail:'+refInput.toUpperCase();
  if(await isThrottleExceeded(refThrottleKey,5)) {
    throw new Problem('Too many failed verification attempts for this reference. Please try again later.',429);
  }
  const candidates=[refInput,refInput.toUpperCase()];

  let row:Row|null=null;
  let type:'booking'|'order'='booking';

  for(const candidate of candidates) {
    const rawNormB=await db.warehouseBooking.findUnique({
      where:{bookingKey:candidate},
      include:{allocations:true,payments:true},
    });
    const normB=rawNormB?decryptWarehouseBookingPii(rawNormB):null;
    const legB=await get('booking',candidate);
    if(normB||legB){
      row=normB
        ?({
          ...(legB??{}),
          key:normB.bookingKey,
          ownerId:normB.userId,
          status:legB?.status??normB.status.toLowerCase(),
          facility:normB.warehouseKey,
          facilityName:normB.facilityName??legB?.facilityName,
          start:normB.startDate.toISOString().slice(0,10),
          end:normB.endDate.toISOString().slice(0,10),
          amount:normB.payments[0]?.amountPaise??legB?.amount??normB.totalPaise,
          total:normB.totalPaise,
          name:normB.customerName??legB?.name,
          company:normB.companyName??legB?.company,
          email:normB.customerEmail??legB?.email,
          phone:normB.customerPhone??legB?.phone,
          receipt:normB.receiptNumber??normB.payments[0]?.receiptNumber??legB?.receipt,
          razorpayPaymentId:normB.payments[0]?.razorpayPaymentId??legB?.razorpayPaymentId,
          receivingAddress:normB.receivingAddress??legB?.receivingAddress,
          appointmentDate:normB.appointmentDate??legB?.appointmentDate,
          time:normB.appointmentTime??legB?.time,
          positionCodes:Array.isArray(normB.positionCodes)?normB.positionCodes.map(String):normB.allocations.map(a=>a.position),
        } as Row)
        :legB;
      type='booking';
      break;
    }
    const rawNormO=await db.order.findUnique({
      where:{orderNumber:candidate},
      include:{payments:true,items:true},
    });
    const normO=rawNormO?decryptOrderPii(rawNormO):null;
    const legO=await get('order',candidate);
    if(normO||legO){
      row=normO
        ?({
          ...(legO??{}),
          key:normO.orderNumber,
          ownerId:normO.userId,
          status:legO?.status??normO.status.toLowerCase(),
          amount:normO.totalPaise,
          total:normO.totalPaise,
          email:normO.customerEmail??legO?.email,
          phone:normO.customerPhone??legO?.phone,
          receipt:normO.receiptNumber??normO.payments[0]?.receiptNumber??legO?.receipt,
          razorpayPaymentId:normO.payments[0]?.razorpayPaymentId??legO?.razorpayPaymentId,
          carrier:normO.carrier??legO?.carrier,
          tracking:normO.trackingCode??legO?.tracking,
        } as Row)
        :legO;
      type='order';
      break;
    }
  }

  if(!row) {
    await recordThrottleHit(refThrottleKey,900);
    throw new Problem('No matching booking or order found for that reference and verification hint.',404);
  }

  const [account,profile,allocations]=await Promise.all([
    row.ownerId?db.user.findUnique({where:{id:row.ownerId},select:{id:true,email:true,phone:true,name:true}}):Promise.resolve(null),
    row.ownerId?get('profile',row.ownerId):Promise.resolve(null),
    type==='booking'
      ?db.storageAllocation.findMany({where:{bookingKey:row.key},select:{position:true,warehouse:true}})
      :Promise.resolve([]),
  ]);

  const accountPhone=account?decryptUserPhone(account):null;
  const {emails,phones}=collectVerificationContacts(
    row,
    account?.email,
    profile??(accountPhone?({phone:accountPhone} as unknown as Row):null),
  );
  if(accountPhone) {
    const digits=accountPhone.replace(/\D/g,'');
    if(digits.length>=4)phones.push(digits);
  }
  const hint=parsed.verificationHint.trim();
  const hintLower=hint.toLowerCase();
  const hintDigits=hint.replace(/\D/g,'');

  const emailMatched=hint.includes('@')&&emails.has(hintLower);
  const phoneMatched=hintDigits.length===4&&phones.some(digits=>digits.endsWith(hintDigits));

  if(!emailMatched&&!phoneMatched) {
    await recordThrottleHit(refThrottleKey,900);
    throw new Problem('No matching booking or order found for that reference and verification hint.',404);
  }
  await clearThrottleKey(refThrottleKey).catch(()=>{});

  const maskedContact=phoneMatched
    ?maskPhone(phones[0])
    :(maskEmail([...emails][0])||maskPhone(phones[0])||'Verified');

  const rawAmount=Number(row.amount??row.total??row.invoice?.total??0);
  const summaryAmountInr=Number.isFinite(rawAmount)&&rawAmount>0?Math.round(rawAmount)/100:null;
  const verifiedPayment=Boolean(
    row.razorpayPaymentId||
    row.receipt||
    ['confirmed','active','paid','packed','shipped','completed','rescheduled'].includes(String(row.status??'').toLowerCase()),
  );

  let receiptDownloadUrl:string|null=null;
  if(verifiedPayment) {
    if(type==='booking'&&row.receipt&&row.receivingAddress) {
      receiptDownloadUrl=`/api/public/track-receipt?token=${encodeURIComponent(createPublicTrackReceiptToken({kind:'booking',key:row.key}))}`;
    } else if(row.receipt) {
      let matchedPayment:Row|undefined;
      if(row.ownerId) {
        const payments=await list('payment',db,row.ownerId);
        matchedPayment=payments.find(p=>p.receipt===row.receipt||p.reference===row.key);
      } else {
        const razorpayPayKey=typeof row.razorpayPaymentId==='string'&&row.razorpayPaymentId.trim()?row.razorpayPaymentId.trim():null;
        if(razorpayPayKey) {
          const direct=await get('payment',razorpayPayKey);
          if(direct&&(direct.receipt===row.receipt||direct.reference===row.key))matchedPayment=direct;
        }
      }
      if(matchedPayment) {
        receiptDownloadUrl=`/api/public/track-receipt?token=${encodeURIComponent(createPublicTrackReceiptToken({kind:'payment',key:matchedPayment.key}))}`;
      }
    }
  }

  const posSet=new Set<string>([
    ...(Array.isArray(row.positionCodes)?row.positionCodes.map((c:unknown)=>String(c)):[]),
    ...allocations.map(a=>a.position),
  ]);

  const cityMatch=String(row.receivingAddress??row.facilityName??'').match(/\b(Ranchi|Bengaluru|Bangalore|Mumbai|Delhi|Hyderabad|Kolkata)\b/i);

  return {
    type,
    reference:row.key,
    status:String(row.status??'pending'),
    verifiedPayment,
    maskedCustomer:{
      name:maskName(row.name??account?.name??row.company),
      contact:maskedContact,
    },
    facilityName:type==='booking'?(row.facilityName??row.facility??null):'ZYNTEK Fulfillment Center',
    facilityCity:cityMatch?.[1]??null,
    positionCodes:[...posSet],
    dates:type==='booking'
      ?{start:row.start,end:row.end,appointmentDate:row.appointmentDate,time:row.time}
      :null,
    carrier:type==='order'?(row.carrier??'ZYNTEK Dispatch Partner'):null,
    trackingCode:type==='order'?(row.tracking??null):null,
    milestones:type==='booking'?buildBookingMilestones(row):buildOrderMilestones(row),
    summaryAmountInr,
    receiptDownloadUrl,
  };
}
