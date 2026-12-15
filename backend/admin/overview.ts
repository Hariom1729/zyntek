import {allowed} from '@backend/auth/auth';
import {amountINR,currentRate,dayInIndia,legacyCapacity} from '@backend/commerce/commerce';
import {db,list,type Row} from '@backend/db/db';
import {publicMedia,resolvedVisual} from '@backend/ops/media';
import {visuals} from '@shared/visuals';
import {decorateCatalogue} from '@backend/ops/catalogue-media';
import {mappedAvailability} from '@backend/warehouse/warehouse-spaces';
import {asDate,indiaDate,iso} from '@shared/space-shared';
const collections=['payment','booking','product','order','event','lead','ticket','conversation','audit','warehouse','slot','service','notification','profile','settings'] as const;
const permission:Record<string,string>={event:'analytics',conversation:'chatbot',profile:'customer'};
export async function getOverview(role:string,filters:{start?:string;end?:string}={}) {
  const visible=new Set((await Promise.all([...collections,'customer'].map(async name=>await allowed(role,permission[name]??name)?name:null))).filter(Boolean));
  const data=Object.fromEntries(await Promise.all(collections.map(async name=>[name,
    visible.has(name)||name==='settings'?await list(name):[],
  ]))) as Record<typeof collections[number],Row[]>;
  const customers=visible.has('customer')?await db.user.findMany({where:{role:'customer'},select:{id:true,name:true,createdAt:true},orderBy:{createdAt:'desc'}}):[];
  const {payment,booking,product,order,event,lead,ticket,conversation,audit,warehouse,slot,service,profile}=data;
  const today=dayInIndia();
  const validDate=(value?:string)=>!!value&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  const through=validDate(filters.end)?filters.end!:today;
  const earliest=new Date(Date.parse(through)-365*86400_000).toISOString().slice(0,10);
  const defaultStart=new Date(Date.parse(through)-29*86400_000).toISOString().slice(0,10);
  const chosen=validDate(filters.start)&&filters.start!<=through?filters.start!:defaultStart;
  const recent=chosen<earliest?earliest:chosen;
  const inside=(row:Row)=>{const date=dayInIndia(new Date(row.createdAt));return date>=recent&&date<=through;};
  const reportDays=Math.max(1,Math.min(366,Math.floor((Date.parse(through)-Date.parse(recent))/86400_000)+1));
  const previous=dayInIndia(new Date(Date.parse(recent)-reportDays*86400_000));
  const paid=payment.filter(inside);
  const entryRevenue=paid.reduce((total,row)=>total+(row.amount??0)-(row.refunded??0),0);
  const normRevAgg=visible.has('payment')?await db.paymentTransaction.aggregate({
    where:{status:{in:['CAPTURED','REFUNDED']},createdAt:{gte:new Date(recent+'T00:00:00Z'),lte:new Date(through+'T23:59:59Z')}},
    _sum:{amountPaise:true,refundedPaise:true},
  }):null;
  const normRevenue=(normRevAgg?._sum.amountPaise??0)-(normRevAgg?._sum.refundedPaise??0);
  const current=Math.max(entryRevenue,normRevenue);
  const previousRevenue=payment.filter(row=>{const day=dayInIndia(new Date(row.createdAt));return day>=previous&&day<recent;})
    .reduce((total,row)=>total+(row.amount??0)-(row.refunded??0),0);
  const selectedBookings=booking.filter(inside), selectedOrders=order.filter(inside), selectedEvents=event.filter(inside), selectedLeads=lead.filter(inside);
  const completed=selectedOrders.filter(row=>['paid','packed','shipped','completed'].includes(row.status));
  const buyerIds=[...selectedBookings.filter(row=>row.paidAt).map(row=>row.ownerId),...completed.map(row=>row.ownerId)].filter(Boolean);
  const returning=new Set(buyerIds.filter((id,index)=>buyerIds.indexOf(id)!==index)).size;
  const byDay=(rows:Row[],value:(row:Row)=>number=()=>1)=>{
    const dates=new Map<string,number>();
    for(let day=0;day<reportDays;day++){
      const stamp=new Date(Date.parse(recent)+86400_000*day);
      if(Number.isFinite(stamp.getTime()))dates.set(stamp.toISOString().slice(0,10),0);
    }
    for(const row of rows){
      const day=dayInIndia(new Date(row.createdAt));dates.set(day,(dates.get(day)??0)+value(row));
    }
    return [...dates].toSorted(([a],[b])=>a.localeCompare(b)).map(([date,value])=>({date,value}));
  };
  const [assets,layouts,assistant,work]=await Promise.all([
    publicMedia(),
    visible.has('warehouse')&&visible.has('booking')?db.warehouseLayout.findMany({
      where:{version:{gt:0},warehouse:{in:warehouse.filter(row=>!row.archived).map(row=>row.key)}},
      select:{warehouse:true},
    }):[],
    visible.has('conversation')?list('chatbot'):[],
    visible.has('customer')?list('milestone'):[],
  ]);
  const thumbnail=(row:Row)=>decorateCatalogue(row,assets).thumbnail;
  const products=product.filter(row=>!row.archived).map(row=>{
    const purchases=completed.filter(entry=>entry.items?.some((item:Row)=>!item.service&&item.product===row.key));
    const units=purchases.reduce((sum,entry)=>sum+entry.items.filter((item:Row)=>!item.service&&item.product===row.key).reduce((total:number,item:Row)=>total+item.quantity,0),0);
    const views=selectedEvents.filter(event=>event.type==='product_view'&&event.path==='/products/'+row.key).length;
    return {key:row.key,title:row.title,image:thumbnail(row),sold:units,views,orders:purchases.length,
      stock:row.variants?.length?row.variants.reduce((sum:number,variant:Row)=>sum+variant.stock,0):row.stock,
      price:row.priceType==='quote'?'By quote':amountINR(Number(currentRate(row))*100)};
  }).sort((a,b)=>b.sold-a.sold).slice(0,5);
  const services=service.filter(row=>row.published&&!row.archived).map(row=>({key:row.key,title:row.title,image:thumbnail(row),
    views:selectedEvents.filter(e=>e.type==='service_view'&&e.path==='/services/'+row.key).length,
    leads:selectedLeads.filter(lead=>String(lead.service??'').toLowerCase()===String(row.title).toLowerCase()).length,
    bookings:row.key==='warehouse-storage'?selectedBookings.length:0,
  })).sort((a,b)=>(b.views+b.leads+b.bookings)-(a.views+a.leads+a.bookings)).slice(0,4);
  const mapped=new Set(layouts.map(row=>row.warehouse));
  const date=indiaDate();
  const nextDay=iso(new Date(asDate(date).getTime()+86400_000));
  const mappedCapacity=await Promise.all(layouts.map(async({warehouse:key})=>{
    const source=warehouse.find(row=>row.key===key)!;
    const capacity=(await mappedAvailability(key,date,nextDay,db,true)).capacity();
    return {
      label:source.title+' · Storage positions',used:capacity.occupied,
      capacity:capacity.usable,available:capacity.available,
      image:resolvedVisual(assets,source.galleryMedia?.[0]),
    };
  }));
  const capacity=[...mappedCapacity,...warehouse.filter(row=>!row.archived&&!mapped.has(row.key)).flatMap(row=>(row.units??[]).map((unit:Row)=>{
    const capacity=legacyCapacity({start:date,end:nextDay},booking.filter(b=>b.facility===row.key&&b.unit===unit.key),unit.capacity,Date.now(),row.blockedDates);
    return {label:row.title+' · '+unit.title,used:capacity.occupied,capacity:capacity.usable,available:capacity.available,image:resolvedVisual(assets,row.galleryMedia?.[0])};
  }))];
  const customerMap=new Map(customers.map(customer=>[customer.id,customer]));
  const customerAvatar=(id:string|null)=>id?resolvedVisual(assets,profile.find(contact=>contact.ownerId===id)?.avatarMedia):undefined;
  const latestBookings=selectedBookings.slice(0,5).map(row=>({
    key:row.key,status:row.status,date:row.createdAt,facility:row.facilityName??'Warehouse',
    name:(row.ownerId?customerMap.get(row.ownerId)?.name:undefined)??'Customer',
    avatar:customerAvatar(row.ownerId),
    href:row.mapped?'/admin/warehouses/'+row.facility+'/bookings?record='+row.key:'/admin/bookings?record='+row.key,
  }));
  type Activity={key:string;label:string;detail:string;time:string;type:string;href?:string};
  const activities:Activity[]=[
    ...customers.slice(0,8).map(row=>({key:row.id,label:'Customer registered',detail:row.name,time:row.createdAt.toISOString(),type:'customer',href:'/admin/customers?record='+row.id})),
    ...booking.slice(0,8).flatMap(row=>[
      {key:row.key,label:'Warehouse booking started',detail:row.key,time:row.createdAt,type:'booking',href:'/admin/bookings?record='+row.key},
      ...(row.paidAt&&row.status!=='resolution'?[{key:row.key+'-confirmed',label:'Receiving slot confirmed',detail:row.key,time:row.paidAt,type:'booking',href:'/admin/bookings?record='+row.key}]:[])]),
    ...payment.slice(0,8).map(row=>({key:row.key,label:'Payment received',detail:amountINR(row.amount)+' · '+row.reference,time:row.paidAt??row.createdAt,type:'payment',href:'/admin/payments?record='+row.key})),
    ...audit.filter(row=>row.target==='product').slice(0,6).map(row=>({key:row.key,label:row.price&&JSON.stringify(row.price.before)!==JSON.stringify(row.price.after)?'Product price updated':'Product updated',detail:row.reference,time:row.createdAt,type:'product',href:'/admin/audit-logs?record='+row.key})),
    ...ticket.slice(0,6).map(row=>({key:row.key,label:'Support request',detail:row.title,time:row.createdAt,type:'support',href:'/admin/support?record='+row.key})),
    ...conversation.slice(0,6).map(row=>({key:row.key,label:'Assistant conversation',detail:row.key,time:row.createdAt,type:'chat',href:'/admin/transcripts?record='+row.key})),
    ...slot.filter(row=>row.published).slice(0,6).map(row=>({key:row.key,label:'Receiving slot published',detail:row.date+' · '+row.time+' IST',time:row.createdAt,type:'booking',href:'/admin/calendar?record='+row.key})),
  ].sort((a,b)=>b.time.localeCompare(a.time)).slice(0,8);
  const settings=data.settings.find(row=>row.key==='website');
  return {
    visible:[...visible],range:{start:recent,end:through},revenue:current,
    revenueChange:previousRevenue>0?(current-previousRevenue)/previousRevenue*100:null,
    revenueSeries:byDay(paid,row=>(row.amount??0)-(row.refunded??0)),
    customerCount:customers.length,newCustomers:customers.filter(row=>{const day=dayInIndia(row.createdAt);return day>=recent&&day<=through;}).length,
    returning,customerAvatars:customers.slice(0,4).map(row=>({name:row.name,avatar:customerAvatar(row.id)})),
    capacity,latestBookings,products,services,activities,
    fulfillment:{
      packed:selectedOrders.filter(row=>row.status==='packed').length,
      dispatched:selectedOrders.filter(row=>['shipped','completed'].includes(row.status)).length,
      services:work.filter(row=>row.performedOn>=recent&&row.performedOn<=through).length,
      image:resolvedVisual(assets,settings?.dashboardFulfillmentMedia,assets.get('stock-pack')??visuals.fulfillment)!,
    },
    assistant:{
      conversations:conversation.filter(inside).length,
      image:resolvedVisual(assets,settings?.dashboardAssistantMedia,resolvedVisual(assets,assistant[0]?.avatarMedia,visuals.assistant))!,
    },
    bookings:{pending:selectedBookings.filter(row=>row.status==='pending'&&Date.parse(row.expiresAt)>Date.now()).length,
      confirmed:selectedBookings.filter(row=>['confirmed','rescheduled'].includes(row.status)).length,active:selectedBookings.filter(row=>row.status==='active').length,
      timeline:selectedBookings.filter(row=>row.appointmentDate&&['confirmed','active','rescheduled'].includes(row.status)).sort((a,b)=>String(a.appointmentDate+a.time).localeCompare(String(b.appointmentDate+b.time))).slice(0,4).map(row=>({key:row.key,date:row.appointmentDate,time:row.time,title:row.facilityName,status:row.status}))},
    funnel:[
      ['Visitor',new Set(selectedEvents.filter(e=>e.type==='page_view').map(e=>e.visitor)).size],
      ['Lead',selectedLeads.length],['Quote',selectedLeads.filter(l=>l.source==='quote').length+selectedEvents.filter(e=>e.type==='warehouse_quote').length],
      ['Booking',selectedBookings.length],['Payment',new Set(paid.map(row=>row.reference)).size],['Active customer',new Set(selectedBookings.filter(row=>row.status==='active').map(row=>row.ownerId)).size],
    ] as [string,number][],
    charts:{
      visitors:byDay(selectedEvents.filter(e=>e.type==='page_view')),leads:byDay(selectedLeads),bookings:byDay(selectedBookings),
      orders:byDay(completed),productViews:byDay(selectedEvents.filter(e=>e.type==='product_view')),
      productSales:byDay(completed,row=>(row.items??[]).filter((item:Row)=>!item.service).reduce((sum:number,item:Row)=>sum+item.quantity,0)),
      assistant:byDay(selectedEvents.filter(e=>e.type==='chat_open')),
    },
    image:resolvedVisual(assets,settings?.dashboardMedia,assets.get('stock-racks')??visuals.hero)!,
    capacityImageOverride:typeof settings?.dashboardMedia==='string'&&assets.has(settings.dashboardMedia),
  };
}
