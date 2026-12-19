import {z} from 'zod';
import {allowed,permit,Problem,requireUser,throttle,user} from '@backend/auth/auth';
import {getClientIp} from '@backend/ops/request-ip';
import {db,get,list} from '@backend/db/db';
import {verifyGatePassLive} from './gate-pass';
import {
  bookDockAppointment,
  createAsn,
  createDispatchRequest,
  listAsns,
  listDispatchRequests,
  listDockAppointments,
  receiveOrUpdateAsn,
  updateDockAppointmentStatus,
} from './logistics';
import {DOCK_DOORS,DOCK_TIME_SLOTS} from '@shared/logistics-shared';
import {getCmsModule} from '@backend/admin/cms-modules';
import {getLogisticsOverview,syncMarketplaceOrders} from './marketplace-sync';
import {checkoutPayload,openMappedCheckout,openWarehouseRazorpayOrder,verifyWarehouseRazorpayPayment} from '@backend/commerce/commerce';
import {adminLiveHolds,adminWarehousePricing,availability,blockSpaces,completeMappedBooking,createSpaceHold,mappedFacilities,mappedInventory,mutateMappedBooking,onWarehouseAvailabilityChange,ownedSpaceHold,presentHold,publicSpaceLayout,releaseSpaceHold,removeSpaceBlock,saveSpaceDesign,saveWarehousePricing,saveWarehouseUnitOverrides,simulateWarehouseQuote,spaceBlocks,spaceEditor,spaceReview} from './warehouse-spaces';
import {indiaDate,rangeSchema} from '@shared/space-shared';

async function permitOps() {
  const actor=await requireUser();
  if(await allowed(actor.role,'warehouse')||await allowed(actor.role,'booking'))return actor;
  throw new Problem('You do not have permission for this action.',403);
}

export async function warehouseStream(req:Request,warehouse:string,start:string,end:string,admin=false) {
  const first=await availability(warehouse,start,end,db,admin);
  const encoder=new TextEncoder();
  let timer:ReturnType<typeof setTimeout>|undefined,unsubscribe:(()=>void)|undefined,stop:()=>void=()=>{};
  const body=new ReadableStream<Uint8Array>({
    start(controller) {
      let last='',closed=false,refreshing=false;
      const deadline=Date.now()+27000;
      const send=(snapshot:typeof first)=>{
        const json=JSON.stringify(snapshot);
        if(last!==json){last=json;controller.enqueue(encoder.encode('event: availability\ndata: '+json+'\n\n'));}
      };
      stop=()=>{
        if(closed)return;
        closed=true;
        clearTimeout(timer);
        unsubscribe?.();
        req.signal.removeEventListener('abort',stop);
        try{controller.close();}catch{}
      };
      req.signal.addEventListener('abort',stop,{once:true});
      if(req.signal.aborted){stop();return;}
      controller.enqueue(encoder.encode('retry: 3000\n\n'));
      send(first);
      async function tick() {
        if(closed||refreshing)return;
        if(Date.now()>=deadline){stop();return;}
        refreshing=true;
        try{const state=await availability(warehouse,start,end,db,admin);if(!closed)send(state);}
        catch {refreshing=false;stop();return;}
        refreshing=false;
        if(!closed){clearTimeout(timer);timer=setTimeout(tick,1100);}
      }
      unsubscribe=onWarehouseAvailabilityChange(warehouse,()=>{void tick();});
      timer=setTimeout(tick,1100);
    },
    cancel(){stop();},
  });
  return new Response(body,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'}});
}
export async function warehouseGet(req:Request,parts:string[]) {
  const [warehouse,op]=parts;
  if(!warehouse)return await mappedFacilities();
  if(warehouse==='seller-ops'){
    const actor=await requireUser();
    const [overview,asns,dispatches,docks]=await Promise.all([
      getLogisticsOverview({ownerId:actor.id}),
      listAsns({ownerId:actor.id}),
      listDispatchRequests({ownerId:actor.id}),
      listDockAppointments({ownerId:actor.id}),
    ]);
    return {...overview,asns,dispatches,docks};
  }
  if(warehouse==='holds')return presentHold(await ownedSpaceHold(z.uuid().parse(op),(await requireUser()).id));
  if(op==='layout')return publicSpaceLayout(warehouse);
  const query=new URL(req.url).searchParams;
  if(op==='availability'||op==='stream'){
    await throttle('warehouse-read:'+getClientIp(req),150,60);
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
  if(op==='docks'){
    const date=z.iso.date().catch(indiaDate()).parse(query.get('date')??undefined);
    const current=await user();
    const staff=current?(await allowed(current.role,'warehouse')||await allowed(current.role,'booking')):false;
    const appointments=await listDockAppointments({warehouse,date});
    const sanitized=appointments.map(a=>staff||(current&&a.ownerId===current.id)?a:{
      key:a.key,warehouse:a.warehouse,warehouseName:a.warehouseName,dock:a.dock,date:a.date,startTime:a.startTime,
      endTime:a.endTime,durationMinutes:a.durationMinutes,direction:a.direction,status:a.status,vehicleNumber:'Reserved',company:'Booked',
    });
    const [wh,dockDefaults]=await Promise.all([
      get('warehouse',warehouse),
      getCmsModule('dock_defaults'),
    ]);
    const doors:string[]=Array.isArray(wh?.docks)&&wh.docks.length
      ?wh.docks
      :(dockDefaults.doors.length?dockDefaults.doors:[...DOCK_DOORS]);
    const slots=dockDefaults.timeSlots.length?dockDefaults.timeSlots:[...DOCK_TIME_SLOTS];
    return {warehouse,date,doors,slots,appointments:sanitized};
  }
  if(op==='ops-summary'){
    await permitOps();
    const [overview,asns,dispatches,docks]=await Promise.all([
      getLogisticsOverview({warehouse}),
      listAsns({warehouse}),
      listDispatchRequests({warehouse}),
      listDockAppointments({warehouse}),
    ]);
    return {...overview,asns,dispatches,docks};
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
  if(warehouse==='asns'&&!op){
    const actor=await requireUser();
    const isStaff=await allowed(actor.role,'warehouse')||await allowed(actor.role,'booking');
    return createAsn({...actor,isStaff},data);
  }
  if(warehouse==='dispatches'&&!op){
    const actor=await requireUser();
    const isStaff=await allowed(actor.role,'warehouse')||await allowed(actor.role,'booking');
    return createDispatchRequest({...actor,isStaff},data);
  }
  if(warehouse==='gate-pass'&&op==='verify'){
    await permitOps();
    const input=z.object({token:z.string().trim().min(1).max(4000)}).parse(data);
    return verifyGatePassLive(input.token);
  }
  if(warehouse==='channel-sync'&&!op){
    const actor=await requireUser();
    const isStaff=await allowed(actor.role,'warehouse')||await allowed(actor.role,'booking');
    return syncMarketplaceOrders({...actor,isStaff},data);
  }
  if(warehouse==='bookings') {
    const actor=await requireUser();
    if(op==='razorpay-order') {
      const parsed=z.object({
        holdId:z.uuid(),
        resume:z.boolean().optional(),
        review:z.unknown().optional(),
        customer:z.unknown().optional(),
        token:z.string().max(16000).optional(),
      }).strict().parse(data);
      return openWarehouseRazorpayOrder(parsed.holdId,actor.id,parsed);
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
  if(op==='asns'&&key&&operation==='receive'){
    const actor=await permitOps();
    return receiveOrUpdateAsn({...actor,isStaff:true},warehouse,key,data);
  }
  if(op==='docks'&&!key){
    const actor=await requireUser();
    const isStaff=await allowed(actor.role,'warehouse')||await allowed(actor.role,'booking');
    const payload=typeof data==='object'&&data!==null?{...(data as Record<string,unknown>),warehouse}:{warehouse};
    return bookDockAppointment({...actor,isStaff},payload);
  }
  if(op==='docks'&&key&&operation==='status'){
    const actor=await requireUser();
    const isStaff=await allowed(actor.role,'warehouse')||await allowed(actor.role,'booking');
    return updateDockAppointmentStatus({...actor,isStaff},warehouse,key,data);
  }
  throw new Problem('Warehouse endpoint not found.',404);
}
