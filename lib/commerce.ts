import {acceptMappedCapture,failMappedPayment,onMappedRefund,ownedSpaceHold,prepareSpacePayment} from './warehouse-spaces';
import {buildFrozenInvoiceSnapshot} from './invoice-snapshot';
import {
  attemptRouteTransfersForOrder,
  computeOrderItemSplitsForCapture,
  createSellerPayoutLedgersForOrder,
  reverseOrderSellerPayouts,
  triggerRouteReversalsSafe,
} from './marketplace-payouts';
import {notifyBookingConfirmed,notifyOrderConfirmed} from './notifications';
import {syncOrderRecord,syncPaymentTransactionRecord,syncWarehouseBookingRecord,writeAuditLog} from './normalized-commerce';
import {assertRazorpayHmac,createRazorpayOrderApi,getRazorpayConfig,razorpayApiRequest,signLocalSandboxPayment,verifyLocalSandboxPayment} from './razorpay-server';
import {revalidateStorefront} from './revalidate';
import {getSiteConfig} from './site-config';
import {computeOrderShippingPaise,resolveEffectiveDepositPercent,resolveEffectiveGstPct,resolveItemShippingPaise} from './site-config-shared';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {db,get,list,save,transaction,active,type Store,type Row,type RecordData} from './db';
import {Problem} from './auth';
import {trackUserEventServer} from './crm';
export const dayMs=86400_000;
export const holdMs=15*60_000;
export const dayInIndia=(date=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export const amountINR=(paise:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format((paise??0)/100);
const key=z.string().max(100).regex(/^[\w-]+$/);
const date=z.iso.date();
export const bookingInput=z.object({
  facility:key,unit:key,slot:key,start:date,end:date,quantity:z.coerce.number().int().min(1).max(100000),
  inboundQuantity:z.coerce.number().int().min(0).max(100000).optional(),
  skuCount:z.coerce.number().int().min(0).max(100000).optional(),
  description:z.string().trim().max(1000).optional(),company:z.string().trim().max(160).optional(),
  gst:z.string().max(20).optional(), phone:z.string().max(40).optional(),coupon:z.string().max(50).optional(),
  addons:z.array(key).max(12).optional(),deposit:z.boolean().optional(),documentKey:z.string().max(100).optional(),whatsappConsent:z.boolean().optional(),
});
export const cartInput=z.object({items:z.array(z.object({product:key,variant:key.optional(),service:z.boolean().optional(),quantity:z.number().int().min(1).max(10000)})).min(1).max(25),
  coupon:z.string().max(50).optional(),address:z.string().trim().max(1000).optional()});
type BookingInput=z.infer<typeof bookingInput>;
type CartInput=z.infer<typeof cartInput>;
const paise=(value:unknown)=>Math.round(Number(value||0)*100);
const percentage=(base:number,percent:number)=>Math.round(base*percent/100);
const holding=(row:Row,now:number)=>row.status==='pending'&&Date.parse(row.expiresAt)>now;
export const currentRate=(row:RecordData,now=Date.now())=>row.scheduledAt&&Date.parse(row.scheduledAt)<=now&&row.scheduledPrice!=null
  ? row.scheduledPrice : row.salePrice??row.price;
export function paymentMode() {
  const {mode,ready,keyId}=getRazorpayConfig();
  return {mode,ready,keyId};
}
export function ref(prefix:string) {
  return prefix+'-'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase();
}
export async function couponDiscount(client:Store,code:string|undefined,base:number,kind:string) {
  if(!code) return 0;
  const discount=await get('coupon',code.toUpperCase(),client);
  if(!discount||!active(discount)||discount.expires&&Date.parse(discount.expires)<Date.now()||
    discount.applies&&discount.applies!=='all'&&discount.applies!==kind||base<paise(discount.minimum)) throw new Problem('This coupon is unavailable for this quote.');
  return Math.min(base,discount.type==='fixed'?paise(discount.value):percentage(base,discount.value));
}
const confirmedStorage=['confirmed','active','rescheduled'];
export function legacyCapacity(input:{start:string;end:string},rows:Row[],capacity:number,now=Date.now(),blockedDates:string[]=[]) {
  const today=dayInIndia(new Date(now));
  const occupied=rows.reduce((sum,row)=>sum+Math.max(0,row.balance??0),0);
  let available=capacity;
  let reserved=0,held=0,blocked=0;
  let bottleneck=Infinity;
  for(let stamp=Date.parse(input.start);stamp<Date.parse(input.end);stamp+=dayMs) {
    const date=new Date(stamp).toISOString().slice(0,10);
    let used=0,dayReserved=0,dayHeld=0;
    for(const row of rows) {
      const during=row.start<=date&&row.end>date;
      const balance=Math.max(0,row.balance??0);
      if(holding(row,now)) {if(during)dayHeld+=row.quantity;continue;}
      if(balance&&(during||row.end<=today&&date>=today))used+=balance;
      if(during&&confirmedStorage.includes(row.status)&&!row.closedInbound)dayReserved+=Math.max(0,row.quantity-(row.received??0));
    }
    const dayBlocked=blockedDates.includes(date)?Math.max(0,capacity-used-dayReserved-dayHeld):0;
    const remaining=Math.max(0,capacity-used-dayReserved-dayHeld-dayBlocked);
    if(remaining<bottleneck) {
      bottleneck=remaining;available=remaining;reserved=dayReserved;held=dayHeld;blocked=dayBlocked;
    }
  }
  return {usable:capacity,occupied,empty:Math.max(0,capacity-occupied),percentage:capacity>0?occupied/capacity*100:null,
    available,reserved,held,blocked,updatedAt:new Date(now).toISOString()};
}
export function stockDays(input:BookingInput,rows:Row[],capacity:number,now=Date.now()) {
  return legacyCapacity(input,rows,capacity,now).available;
}

export function legacyReceiving(facility:Row,slot:Row,start:string,end:string,rows:Row[],now=Date.now()) {
  if(!active(slot)||slot.facility!==facility.key||slot.date<start||slot.date>=end||
    facility.blockedDates?.includes(slot.date)||Date.parse(slot.date+'T'+slot.time+':00+05:30')<=now+Number(facility.cutoffHours||0)*3600000)return 'unavailable';
  const arrivals=rows.filter(row=>row.facility===facility.key&&(holding(row,now)||['confirmed','active','completed','rescheduled'].includes(row.status)));
  return arrivals.filter(row=>row.slot===slot.key).length>=slot.capacity||
    facility.dailyArrivals&&arrivals.filter(row=>row.appointmentDate===slot.date).length>=facility.dailyArrivals?'full':'available';
}
export async function quoteBooking(client:Store,input:BookingInput,exclude?:string, quoteOnly=false) {
  const [warehouse,slot,rows,siteConfig]=await Promise.all([
    get('warehouse',input.facility,client),get('slot',input.slot,client),list('booking',client),getSiteConfig(client),
  ]);
  if(!quoteOnly&&(await client.warehouseLayout.findUnique({where:{warehouse:input.facility},select:{version:true}}))?.version)throw new Problem('Choose positions on this warehouse’s floor map.',409);
  const unit=warehouse?.units?.find((item:RecordData)=>item.key===input.unit);
  if(!warehouse||!active(warehouse)||!warehouse.open||!warehouse.address?.trim()||!unit) throw new Problem('This warehouse or storage type is not open for online bookings.',409);
  const now=Date.now(), today=dayInIndia();
  const days=(Date.parse(input.end)-Date.parse(input.start))/dayMs;
  if(input.start<today||days<(warehouse.minDays||1)||days>(warehouse.maxDays||365)) throw new Problem('Choose a valid storage period within the facility’s booking rules.');
  const other=rows.filter(row=>row.key!==exclude&&row.facility===input.facility);
  const receiving=slot?legacyReceiving(warehouse,slot,input.start,input.end,other,now):'unavailable';
  if(receiving==='unavailable')throw new Problem('Choose an available receiving appointment within your storage dates.',409);
  if(receiving==='full')throw new Problem('Receiving capacity for this appointment is full.',409);
  const available=legacyCapacity(input,other.filter(row=>row.unit===input.unit),unit.capacity,now,warehouse.blockedDates).available;
  if(input.quantity>available||input.quantity<(unit.minimum||1)) throw new Problem('The requested storage quantity is outside the available capacity.',409);
  if(!quoteOnly&&(!input.description||!input.company||!input.phone)) throw new Problem('Enter your company, phone number and description of goods.');
  const addons=[...new Set(input.addons??[])].map(code=>{
    const addon=warehouse.addons?.find((item:RecordData)=>item.key===code);
    if(!addon) throw new Problem('A selected add-on is no longer available.');
    return {label:addon.title,amount:paise(addon.price)};
  });
  const duration=unit.period==='month'?Math.ceil(days/30):days;
  const rate=paise(unit.rate);
  const lines=[{label:`${unit.title} · ${input.quantity} × ${duration} ${unit.period==='month'?'month(s)':'day(s)'}`,amount:rate*duration*input.quantity},
    {label:'Handling',amount:paise(warehouse.handling)+paise(warehouse.inboundRate)*(input.inboundQuantity||0)+paise(warehouse.skuRate)*(input.skuCount||0)},...addons];
  const subtotal=lines.reduce((sum,line)=>sum+line.amount,0);
  const discount=await couponDiscount(client,input.coupon,subtotal,'booking');
  const effectiveTaxRatePct=resolveEffectiveGstPct(warehouse.tax,'warehouse',siteConfig);
  const tax=percentage(subtotal-discount,effectiveTaxRatePct),total=subtotal-discount+tax;
  const effectiveDepositPercent=resolveEffectiveDepositPercent(warehouse.depositPercent,siteConfig);
  const amount=input.deposit&&effectiveDepositPercent<100 ? percentage(total,effectiveDepositPercent):total;
  const minPaise=Math.max(100,Math.round(siteConfig.commerce.minCheckoutAmountInr*100));
  if(!Number.isSafeInteger(amount)||amount<minPaise) throw new Problem(`Online checkout requires a valid quote of at least ₹${siteConfig.commerce.minCheckoutAmountInr}.`);
  return {lines:lines.map(l=>({...l,tax:effectiveTaxRatePct})),subtotal,discount,tax,effectiveTaxRatePct,effectiveTaxRateBps:Math.round(effectiveTaxRatePct*100),sacCode:siteConfig.tax.defaultWarehouseSacCode,total,amount,depositBalance:total-amount,available,rate,days,unitTitle:unit.title,facilityName:warehouse.title,
    appointmentDate:slot!.date,time:slot!.time,terms:warehouse.terms,restrictions:warehouse.restrictions};
}
export function availableProductStock(product:Row,variant:{key:string;stock?:number}|undefined,orders:Row[],exclude?:string,now=Date.now()) {
  const stock=variant?variant.stock:product.stock;
  if(typeof stock!=='number'||!Number.isFinite(stock))return null;
  const held=orders.filter(order=>order.key!==exclude&&holding(order,now))
    .flatMap(order=>order.items as RecordData[]).filter(line=>!line.service&&line.product===product.key&&line.variant===variant?.key)
    .reduce((sum,line)=>sum+line.quantity,0);
  return Math.max(0,stock-held);
}
export async function quoteCart(client:Store,input:CartInput,exclude?:string) {
  const [products,orders,services,siteConfig]=await Promise.all([list('product',client),list('order',client),list('service',client),getSiteConfig(client)]);
  const request=new Map<string,CartInput['items'][number]>();
  for(const item of input.items) {
    const id=(item.service?'service:':'product:')+item.product+':'+(item.variant??'');
    const previous=request.get(id);
    request.set(id,{...item,quantity:item.quantity+(previous?.quantity??0)});
  }
  const items=[...request.values()].map(item=>{
    if(item.service) {
      const service=services.find(row=>row.key===item.product&&active(row)&&row.checkout&&row.priceType==='fixed');
      if(!service||item.variant||item.quantity!==1) throw new Problem('A service is unavailable or requires a custom quote.',409);
      const unitPrice=paise(service.price);
      const taxRate=resolveEffectiveGstPct(service.tax,'service',siteConfig);
      return {...item,title:service.title,sku:service.key,unitPrice,amount:unitPrice,shipping:0,tax:taxRate};
    }
    const product=products.find(row=>row.key===item.product&&active(row)&&row.checkout&&row.priceType!=='quote');
    if(!product) throw new Problem('A product is no longer available for checkout.',409);
    const variant=product.variants?.find((entry:RecordData)=>entry.key===item.variant);
    if(product.variants?.length&&!variant) throw new Problem('Select a product variant.');
    if(item.quantity>(availableProductStock(product,variant,orders,exclude)??0)||item.quantity<(product.minimum||1)) throw new Problem('The requested quantity is unavailable or below the minimum order.',409);
    const unitPrice=paise(variant?.price??currentRate(product));
    const taxRate=resolveEffectiveGstPct(product.tax,'product',siteConfig);
    const shipping=resolveItemShippingPaise(product.shipping,false,siteConfig);
    return {...item,title:product.title,sku:variant?.sku??product.sku,unitPrice,amount:unitPrice*item.quantity,shipping,tax:taxRate,sellerUserId:product.ownerId??null,category:product.category??null};
  });
  const subtotal=items.reduce((sum,item)=>sum+item.amount,0);
  const discount=await couponDiscount(client,input.coupon,subtotal,'order');
  const shippingCalc=computeOrderShippingPaise(items.map(i=>i.shipping),Math.max(0,subtotal-discount),siteConfig);
  const itemsWithShipping=items.map((item,idx)=>({...item,shipping:shippingCalc.perItemShippingPaise[idx]}));
  let allocated=0;
  const tax=itemsWithShipping.reduce((sum,item,index)=>{
    const share=index===itemsWithShipping.length-1?discount-allocated:Math.floor(discount*item.amount/Math.max(1,subtotal));
    allocated+=share;
    return sum+percentage(item.amount-share+item.shipping,item.tax);
  },0);
  const shipping=shippingCalc.shippingPaise;
  const amount=subtotal-discount+tax+shipping;
  const minPaise=Math.max(100,Math.round(siteConfig.commerce.minCheckoutAmountInr*100));
  if(!Number.isSafeInteger(amount)||amount<minPaise) throw new Problem(`Online checkout requires a valid quote of at least ₹${siteConfig.commerce.minCheckoutAmountInr}.`);
  const taxableBase=Math.max(0,subtotal-discount+shipping);
  const effectiveTaxRatePct=itemsWithShipping.length>0&&itemsWithShipping.every(i=>i.tax===itemsWithShipping[0].tax)
    ?itemsWithShipping[0].tax
    :taxableBase>0?Number(((tax/taxableBase)*100).toFixed(2)):0;
  return {
    items:itemsWithShipping,
    subtotal,
    discount,
    tax,
    effectiveTaxRatePct,
    effectiveTaxRateBps:Math.round(effectiveTaxRatePct*100),
    shipping,
    freeShippingApplied:shippingCalc.freeShippingApplied,
    total:amount,
    amount,
    lines:itemsWithShipping.map(item=>({label:item.title+' × '+item.quantity,amount:item.amount,tax:item.tax})),
  };
}
export const quoteToken=(quote:RecordData)=>JSON.stringify([quote.lines,quote.tax,quote.discount,quote.shipping??0,quote.amount]);
const razor=razorpayApiRequest;
export async function openCheckout(kind:'booking'|'order',owner:string,input:BookingInput|CartInput,displayed:string) {
  const cfg=getRazorpayConfig();
  if(!cfg.ready&&!cfg.sandboxAllowed) throw new Problem('Online payment is awaiting Razorpay configuration.',503);
  const record=await transaction(async client=>{
    if(kind==='booking') {
      const documentKey=(input as BookingInput).documentKey;
      if(documentKey&&(await get('document',documentKey,client))?.ownerId!==owner) throw new Problem('Supporting document not found.',404);
    }
    const quote=kind==='booking'?await quoteBooking(client,input as BookingInput):await quoteCart(client,input as CartInput);
    if(quoteToken(quote)!==displayed) throw new Problem('Your quote has changed. Review the latest amount before paying.',409);
    if(kind==='order'&&(input as CartInput).items.some(item=>!item.service)&&!(input as CartInput).address) throw new Problem('Enter a delivery address.');
    const reference=ref(kind==='booking'?'ZB':'ZO');
    const saved=await save(client,kind,reference,{...input,...quote,status:'pending',expiresAt:new Date(Date.now()+holdMs).toISOString(),
      history:[{type:'Checkout started',at:new Date().toISOString()}]},owner);
    if(kind==='order')await syncOrderRecord(client,saved);
    else await syncWarehouseBookingRecord(client,saved);
    return saved;
  });
  try {
    const provider=await createRazorpayOrderApi({
      amountPaise:record.amount,
      receipt:record.key,
      notes:{reference:record.key,type:kind==='booking'?'warehouse_booking':'product_order'},
    });
    const updated=await transaction(async client=>{
      const latest=(await get(kind,record.key,client))!;
      await save(client,'provider-order',provider.id,{targetKind:kind,reference:record.key,sandbox:provider.sandbox},owner);
      const next=await save(client,kind,record.key,{...latest,providerOrder:provider.id,razorpayOrderId:provider.id,sandbox:provider.sandbox},owner);
      await syncPaymentTransactionRecord(client,{
        idempotencyKey:`rzp-order:${provider.id}`,
        type:kind==='booking'?'WAREHOUSE_BOOKING':'PRODUCT_ORDER',
        orderNumber:kind==='order'?record.key:null,
        bookingKey:kind==='booking'?record.key:null,
        userId:owner,
        provider:provider.sandbox?'SANDBOX_DEV':'RAZORPAY',
        razorpayOrderId:provider.id,
        amountPaise:record.amount,
        status:'CREATED',
      });
      return next;
    });
    void trackUserEventServer(owner,'payment_started',{reference:record.key,amount:record.amount,order:provider.id});
    const base=checkoutPayload(updated);
    const spid='pay_sandbox_'+provider.id.slice(-10);
    return provider.sandbox?{...base,sandboxPaymentId:spid,sandboxSignature:signLocalSandboxPayment(provider.id,spid)}:base;
  } catch(error) {
    await transaction(async client=>{
      const latest=(await get(kind,record.key,client))!;
      const failed=await save(client,kind,record.key,{...latest,status:'failed'},owner);
      if(kind==='order')await syncOrderRecord(client,failed);
      else await syncWarehouseBookingRecord(client,failed);
    });
    throw error;
  }
}
export async function openMappedCheckout(hold:string,owner:string,input:unknown) {
  if(!paymentMode().ready)throw new Problem('Online payment is awaiting Razorpay configuration.',503);
  const {record,existing}=await prepareSpacePayment(hold,owner,input);
  if(existing)return checkoutPayload(record);
  try {
    const provider=await razor('orders',{amount:record.amount,currency:'INR',receipt:record.key,notes:{warehouse:record.facility}});
    const updated=await transaction(async client=>{
      const latest=await get('booking',record.key,client);
      if(!latest)throw new Problem('Booking not found.',404);
      await save(client,'provider-order',provider.id,{targetKind:'booking',reference:record.key},owner);
      await save(client,'booking',record.key,{...latest,providerOrder:provider.id},owner);
      await syncPaymentTransactionRecord(client,{
        idempotencyKey:`rzp-order:${provider.id}`,
        type:'WAREHOUSE_BOOKING',
        bookingKey:record.key,
        userId:owner,
        provider:'RAZORPAY',
        razorpayOrderId:provider.id,
        amountPaise:record.amount,
        status:'CREATED',
      });
      if(latest.status!=='payment_started'||Date.parse(latest.expiresAt)<=Date.now())return {...latest,providerOrder:undefined} as Row;
      return {...latest,providerOrder:provider.id} as Row;
    });
    if(!updated.providerOrder)throw new Problem('The hold expired before payment could begin.',409);
    void trackUserEventServer(owner,'payment_started',{reference:record.key,amount:record.amount,order:provider.id});
    return checkoutPayload(updated);
  } catch(error) {
    await transaction(async client=>{
      const latest=await get('booking',record.key,client);
      if(latest)await failMappedPayment(client,latest,'Razorpay checkout could not be created.');
    });
    throw error;
  }
}
export function checkoutPayload(record:Row) {
  const cfg=getRazorpayConfig();
  return {
    key:cfg.ready?cfg.keyId:(record.sandbox?'rzp_sandbox_local':''),
    order:record.providerOrder,
    razorpayOrderId:record.providerOrder,
    bookingKey:record.key,
    amount:record.amount,
    currency:'INR',
    reference:record.key,
    expiresAt:record.expiresAt,
    sandbox:record.sandbox===true,
  };
}
export function assertSignature(raw:string,provided:string,secret:string|undefined) {
  assertRazorpayHmac(raw,provided,secret);
}

export async function openWarehouseRazorpayOrder(holdId:string,owner:string,raw:unknown) {
  const cfg=getRazorpayConfig();
  if(!cfg.ready&&!cfg.sandboxAllowed)throw new Problem('Online payment is awaiting Razorpay configuration.',503);
  const isResume=typeof raw==='object'&&raw!==null&&(raw as RecordData).resume===true;
  if(isResume){
    const hold=await ownedSpaceHold(holdId,owner);
    if(hold.state!=='payment_started'||hold.expiresAt<=new Date()||!hold.bookingKey)throw new Problem('The payment hold is no longer active.',409);
    const extended=new Date(Math.max(hold.expiresAt.getTime(),Date.now()+10*60_000));
    const updated=await transaction(async client=>{
      const booking=await get('booking',hold.bookingKey!,client);
      if(!booking?.providerOrder)throw new Problem('Payment order not found.',404);
      await client.warehouseSpaceHold.update({where:{id:holdId},data:{expiresAt:extended}});
      return save(client,'booking',booking.key,{...booking,expiresAt:extended.toISOString()},owner);
    });
    const base=checkoutPayload(updated);
    const spid='pay_sandbox_'+String(updated.providerOrder).slice(-10);
    return base.sandbox?{...base,sandboxPaymentId:spid,sandboxSignature:signLocalSandboxPayment(String(updated.providerOrder),spid)}:base;
  }

  const {record,existing}=await prepareSpacePayment(holdId,owner,raw);
  if(existing){
    const base=checkoutPayload(record);
    const spid='pay_sandbox_'+String(record.providerOrder).slice(-10);
    return base.sandbox?{...base,sandboxPaymentId:spid,sandboxSignature:signLocalSandboxPayment(String(record.providerOrder),spid)}:base;
  }
  try {
    const provider=await createRazorpayOrderApi({
      amountPaise:record.amount,
      receipt:record.key,
      notes:{bookingKey:record.key,warehouseId:String(record.facility??''),holdId,type:'warehouse_booking'},
    });
    const updated=await transaction(async client=>{
      const latest=await get('booking',record.key,client);
      if(!latest)throw new Problem('Booking not found.',404);
      await save(client,'provider-order',provider.id,{targetKind:'booking',reference:record.key,sandbox:provider.sandbox},owner);
      await save(client,'booking',record.key,{...latest,providerOrder:provider.id,razorpayOrderId:provider.id,sandbox:provider.sandbox},owner);
      await syncPaymentTransactionRecord(client,{
        idempotencyKey:`rzp-order:${provider.id}`,
        type:'WAREHOUSE_BOOKING',
        bookingKey:record.key,
        userId:owner,
        provider:provider.sandbox?'SANDBOX_DEV':'RAZORPAY',
        razorpayOrderId:provider.id,
        amountPaise:record.amount,
        status:'CREATED',
      });
      if(latest.status!=='payment_started'||Date.parse(latest.expiresAt)<=Date.now())return {...latest,providerOrder:undefined} as Row;
      return {...latest,providerOrder:provider.id,razorpayOrderId:provider.id,sandbox:provider.sandbox} as Row;
    });
    if(!updated.providerOrder)throw new Problem('The hold expired before payment could begin.',409);
    void trackUserEventServer(owner,'payment_started',{reference:record.key,amount:record.amount,order:provider.id});
    const base=checkoutPayload(updated);
    const spid='pay_sandbox_'+provider.id.slice(-10);
    return provider.sandbox?{...base,sandboxPaymentId:spid,sandboxSignature:signLocalSandboxPayment(provider.id,spid)}:base;
  } catch(error) {
    await transaction(async client=>{
      const latest=await get('booking',record.key,client);
      if(latest)await failMappedPayment(client,latest,'Razorpay checkout could not be created.');
    });
    throw error;
  }
}

export async function verifyWarehouseRazorpayPayment(owner:string,raw:unknown) {
  const input=z.object({
    bookingKey:z.string().max(100).optional(),
    razorpay_order_id:z.string().trim().min(4).max(120),
    razorpay_payment_id:z.string().trim().min(4).max(120),
    razorpay_signature:z.string().trim().min(10).max(160),
    method:z.string().max(40).optional(),
  }).parse(raw);
  const link=await get('provider-order',input.razorpay_order_id);
  if(!link||link.ownerId!==owner)throw new Problem('Payment order not found.',404);
  const record=await get('booking',link.reference);
  if(!record||!record.mapped||(input.bookingKey&&record.key!==input.bookingKey))throw new Problem('Booking not found.',404);
  if(record.sandbox===true&&getRazorpayConfig().sandboxAllowed){
    if(!verifyLocalSandboxPayment(input.razorpay_order_id,input.razorpay_payment_id,input.razorpay_signature)){
      throw new Problem('Invalid sandbox payment signature.',400);
    }
  } else {
    assertRazorpayHmac(input.razorpay_order_id+'|'+input.razorpay_payment_id,input.razorpay_signature,process.env.RAZORPAY_KEY_SECRET);
  }
  await confirmPayment({
    id:input.razorpay_payment_id,
    order_id:input.razorpay_order_id,
    amount:record.amount,
    currency:'INR',
    status:'captured',
    method:input.method??(record.sandbox?'sandbox':'razorpay'),
  },'verify:'+input.razorpay_payment_id);
  const confirmed=await get('booking',record.key);
  return {
    ok:true,
    status:confirmed?.status??'confirmed',
    bookingKey:record.key,
    reference:record.key,
    receipt:confirmed?.receipt,
    razorpayPaymentId:input.razorpay_payment_id,
    razorpayOrderId:input.razorpay_order_id,
  };
}
export async function verifyCheckout(owner:string,order:string,payment:string,signature:string) {
  const link=await get('provider-order',order);
  if(!link||link.ownerId!==owner) throw new Problem('Payment order not found.',404);
  const kind=link.targetKind==='booking'?'booking':'order';
  const record=await get(kind,link.reference);
  if(!record) throw new Problem('Payment record not found.',404);
  if(record.sandbox===true&&getRazorpayConfig().sandboxAllowed) {
    if(!verifyLocalSandboxPayment(order,payment,signature)) {
      throw new Problem('Invalid sandbox payment signature.',400);
    }
    if(record.mapped)return {status:record.status,reference:record.key};
    return confirmPayment({
      id:payment,
      order_id:order,
      amount:record.amount,
      currency:'INR',
      status:'captured',
      method:'sandbox',
    },'verify:'+payment);
  }
  assertSignature(order+'|'+payment,signature,process.env.RAZORPAY_KEY_SECRET);
  if(record.mapped)return {status:record.status,reference:record.key};
  let remote=await razor('payments/'+encodeURIComponent(payment));
  if(remote.order_id!==order) throw new Problem('Payment does not belong to this order.',400);
  if(remote.status==='authorized'&&remote.amount===record.amount) {
    remote=await razor('payments/'+encodeURIComponent(payment)+'/capture',{amount:record.amount,currency:'INR'});
  }
  if(remote.status!=='captured') throw new Problem('Payment is awaiting capture. Check your account shortly.',409);
  return confirmPayment(remote,'verify:'+payment);
}
export async function confirmPayment(payment:RecordData,eventId?:string) {
  const outcome=await transaction(async client=>{
    const previous=await get('payment',payment.id,client);
    if(previous) return {entry:previous,notify:null as null|{kind:string;record:Row;status:string},routeOrderId:null as string|null,routeSiteConfig:null as Awaited<ReturnType<typeof getSiteConfig>>|null};
    const link=await get('provider-order',payment.order_id,client);
    if(!link) throw new Problem('Payment order not found.',404);
    const {reference}=link,kind=link.dataKind??link.targetKind??link.type??(reference.startsWith('ZB-')?'booking':'order');
    const record=await get(kind,reference,client);
    if(!record||record.amount!==payment.amount||payment.currency!=='INR'||payment.status!=='captured')
      throw new Problem('Payment does not match the stored quote.');
    if(record.mapped&&!eventId)throw new Problem('Waiting for the authenticated payment webhook.',409);
    let status=kind==='booking'?'confirmed':'paid', note='';
    const decrementedProducts:string[]=[];
    try {
      if(['confirmed','active','paid','completed','cancelled','resolution'].includes(record.status)) throw new Problem('This reservation cannot accept another payment.');
      if(record.mapped)await acceptMappedCapture(client,record,eventId);
      else if(kind==='booking') await quoteBooking(client,bookingInput.parse({...record,coupon:undefined}),reference,true);
      else await quoteCart(client,cartInput.parse({...record,coupon:undefined}),reference);
      if(kind==='order') for(const line of record.items) {
        if(line.service) continue;
        const product=(await get('product',line.product,client))!;
        const variant=product.variants?.find((item:RecordData)=>item.key===line.variant);
        if(variant) variant.stock-=line.quantity;
        else product.stock-=line.quantity;
        await save(client,'product',product.key,product);
        decrementedProducts.push(product.key);
      }
    } catch(error) {
      if(!(error instanceof Problem)) throw error;
      status='resolution';
      note='Payment was captured after availability changed. Contact support for a refund or an alternative.';
      await save(client,'ticket',ref('ZT'),{title:'Payment requires resolution',reference,description:note,status:'open'},record.ownerId);
    }
    const at=new Date().toISOString(), receipt=ref('ZR');
    let latestRecord=record;
    if(!['confirmed','active','paid','completed','cancelled'].includes(record.status)) {
      const facility=kind==='booking'?await get('warehouse',record.facility,client):null;
      latestRecord=await save(client,kind,reference,{...record,status,note,receipt,paidAt:at,razorpayPaymentId:payment.id,razorpayOrderId:payment.order_id,paymentMethod:payment.method??'razorpay',
        receivingAddress:status==='confirmed'?facility?.address:undefined,
        arrival:status==='confirmed'?facility?.arrival:undefined,history:[...(record.history??[]),{type:status==='resolution'?'Payment needs review':'Payment confirmed',at,note:payment.id}]},record.ownerId);
    }
    const [seller,siteConfig]=await Promise.all([get('settings','website',client),getSiteConfig(client)]);
    const invoice=buildFrozenInvoiceSnapshot({
      kind:kind==='booking'?'booking':'order',
      record:latestRecord,
      receiptNumber:receipt,
      issuedAt:at,
      paidPaise:Number(payment.amount),
      razorpayPaymentId:String(payment.id),
      siteConfig,
      sellerWebsite:seller,
    });
    let routeOrderId:string|null=null;
    if(kind==='order') {
      if(status==='paid') {
        latestRecord=await computeOrderItemSplitsForCapture(client,latestRecord,siteConfig);
        await save(client,'order',reference,{...latestRecord},record.ownerId);
      }
      const syncedOrder=await syncOrderRecord(client,latestRecord,invoice);
      if(status==='paid') {
        await createSellerPayoutLedgersForOrder(client,syncedOrder.id,reference,siteConfig);
        routeOrderId=syncedOrder.id;
      }
    } else {
      await syncWarehouseBookingRecord(client,latestRecord,invoice);
    }
    const entry=await save(client,'payment',payment.id,{reference,receipt,eventId,workspaceId:record.workspaceId,razorpayPaymentId:payment.id,razorpayOrderId:payment.order_id,method:payment.method??'razorpay',amount:payment.amount,status:'captured',currency:'INR',paidAt:at,
      invoice,refunded:0},record.ownerId);
    const isWebhookEvent=Boolean(eventId&&!eventId.startsWith('verify:'));
    await syncPaymentTransactionRecord(client,{
      idempotencyKey:`pay:${payment.id}`,
      type:kind==='booking'?'WAREHOUSE_BOOKING':'PRODUCT_ORDER',
      orderNumber:kind==='order'?reference:null,
      bookingKey:kind==='booking'?reference:null,
      userId:record.ownerId,
      provider:record.sandbox?'SANDBOX_DEV':'RAZORPAY',
      razorpayOrderId:payment.order_id?String(payment.order_id):null,
      razorpayPaymentId:String(payment.id),
      receiptNumber:receipt,
      amountPaise:Number(payment.amount),
      status:'CAPTURED',
      signatureVerifiedAt:new Date(at),
      webhookVerifiedAt:isWebhookEvent?new Date(at):null,
      method:String(payment.method??'razorpay'),
      rawMetaJson:{reference,receipt,eventId,invoice},
    });
    await writeAuditLog(client,{
      actorUserId:record.ownerId,
      action:kind==='booking'?'BOOKING_CONFIRMED':'ORDER_CONFIRMED',
      entityType:kind,
      entityId:reference,
      afterJson:{status,receipt,razorpayPaymentId:payment.id,amountPaise:payment.amount},
    });
    await save(client,'notification',receipt,{reference,title:status==='resolution'?'Payment needs review':'Payment confirmed',message:note||'Your confirmation and receipt are available in your account.',phone:record.whatsappConsent?record.phone:undefined,status:'pending'},record.ownerId);
    if(record.ownerId)void trackUserEventServer(record.ownerId,'payment_completed',{reference,amount:payment.amount,receipt,razorpayPaymentId:payment.id});
    if(kind==='booking')revalidateStorefront('warehouse',record.facility);
    return {entry,notify:{kind,record:latestRecord,status},routeOrderId,routeSiteConfig:siteConfig,decrementedProducts};
  });
  for(const pk of new Set(outcome.decrementedProducts)) revalidateStorefront('product',pk);
  if(outcome.routeOrderId&&outcome.routeSiteConfig) {
    void attemptRouteTransfersForOrder(outcome.routeOrderId,String(payment.id),outcome.routeSiteConfig);
  }
  if(outcome.notify?.kind==='booking'&&outcome.notify.status==='confirmed') {
    void notifyBookingConfirmed(outcome.notify.record,payment);
  } else if(outcome.notify?.kind==='order'&&outcome.notify.status==='paid') {
    void notifyOrderConfirmed(outcome.notify.record,payment);
  }
  return outcome.entry;
}
export async function applyRefundUpdate(remote:RecordData) {
  const outcome=await transaction(async client=>{
    const payment=await get('payment',remote.payment_id,client);
    if(!payment) throw new Problem('Payment not found.',404);
    const previous=await get('refund',remote.id,client);
    const state=previous?.status==='processed'?'processed':remote.status;
    await save(client,'refund',remote.id,{payment:payment.key,reference:payment.reference,amount:remote.amount,status:state},payment.ownerId);
    const requestKey=remote.notes?.request;
    const intent=requestKey&&await get('refund-intent',requestKey,client);
    if(intent?.payment===payment.key) await save(client,'refund-intent',requestKey,{...intent,status:state},payment.ownerId);
    const refunded=previous?.status==='processed'||state!=='processed'?payment.refunded:payment.refunded+remote.amount;
    if(refunded===payment.amount&&payment.refunded!==refunded)await onMappedRefund(client,payment);
    let routeTransferIdsToReverse:string[]=[];
    if(state==='processed'&&previous?.status!=='processed'&&String(payment.reference??'').startsWith('ZO-')) {
      const rev=await reverseOrderSellerPayouts(client,{
        orderNumber:String(payment.reference),
        refundId:String(remote.id),
        refundAmountPaise:Number(remote.amount||0),
        orderTotalPaise:Number(payment.amount||0),
        reason:`Refund processed (${String(remote.id)})`,
      });
      routeTransferIdsToReverse=rev.routeTransferIdsToReverse;
    }
    await syncPaymentTransactionRecord(client,{
      idempotencyKey:`pay:${payment.key}`,
      type:String(payment.reference??'').startsWith('ZB-')?'WAREHOUSE_BOOKING':'PRODUCT_ORDER',
      orderNumber:String(payment.reference??'').startsWith('ZO-')?String(payment.reference):null,
      bookingKey:String(payment.reference??'').startsWith('ZB-')?String(payment.reference):null,
      userId:payment.ownerId,
      razorpayPaymentId:payment.key,
      razorpayOrderId:payment.razorpayOrderId?String(payment.razorpayOrderId):null,
      receiptNumber:payment.receipt?String(payment.receipt):null,
      amountPaise:Number(payment.amount??0),
      refundedPaise:Number(refunded??0),
      status:refunded===payment.amount?'REFUNDED':'CAPTURED',
    });
    const entry=await save(client,'payment',payment.key,{...payment,refunded,status:refunded===payment.amount?'refunded':refunded?'partially refunded':'captured'},payment.ownerId);
    return {entry,routeTransferIdsToReverse};
  });
  if(outcome.routeTransferIdsToReverse.length) {
    void triggerRouteReversalsSafe(outcome.routeTransferIdsToReverse);
  }
  return outcome.entry;
}
export async function refundPayment(id:string,amount:number) {
  const intent=await transaction(async client=>{
    const payment=await get('payment',id,client);
    if(!payment||amount<=0||amount>payment.amount-payment.refunded) throw new Problem('Enter a valid refundable amount.');
    const requests=(await list('refund-intent',client,payment.ownerId??undefined)).filter(row=>row.payment===id&&['queued','pending'].includes(row.status));
    const duplicate=requests.find(row=>row.status==='queued'&&row.amount===amount);
    if(duplicate) return duplicate;
    if(amount>payment.amount-payment.refunded-requests.reduce((sum,row)=>sum+row.amount,0)) throw new Problem('A refund is already pending against this balance.',409);
    return save(client,'refund-intent',ref('ZF'),{payment:id,amount,status:'queued',reference:payment.reference},payment.ownerId);
  });
  const remote=await razor('payments/'+encodeURIComponent(id)+'/refund',{amount,speed:'normal',notes:{request:intent.key}},{'X-Refund-Idempotency':intent.key});
  return applyRefundUpdate(remote);
}
export async function reconcilePayment(order:string) {
  const details=await razor('orders/'+encodeURIComponent(order)+'/payments');
  for(const payment of details.items??[]) if(payment.status==='captured') await confirmPayment(payment);
}
