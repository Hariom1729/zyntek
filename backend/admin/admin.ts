import {z} from 'zod';
import {db,get,list,save,transaction,type RecordData} from '@backend/db/db';
import {permit,Problem,roles} from '@backend/auth/auth';
import {ref,currentRate,quoteBooking,bookingInput,dayInIndia} from '@backend/commerce/commerce';
import {syncOrderRecord,syncWarehouseBookingRecord,writeAuditLog} from '@backend/commerce/normalized-commerce';
import {notifyOrderDispatched} from '@backend/ops/notifications';
import {revalidateStorefront} from '@backend/api/revalidate';
const text=z.string().trim().max(10000);
const short=z.string().trim().max(220);
const title=short.min(1);
const key=z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100);
const money=z.number().min(0).max(10000000);
const percent=z.number().min(0).max(100);
const count=z.number().int().min(0).max(10000000);
const flag=z.boolean();
const image=z.string().max(1500).refine(value=>!value||(/^\/(?!\/)/.test(value)||/^https:\/\//.test(value)),'Use a local path or HTTPS image URL.');
const mediaKey=z.string().regex(/^[a-z0-9_-]{0,100}$/i);
const mediaId=mediaKey.nullable().optional();
const mediaField=z.union([mediaKey,z.array(mediaKey).max(30)]).nullable().optional();
const optionalDate=z.union([z.literal(''),z.iso.date()]).nullable().optional().transform(v=>v||undefined);
const optionalDateTime=z.union([z.literal(''),z.iso.datetime()]).nullable().optional().transform(v=>v||undefined);
const optionalRedirect=z.union([z.literal(''),z.string().regex(/^\/(?!\/)[^\s]*$/)]).nullable().optional().transform(v=>v||undefined);
const linkPath=z.string().max(300).refine(value=>!value||(/^\/(?!\/)/.test(value)||/^https:\/\//.test(value)),'Use a local path or HTTPS URL.');
const optionalFields=z.object({
  title,
  description:text,
  sort:count,
  published:flag,
  featured:flag,
  seoTitle:short,
  seoDescription:text,
  gallery:z.array(image).max(30),
  imageMedia:mediaId,
  thumbnailMedia:mediaId,
  fallbackMedia:mediaId,
  galleryMedia:z.array(mediaKey).max(30).nullable().optional(),
  media:mediaField,
}).partial();
const slot=z.object({title:short.optional(),facility:key,date:z.iso.date(),time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),capacity:count.min(1),published:flag.optional()});
export const schemas:Record<string,z.ZodType<RecordData>>={
  service:optionalFields.extend({title,description:text,group:z.enum(['marketplace-management','growth-services','fulfillment']),fullDescription:text.optional(),
    audience:text.optional(),requirements:text.optional(),price:money.nullable().optional(),checkout:flag.optional(),tax:percent.nullable().optional(),priceType:z.enum(['quote','fixed','starting']),cta:short.optional(),
    benefits:z.array(text).optional(),process:z.array(text).optional(),faqs:z.array(z.object({title,answer:text})).optional()}),
  product:optionalFields.extend({title,description:text,category:short.optional(),sku:short,stock:count,price:money.nullable().optional(),salePrice:money.nullable().optional(),
    scheduledPrice:money.nullable().optional(),scheduledAt:optionalDateTime,tax:percent.nullable().optional(),shipping:money.nullable().optional(),minimum:count.min(1).optional(),
    checkout:flag,quotes:flag,priceType:z.enum(['quote','fixed']),tags:z.array(short).optional(),specifications:text.optional(),benefits:z.array(text).optional(),shippingInfo:text.optional(),returnInfo:text.optional(),
    images:z.array(z.object({url:image,alt:short.optional(),label:short.optional()})).max(20).optional(),
    variants:z.array(z.object({key,title,sku:short,stock:count,price:money.nullable().optional(),imageMedia:mediaId})).max(50).optional()}).superRefine((p,ctx)=>{
      if(p.priceType==='fixed'&&p.price==null) ctx.addIssue({code:'custom',message:'Enter a regular price.',path:['price']});
      if(p.salePrice!=null&&p.price!=null&&p.salePrice>p.price) ctx.addIssue({code:'custom',message:'Sale price must be below the regular price.',path:['salePrice']});
      if(p.variants&&new Set(p.variants.map(v=>v.key)).size!==p.variants.length) ctx.addIssue({code:'custom',message:'Variant keys must be unique.',path:['variants']});
    }),
  warehouse:optionalFields.extend({assistantMetrics:z.array(z.enum(['usable','occupied','empty','percentage','reserved','held','blocked'])).max(7).optional(),title,address:text,contact:short.optional(),open:flag,openingHours:short.optional(),terms:text,restrictions:text,arrival:text,
    tax:percent.nullable().optional(),handling:money.nullable().optional(),inboundRate:money.nullable().optional(),skuRate:money.nullable().optional(),depositPercent:percent.min(1).nullable().optional(),
    dailyArrivals:count.optional(),blackouts:z.array(z.iso.date()).optional(),blockedDates:z.array(z.iso.date()).optional(),
    cutoffHours:count.optional(),minDays:count.min(1).max(365).optional(),maxDays:count.min(1).max(365).optional(),
    units:z.array(z.object({key,title,capacity:count,minimum:count.min(1).optional(),rate:money,period:z.enum(['day','month']).optional()})).max(30).optional(),
    addons:z.array(z.object({key,title,price:money})).max(20).optional()}).superRefine((w,ctx)=>{
      if(w.open&&(!w.address||!w.arrival||!w.terms)) ctx.addIssue({code:'custom',message:'An open warehouse needs a receiving address, arrival instructions and terms.',path:['address']});
      if((w.minDays??1)>(w.maxDays??365)) ctx.addIssue({code:'custom',message:'Maximum duration must exceed minimum duration.',path:['maxDays']});
      if(w.units&&new Set(w.units.map(u=>u.key)).size!==w.units.length) ctx.addIssue({code:'custom',message:'Storage unit keys must be unique.',path:['units']});
    }),
  slot,
  settings:z.object({brand:title,logo:image,phone:short,email:z.email(),address:short,whatsapp:z.string().regex(/^\d{8,16}$/),whatsappEnabled:flag.optional(),gst:short,hero:image,heroAlt:title,headline:title,description:text,
    announcement:short,primaryCTA:title,primaryCTALink:linkPath.optional(),secondaryCTA:title,secondaryCTALink:linkPath.optional(),showPlatforms:flag.optional(),
    heroSlides:z.array(z.object({src:image,alt:short,caption:short.optional()})).max(12).optional(),
    trust:short,finalHeadline:title,about:text,platforms:z.array(short),steps:z.array(short),benefits:z.array(short),
    statistics:z.array(z.object({label:title,value:title})),socials:z.array(z.object({label:title,url:z.url({protocol:/^https$/})})),workflow:z.array(z.object({name:title,detail:short})).max(9).optional(),editorial:z.array(z.object({key:z.enum(['marketplace','catalogue','warehouse','fulfillment']),label:short.optional(),title:short.optional(),description:text.optional(),cta:short.optional()})).max(4).optional(),footerLinks:z.array(z.object({label:title,url:z.string().refine(v=>/^\/(?!\/)/.test(v)||/^https:\/\//.test(v))})).optional()}),
  faq:optionalFields.extend({title,answer:text}),
  testimonial:optionalFields.extend({title,company:short,industry:short.optional(),image:image.optional(),video:image.optional(),rating:count.min(1).max(5),quote:text}),
  category:optionalFields.extend({title}),
  blog:optionalFields.extend({title,body:text,contentType:z.enum(['article','case-study']).optional()}),
  legal:optionalFields.extend({title,body:text}),
  coupon:z.object({type:z.enum(['fixed','percent']),value:money,minimum:money.optional(),applies:z.enum(['all','order','booking']).optional(),
    expires:optionalDate,usageLimit:count.optional(),usedCount:count.optional(),published:flag}).refine(v=>v.type!=='percent'||v.value<=100,'Percentage discount must be 100 or lower.'),
  chatbot:z.object({name:title,welcome:text,avatar:image.optional(),tone:short.optional(),suggestions:z.array(short),voice:flag,voiceName:short.optional(),
    knowledge:z.array(text),retentionDays:count.max(365),hours:short.optional(),handoff:short.optional()}),
  seo:optionalFields.extend({keywords:z.array(short).optional(),socialImage:image.optional(),noindex:flag.optional(),redirect:optionalRedirect}),
  role:z.object({permissions:z.array(z.enum(['warehouse','slot','booking','order','customer','analytics','lead','coupon','service','product','category','faq','testimonial','blog','legal','media','settings','seo','ticket','chatbot','payment','audit','notification','employee','attendance']))}),
  lead:z.object({status:z.enum(['new','contacted','qualified','won','closed']),notes:text.optional()}),
  ticket:z.object({status:z.enum(['open','in-progress','closed']),reply:text.optional()}),
  order:z.object({status:z.enum(['paid','packed','shipped','completed'])}),
};
function preserveMedia(kind:string,before:RecordData|null,cleaned:RecordData) {
  if(!before)return cleaned;
  const fields=kind==='warehouse'?['galleryMedia','previewOnly','assistantMetrics']:kind==='settings'?Object.keys(before).filter(key=>key.endsWith('Media')):['media','images','galleryMedia','imageMedia','avatarMedia','thumbnailMedia','fallbackMedia'];
  return {...Object.fromEntries(fields.filter(field=>before[field]!==undefined).map(field=>[field,before[field]])),...cleaned};
}
const diffFields:[string,string,'money'|'bool'|'number'|'text'][]=[
  ['price','Price','money'],['salePrice','Sale price','money'],['stock','Stock','number'],['tax','GST %','number'],
  ['published','Published','bool'],['featured','Featured','bool'],['sort','Sort order','number'],
  ['title','Title','text'],['value','Discount value','number'],['depositPercent','Deposit %','number'],
  ['handling','Handling fee','money'],['headline','Headline','text'],['showPlatforms','Platform strip','bool'],
];
const fmtINR=(n:unknown)=>n==null?'none':'₹'+new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(Number(n));
const fmtVal=(v:unknown,mode:'money'|'bool'|'number'|'text')=>mode==='money'?fmtINR(v):mode==='bool'?(v?'Published':'Draft'):v==null||v===''?'—':String(v);

export function buildAuditDiff(kind:string,before:RecordData|null,after:RecordData) {
  if(!before)return {summary:`Created ${kind} (${String(after.title??after.headline??'record')})`,changes:[] as {field:string;before:unknown;after:unknown}[]};
  const changes:{field:string;before:unknown;after:unknown}[]=[];
  const lines:string[]=[];
  for(const [field,label,mode] of diffFields){
    const prev=before[field],next=after[field];
    if(prev===next||(prev==null&&next==null))continue;
    if(next===undefined&&prev===undefined)continue;
    changes.push({field,before:prev??null,after:next??null});
    lines.push(`${label} updated from ${fmtVal(prev,mode)} to ${fmtVal(next,mode)}`);
  }
  const summary=lines.length?lines.slice(0,3).join(' · ')+(lines.length>3?` (+${lines.length-3} more)`:''):`Updated ${kind} fields`;
  return {summary,changes};
}

export async function writeEntry(kind:string,rawKey:string,input:unknown,archive=false) {
  const actor=await permit(kind);
  const schema=schemas[kind];
  const recordKey=kind==='coupon'?rawKey.trim().toUpperCase():rawKey;
  if(!schema||!/^[/a-zA-Z0-9_-]{1,120}$/.test(recordKey)) throw new Problem('Invalid record.');
  if(kind==='role'&&(!roles[recordKey]||recordKey==='super-admin')) throw new Problem('This role cannot be edited.');
  const cleaned=archive?{}:schema.parse(input);
  const outcome=await transaction(async client=>{
    const before=await get(kind,recordKey,client);
    if((archive||['lead','ticket','order'].includes(kind))&&!before) throw new Problem('Record not found.',404);
    if(kind==='slot'&&!archive&&!(await get('warehouse',cleaned.facility,client))) throw new Problem('Warehouse not found.');
    if(kind==='order'&&!['paid','packed','shipped','completed'].includes(before!.status)) throw new Problem('Only paid orders can be fulfilled.');
    const data=archive?{...before,archived:true,published:false}:
      ['lead','ticket','order'].includes(kind)?{...before,...cleaned}:preserveMedia(kind,before,cleaned);
    const result=await save(client,kind,recordKey,data,before?.ownerId);
    const diff=archive?{summary:`Archived ${kind} ${recordKey}`,changes:[{field:'archived',before:false,after:true}]}:buildAuditDiff(kind,before,result);
    const price=kind==='product'?{before:before&&{regular:before.price,sale:before.salePrice,scheduled:before.scheduledPrice,active:currentRate(before),variants:before.variants},after:{regular:result.price,sale:result.salePrice,scheduled:result.scheduledPrice,active:currentRate(result),variants:result.variants}}:undefined;
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:archive?'archive':before?'update':'create',target:kind,reference:recordKey,price,summary:diff.summary,changes:diff.changes});
    const normAction=archive?'RECORD_ARCHIVED':kind==='product'&&price&&JSON.stringify(price.before)!==JSON.stringify(price.after)?'PRICE_UPDATED':kind==='order'&&before?.status!==result.status?'ORDER_STATUS_UPDATED':`${kind.toUpperCase()}_${before?'UPDATED':'CREATED'}`;
    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:normAction,
      entityType:kind,
      entityId:recordKey,
      beforeJson:price?.before??before??undefined,
      afterJson:price?.after??result,
    });
    if(kind==='order')await syncOrderRecord(client,result);
    else if(kind==='booking')await syncWarehouseBookingRecord(client,result);
    return {saved:result,orderDispatched:kind==='order'&&before?.status!==result.status&&['shipped','completed'].includes(String(result.status))};
  });
  revalidateStorefront(kind,recordKey);
  if(outcome.orderDispatched)void notifyOrderDispatched(outcome.saved);
  return outcome.saved;
}

export async function patchEntry(kind:string,rawKey:string,partialInput:unknown) {
  const actor=await permit(kind);
  const schema=schemas[kind];
  const recordKey=kind==='coupon'?rawKey.trim().toUpperCase():rawKey;
  if(!schema||!/^[/a-zA-Z0-9_-]{1,120}$/.test(recordKey)) throw new Problem('Invalid record.');
  if(kind==='role'&&(!roles[recordKey]||recordKey==='super-admin')) throw new Problem('This role cannot be edited.');
  if(!partialInput||typeof partialInput!=='object'||Array.isArray(partialInput)) throw new Problem('Invalid update payload.');
  const outcome=await transaction(async client=>{
    const before=await get(kind,recordKey,client);
    if(!before) throw new Problem('Record not found.',404);
    const strip=(obj:RecordData)=>{
      const copy={...obj};
      delete copy.kind;delete copy.key;delete copy.ownerId;delete copy.createdAt;delete copy.updatedAt;delete copy.archived;
      return copy;
    };
    const merged={...strip(before),...(partialInput as RecordData)};
    const cleaned=schema.parse(merged);
    const data=preserveMedia(kind,before,cleaned);
    const saved=await save(client,kind,recordKey,data,before.ownerId);
    const diff=buildAuditDiff(kind,before,saved);
    const price=kind==='product'?{before:{regular:before.price,sale:before.salePrice,scheduled:before.scheduledPrice,active:currentRate(before),variants:before.variants},after:{regular:saved.price,sale:saved.salePrice,scheduled:saved.scheduledPrice,active:currentRate(saved),variants:saved.variants}}:undefined;
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:'update',target:kind,reference:recordKey,price,summary:diff.summary,changes:diff.changes});
    const normAction=kind==='product'&&price&&JSON.stringify(price.before)!==JSON.stringify(price.after)?'PRICE_UPDATED':kind==='order'&&before.status!==saved.status?'ORDER_STATUS_UPDATED':`${kind.toUpperCase()}_UPDATED`;
    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:normAction,
      entityType:kind,
      entityId:recordKey,
      beforeJson:price?.before??before,
      afterJson:price?.after??saved,
    });
    if(kind==='order')await syncOrderRecord(client,saved);
    else if(kind==='booking')await syncWarehouseBookingRecord(client,saved);
    return {saved,orderDispatched:kind==='order'&&before.status!==saved.status&&['shipped','completed'].includes(String(saved.status))};
  });
  revalidateStorefront(kind,recordKey);
  if(outcome.orderDispatched)void notifyOrderDispatched(outcome.saved);
  return outcome.saved;
}
export async function updateBooking(reference:string,input:RecordData) {
  const actor=await permit('booking');
  const data=z.object({action:z.enum(['receive','release','cancel','reschedule']),quantity:count.min(1).optional(),
    note:text.optional(),location:short.optional(),closeInbound:flag.optional(),slot:key.optional()}).parse(input);
  return transaction(async client=>{
    const booking=await get('booking',reference,client);
    if(!booking) throw new Problem('Booking not found.',404);
    if(booking.mapped)throw new Problem('Manage mapped bookings from the warehouse operations page.',409);
    const at=new Date().toISOString(), change:RecordData={...booking};
    const history={type:'',at,quantity:data.quantity,note:data.note,location:data.location};
    switch(data.action) {
      case 'receive': {
        if(!['confirmed','active','rescheduled'].includes(booking.status)||booking.closedInbound||!data.location||!data.quantity||
          (booking.received??0)+data.quantity>booking.quantity) throw new Problem('Enter an available quantity and storage location for this booking.');
        const facility=await get('warehouse',booking.facility,client);
        const unit=facility?.units?.find((u:RecordData)=>u.key===booking.unit);
        const onsite=(await list('booking',client)).filter(row=>row.facility===booking.facility&&row.unit===booking.unit)
          .reduce((sum,row)=>sum+(row.balance??0),0);
        if(!unit||onsite+data.quantity>unit.capacity) throw new Problem('Physical storage capacity would be exceeded.',409);
        change.received=(booking.received??0)+data.quantity;
        change.balance=(booking.balance??0)+data.quantity;
        change.closedInbound=data.closeInbound||change.received===booking.quantity;
        if(change.closedInbound&&change.received<booking.quantity&&!data.note) throw new Problem('Record the discrepancy before closing inbound.');
        change.status='active';
        history.type='Goods received';
        break;
      }
      case 'release':
        if(booking.status!=='active'||!data.quantity||data.quantity>(booking.balance??0)) throw new Problem('The release exceeds the available balance.');
        change.balance=booking.balance-data.quantity;
        change.status=change.balance===0&&booking.closedInbound?'completed':'active';
        history.type=change.status==='completed'?'Final collection':'Partial release';
        break;
      case 'cancel':
        if((booking.received??0)>0||!['pending','confirmed','rescheduled'].includes(booking.status)) throw new Problem('Only unused bookings can be cancelled.');
        change.status='cancelled';
        history.type='Cancelled';
        if(booking.receipt) await save(client,'ticket',ref('ZT'),{title:'Review cancellation refund',reference,status:'open',description:data.note},booking.ownerId);
        break;
      case 'reschedule': {
        if(!['confirmed','rescheduled'].includes(booking.status)||!data.slot) throw new Problem('Select a slot for an unreceived booking.');
        const quote=await quoteBooking(client,bookingInput.parse({...booking,slot:data.slot}),reference,true);
        Object.assign(change,{slot:data.slot,appointmentDate:quote.appointmentDate,time:quote.time,status:'rescheduled'});
        history.type='Appointment rescheduled';
        break;
      }
    }
    change.history=[...(booking.history??[]),history];
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:data.action,target:'booking',reference,quantity:data.quantity});
    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:`BOOKING_${data.action.toUpperCase()}`,
      entityType:'booking',
      entityId:reference,
      beforeJson:{status:booking.status},
      afterJson:{status:change.status,quantity:data.quantity},
    });
    const saved=await save(client,'booking',reference,change,booking.ownerId);
    await syncWarehouseBookingRecord(client,saved);
    return saved;
  });
}
export async function setRole(email:string,role:string) {
  const actor=await permit('team');
  const cleanEmail=email.trim().toLowerCase();
  if(!roles[role]&&!['customer','seller'].includes(role)||cleanEmail===actor.email.toLowerCase()) throw new Problem('Choose a valid role for a different user.');
  return transaction(async client=>{
    const account=await client.user.findUnique({where:{email:cleanEmail}});
    if(!account) throw new Problem('Account not found.',404);
    await client.user.update({where:{email:cleanEmail},data:{role}});
    await client.session.deleteMany({where:{userId:account.id}});
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:'role change',target:'user',reference:cleanEmail,before:account.role,after:role});
    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:'ROLE_CHANGED',
      entityType:'user',
      entityId:account.id,
      beforeJson:{role:account.role},
      afterJson:{role},
    });
  });
}
export async function addMilestone(customerId:string,input:unknown) {
  const actor=await permit('customer');
  const data=z.object({
    service:z.string().max(100),title,quantity:count,unit:title,performedOn:z.iso.date(),notes:text.optional(),
  }).parse(input);
  if(data.performedOn>dayInIndia()) throw new Problem('Use the date the work was performed.');
  return transaction(async client=>{
    if(!await client.user.findUnique({where:{id:customerId},select:{id:true}})) throw new Problem('Customer not found.',404);
    const service=data.service?await get('service',data.service,client):null;
    if(data.service&&!service) throw new Problem('Service not found.',404);
    const milestone=await save(client,'milestone',ref('ZM'),{...data,serviceName:service?.title,status:'delivered'},customerId);
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:'record completed work',target:'milestone',reference:milestone.key});
    return milestone;
  });
}
export async function analytics(start?:string,end?:string) {
  const [events,bookings,orders,payments,leads,warehouses,chats,tickets,milestones]=await Promise.all(
    ['event','booking','order','payment','lead','warehouse','conversation','ticket','milestone'].map(kind=>list(kind)));
  const inRange=(record:RecordData)=> {const day=record.performedOn??dayInIndia(new Date(record.createdAt));return (!start||day>=start)&&(!end||day<=end);};
  const e=events.filter(inRange), b=bookings.filter(inRange), o=orders.filter(inRange), p=payments.filter(inRange), l=leads.filter(inRange);
  const series=(rows:RecordData[],value:(record:RecordData)=>number=()=>1)=>{
    const totals=new Map<string,number>();
    for(const row of rows) {
      const day=dayInIndia(new Date(row.createdAt));
      totals.set(day,(totals.get(day)??0)+value(row));
    }
    return [...totals.entries()].sort(([a],[b])=>a.localeCompare(b)).slice(-30);
  };
  const unique=new Set(e.map(row=>row.visitor)), visitorSessions=new Map<string,Set<string>>();
  for(const row of e) {
    if(!visitorSessions.has(row.visitor)) visitorSessions.set(row.visitor,new Set());
    visitorSessions.get(row.visitor)!.add(row.session);
  }
  const paid=b.filter(row=>row.paidAt);
  const confirmed=paid.filter(row=>row.status!=='resolution');
  const acquisition=Object.entries(e.reduce<Record<string,number>>((acc,row)=>({...acc,[row.source||'Direct']:(acc[row.source||'Direct']??0)+1}),{})).sort((a,b)=>b[1]-a[1]);
  const revenue=p.reduce((sum,row)=>sum+row.amount,0), refunds=p.reduce((sum,row)=>sum+row.refunded,0);
  const customerBookings=new Map<string|null,number>();
  for(const booking of confirmed) customerBookings.set(booking.ownerId,(customerBookings.get(booking.ownerId)??0)+1);
  const group=(rows:RecordData[],field:string)=>Object.entries(rows.reduce<Record<string,number>>((acc,row)=>{
    const value=row[field]||'Unknown';
    acc[value]=(acc[value]??0)+1;
    return acc;
  },{})).sort((a,b)=>b[1]-a[1]).slice(0,12);
  return {
    counts:{visitors:unique.size,sessions:new Set(e.map(row=>row.session)).size,returning:[...visitorSessions.values()].filter(s=>s.size>1).length,
      pageViews:e.filter(row=>row.type==='page_view').length,leads:l.length,quotes:l.filter(row=>row.source==='quote').length,
      bookings:b.length,payments:p.length,confirmed:confirmed.length,checkins:confirmed.filter(row=>row.received>0).length,
      orders:o.length,chats:chats.filter(inRange).length,tickets:tickets.filter(inRange).length,
      anonymousVisitors:new Set(e.filter(row=>!row.ownerId).map(row=>row.visitor)).size,
      registeredVisitors:new Set(e.filter(row=>row.ownerId).map(row=>row.ownerId)).size,
      productSearches:e.filter(row=>row.type==='product_search').length,abandonedBookings:b.filter(row=>row.status==='expired').length,
      repeatCustomers:[...customerBookings.values()].filter(n=>n>1).length,
      arrivals:bookings.filter(row=>['confirmed','rescheduled'].includes(row.status)).length,revenue,refunds,averageOrder:p.length?Math.round(revenue/p.length):0},
    acquisition,topPages:group(e.filter(row=>row.type==='page_view'),'path'),topServices:group(e.filter(row=>row.type==='service_view'),'path'),
    topProducts:group(e.filter(row=>row.type==='product_view'),'path'),devices:group(e,'device'),
    visitorsByDay:series(e.filter(row=>row.type==='page_view')),
    bookingsByDay:series(b),leadsByDay:series(l),revenueByDay:series(p,row=>row.amount),
    customerStatus:group([...l,...b,...o],'status'),
    capacity:warehouses.map(w=>({title:w.title,onsite:bookings.filter(row=>row.facility===w.key).reduce((sum,row)=>sum+(row.balance??0),0),
      capacity:w.units?.reduce((sum:number,u:RecordData)=>sum+u.capacity,0)??0})),
    funnel:[e.filter(row=>row.type==='availability').length,e.filter(row=>row.type==='warehouse_quote').length,b.length,paid.length,confirmed.filter(row=>row.received>0).length],
    delivered:Object.entries(milestones.filter(inRange).reduce<Record<string,number>>((totals,row)=>{
      totals[row.unit]=(totals[row.unit]??0)+row.quantity;
      return totals;
    },{})),
    records:[...b,...o,...p,...l,...milestones.filter(inRange)],
  };
}
