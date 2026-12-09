import {z} from 'zod';
import {allowed,permit,Problem,requireUser,throttle} from './auth';
import {db,get,list} from './db';
import {checkoutPayload,openMappedCheckout,openWarehouseRazorpayOrder,verifyWarehouseRazorpayPayment} from './commerce';
import {adminLiveHolds,adminWarehousePricing,availability,blockSpaces,completeMappedBooking,createSpaceHold,mappedFacilities,mappedInventory,mutateMappedBooking,ownedSpaceHold,presentHold,publicSpaceLayout,releaseSpaceHold,removeSpaceBlock,saveSpaceDesign,saveWarehousePricing,saveWarehouseUnitOverrides,simulateWarehouseQuote,spaceBlocks,spaceEditor,spaceReview} from './warehouse-spaces';
import {rangeSchema} from './space-shared';

export async function warehouseStream(req:Request,warehouse:string,start:string,end:string,admin=false) {
  const first=await availability(warehouse,start,end,db,admin);
  const encoder=new TextEncoder();
  let timer:ReturnType<typeof setTimeout>|undefined,stop:()=>void=()=>{};
  const body=new ReadableStream<Uint8Array>({
    start(controller) {
      let last='',closed=false;
      const deadline=Date.now()+27000;
      const send=(snapshot:typeof first)=>{
        const json=JSON.stringify(snapshot);
        if(last!==json){last=json;controller.enqueue(encoder.encode('event: availability\ndata: '+json+'\n\n'));}
      };
      stop=()=>{
        if(closed)return;
        closed=true;
        clearTimeout(timer);
        req.signal.removeEventListener('abort',stop);
        try{controller.close();}catch{}
      };
      req.signal.addEventListener('abort',stop,{once:true});
      if(req.signal.aborted){stop();return;}
      send(first);
      async function tick() {
        if(closed)return;
        if(Date.now()>=deadline){stop();return;}
        try{const state=await availability(warehouse,start,end,db,admin);if(!closed)send(state);}
        catch {stop();return;}
        if(!closed)timer=setTimeout(tick,1100);
      }
      timer=setTimeout(tick,1100);
    },
    cancel(){stop();},
  });
  return new Response(body,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'}});
}
export async function warehouseGet(req:Request,parts:string[]) {
  const [warehouse,op]=parts;
  if(!warehouse)return await mappedFacilities();
  if(warehouse==='holds')return presentHold(await ownedSpaceHold(z.uuid().parse(op),(await requireUser()).id));
  if(op==='layout')return publicSpaceLayout(warehouse);
  const query=new URL(req.url).searchParams;
  if(op==='availability'||op==='stream'){
    await throttle('warehouse-read:'+(req.headers.get('x-real-ip')??req.headers.get('x-forwarded-for')?.split(',')[0]??'local'),150,60);
    const range=rangeSchema.parse({start:query.get('start'),end:query.get('end')});
    const admin=query.get('staff')==='1';
    if(admin)await permit('warehouse');
    return op==='stream'?warehouseStream(req,warehouse,range.start,range.end,admin):availability(warehouse,range.start,range.end,db,admin);
  }
  if(op==='admin') {
    const actor=await permit('warehouse');
    return spaceEditor(warehouse,await allowed(actor.role,'media'));
  }
  if(op==='pricing') {
    await permit('warehouse');
    return adminWarehousePricing(warehouse);
  }
  if(op==='holds') {
    await permit('warehouse');
    return adminLiveHolds(warehouse);
  }
  if(op==='blocks') {
    await permit('warehouse');
    return spaceBlocks(warehouse);
  }
  if(op==='booking') {
    const actor=await requireUser(),booking=await get('booking',parts[2]);
    if(!booking?.mapped||booking.facility!==warehouse||booking.ownerId!==actor.id)throw new Problem('Booking not found.',404);
    return booking;
  }
  throw new Problem('Warehouse endpoint not found.',404);
}
export async function warehousePost(parts:string[],data:unknown) {
  const [warehouse,op,key,operation]=parts;
  if(warehouse==='bookings') {
    const actor=await requireUser();
    if(op==='razorpay-order') {
      const parsed=z.object({holdId:z.uuid()}).passthrough().parse(data);
      return openWarehouseRazorpayOrder(parsed.holdId,actor.id,data);
    }
    if(op==='razorpay-verify') return verifyWarehouseRazorpayPayment(actor.id,data);
    throw new Problem('Booking payment endpoint not found.',404);
  }
  if(warehouse==='holds') {
    const actor=await requireUser(),id=z.uuid().parse(op);
    if(key==='release')return releaseSpaceHold(id,actor.id);
    if(key==='price')return spaceReview(id,actor.id,data);
    if(key==='payment')return openMappedCheckout(id,actor.id,data);
    if(key==='resume') {
      const hold=await ownedSpaceHold(id,actor.id);
      const booking=hold.bookingKey?await get('booking',hold.bookingKey):null;
      if(hold.state!=='payment_started'||hold.expiresAt<=new Date()||!booking?.providerOrder)throw new Problem('The payment hold is not active.',409);
      return checkoutPayload(booking);
    }
    throw new Problem('Hold endpoint not found.',404);
  }
  if(op==='hold') {
    const actor=await requireUser(),input=z.object({selection:z.unknown(),hold:z.uuid().optional()}).parse(data);
    return createSpaceHold(warehouse,actor.id,input.selection,input.hold);
  }
  if(op==='layout')return saveSpaceDesign(warehouse,await permit('warehouse'),data);
  if(op==='pricing')return key==='quote'?(await permit('warehouse'),simulateWarehouseQuote(warehouse,data)):saveWarehousePricing(warehouse,await permit('warehouse'),data);
  if(op==='units')return saveWarehouseUnitOverrides(warehouse,await permit('warehouse'),data);
  if(op==='block')return key?removeSpaceBlock(warehouse,key,await permit('warehouse')):blockSpaces(warehouse,await permit('warehouse'),data);
  if(op==='booking'&&key) {
    if(operation==='cancel')return mutateMappedBooking(warehouse,key,await requireUser(),{action:'cancel'});
    const actor=await permit('booking');
    return operation==='complete'?completeMappedBooking(warehouse,key,actor):mutateMappedBooking(warehouse,key,actor,data,true);
  }
  if(op==='inventory')return mappedInventory(warehouse,await permit('booking'),data);
  throw new Problem('Warehouse endpoint not found.',404);
}
