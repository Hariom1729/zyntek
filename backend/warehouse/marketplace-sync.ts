import {randomUUID} from 'node:crypto';
import type {WarehouseInventory} from '@prisma/client';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {active,db,get,list,save,transaction,type Row} from '@backend/db/db';
import {
  MARKETPLACE_CHANNELS,
  type CapacityAlert,
  type MarketplaceChannel,
  type RestockAlert,
} from '@shared/logistics-shared';
import {layoutSchema,resolveUnitHierarchy,type Layout} from '@shared/space-shared';

const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();

export type ParsedChannelOrder={
  sku:string;
  quantity:number;
  orderId?:string;
  date?:string;
};

function splitCsvLine(line:string):string[] {
  const cells:string[]=[];
  let cur='',inQuotes=false;
  for(let i=0;i<line.length;i++){
    const ch=line[i];
    if(ch==='"'){
      if(inQuotes&&line[i+1]==='"'){cur+='"';i++;}
      else inQuotes=!inQuotes;
    }else if(ch===','&&!inQuotes){
      cells.push(cur.trim());
      cur='';
    }else{
      cur+=ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/** Parses marketplace order CSV exports (Amazon, Flipkart, Meesho, Myntra, JioMart). */
export function parseMarketplaceCsv(csvText:string):ParsedChannelOrder[] {
  const lines=(csvText??'').replace(/\r\n/g,'\n').split('\n').map(l=>l.trim()).filter(Boolean);
  if(lines.length<2)return [];
  const headers=splitCsvLine(lines[0]).map(h=>h.toLowerCase().replace(/[^a-z0-9_]/g,''));
  const findCol=(names:string[])=>headers.findIndex(h=>names.includes(h));
  const skuIdx=findCol(['sku','seller_sku','sellersku','merchant_sku','fsn','item_sku']);
  const qtyIdx=findCol(['quantity','qty','units','units_sold','sold','count']);
  const orderIdx=findCol(['order_id','orderid','reference','suborder_id']);
  const dateIdx=findCol(['date','order_date','created_at']);
  if(skuIdx<0||qtyIdx<0){
    throw new Problem('CSV must include SKU and Quantity columns (e.g. sku,quantity,order_id).');
  }
  const rows:ParsedChannelOrder[]=[];
  for(let i=1;i<lines.length;i++){
    const cols=splitCsvLine(lines[i]);
    const sku=(cols[skuIdx]??'').trim();
    const qty=Math.floor(Number(cols[qtyIdx]??0));
    if(!sku||!Number.isFinite(qty)||qty<=0)continue;
    rows.push({
      sku,
      quantity:qty,
      orderId:orderIdx>=0&&cols[orderIdx]?cols[orderIdx]:undefined,
      date:dateIdx>=0&&cols[dateIdx]?cols[dateIdx]:undefined,
    });
  }
  return rows;
}

export const channelSyncSchema=z.object({
  channel:z.enum(MARKETPLACE_CHANNELS),
  warehouse:z.string().trim().min(1).max(80),
  csv:z.string().max(250_000).optional(),
  orders:z.array(z.object({
    sku:z.string().trim().min(1).max(60),
    quantity:z.number().int().positive().max(100_000),
    orderId:z.string().trim().max(80).optional(),
    date:z.string().trim().max(30).optional(),
  })).max(1000).optional(),
  source:z.enum(['csv','webhook']).default('csv'),
});

export async function syncMarketplaceOrders(
  actor:{id:string;email:string;isStaff?:boolean},
  raw:unknown,
) {
  const input=channelSyncSchema.parse(raw);
  const parsed=input.orders?.length?input.orders:input.csv?parseMarketplaceCsv(input.csv):[];
  if(!parsed.length)throw new Problem('Provide at least one valid marketplace order row or CSV record.');

  return transaction(async client=>{
    const warehouse=await get('warehouse',input.warehouse,client);
    if(!warehouse||!active(warehouse))throw new Problem('Warehouse not found.',404);

    const rows=await client.warehouseInventory.findMany({
      where:{
        warehouse:input.warehouse,
        ...(actor.isStaff?{}:{ownerId:actor.id}),
      },
      orderBy:{updatedAt:'asc'},
    });

    const poolBySku=new Map<string,Array<WarehouseInventory&{avail:number}>>();
    for(const row of rows){
      const avail=Math.max(0,row.received+row.returned-row.dispatched-row.damaged);
      const listForSku=poolBySku.get(row.sku)??[];
      listForSku.push({...row,avail});
      poolBySku.set(row.sku,listForSku);
    }

    let totalDeducted=0,ledgerCount=0;
    const unmatchedSkus=new Set<string>();
    const shortfalls:Array<{sku:string;requested:number;deducted:number}>=[];
    const now=new Date().toISOString();

    for(const order of parsed){
      const candidates=poolBySku.get(order.sku);
      if(!candidates?.length){
        unmatchedSkus.add(order.sku);
        continue;
      }
      let remaining=order.quantity;
      let deductedForRow=0;
      for(const item of candidates){
        if(remaining<=0)break;
        if(item.avail<=0)continue;
        const take=Math.min(remaining,item.avail);
        await client.warehouseInventory.update({
          where:{id:item.id},
          data:{dispatched:{increment:take}},
        });
        item.avail-=take;
        remaining-=take;
        deductedForRow+=take;
        totalDeducted+=take;
        ledgerCount++;
        await save(client,'stock_ledger',ref('SL'),{
          warehouse:input.warehouse,
          bookingKey:item.bookingKey,
          position:item.position,
          sku:order.sku,
          direction:'outbound',
          channel:input.channel,
          source:input.source,
          orderId:order.orderId,
          reference:order.orderId||input.channel,
          quantity:take,
          occurredAt:now,
        },item.ownerId);
      }
      if(deductedForRow<order.quantity){
        shortfalls.push({sku:order.sku,requested:order.quantity,deducted:deductedForRow});
      }
    }

    await save(client,'audit',ref('ZA'),{
      actor:actor.email,
      actorId:actor.id,
      action:`marketplace ${input.source} sync (${input.channel})`,
      target:'warehouse_inventory',
      reference:input.warehouse,
      channel:input.channel,
      processedRows:parsed.length,
      totalDeducted,
    },actor.id);

    return {
      channel:input.channel as MarketplaceChannel,
      warehouse:input.warehouse,
      processedRows:parsed.length,
      totalDeducted,
      unmatchedSkus:[...unmatchedSkus],
      shortfalls,
      ledgerCount,
    };
  });
}

/** Pure predictor computing 30-day rolling velocity Stockout Risk & >=80% Capacity Expansion alerts. */
export function computeRestockAndCapacityAlerts({
  inventory,
  ledger,
  layoutsByWarehouse,
  warehousesByKey,
  now=new Date(),
}:{
  inventory:WarehouseInventory[];
  ledger:Row[];
  layoutsByWarehouse:Map<string,Layout>;
  warehousesByKey:Map<string,string>;
  now?:Date;
}):{restockAlerts:RestockAlert[];capacityAlerts:CapacityAlert[]} {
  const cutoff=now.getTime()-30*86400_000;
  const velocityMap=new Map<string,{outbound30d:number;byChannel:Record<string,number>}>();

  for(const entry of ledger){
    if(entry.direction!=='outbound')continue;
    const ts=Date.parse(String(entry.occurredAt||entry.createdAt||''));
    if(Number.isFinite(ts)&&ts<cutoff)continue;
    const key=`${entry.warehouse}::${entry.sku}`;
    const rec=velocityMap.get(key)??{outbound30d:0,byChannel:{}};
    const qty=Math.max(0,Number(entry.quantity)||0);
    rec.outbound30d+=qty;
    const channel=String(entry.channel||'Marketplace');
    rec.byChannel[channel]=(rec.byChannel[channel]??0)+qty;
    velocityMap.set(key,rec);
  }

  // Group inventory by (warehouse, sku) for restock alerts
  const skuGroups=new Map<string,{warehouse:string;sku:string;title:string;available:number;reorder:number;dispatched:number}>();
  for(const row of inventory){
    const key=`${row.warehouse}::${row.sku}`;
    const avail=Math.max(0,row.received+row.returned-row.dispatched-row.damaged);
    const cur=skuGroups.get(key)??{warehouse:row.warehouse,sku:row.sku,title:row.title,available:0,reorder:0,dispatched:0};
    cur.available+=avail;
    cur.reorder=Math.max(cur.reorder,row.reorder??0);
    cur.dispatched+=row.dispatched;
    skuGroups.set(key,cur);
  }

  const restockAlerts:RestockAlert[]=[];
  for(const [key,group] of skuGroups.entries()){
    const vel=velocityMap.get(key);
    const outbound=vel&&vel.outbound30d>0?vel.outbound30d:group.dispatched;
    const dailyVelocity=Math.round((outbound/30)*100)/100;
    const topChannel=vel&&Object.keys(vel.byChannel).length
      ?Object.entries(vel.byChannel).sort((a,b)=>b[1]-a[1])[0][0]
      :'Marketplace';
    const daysOfCover=dailyVelocity>0?group.available/dailyVelocity:Infinity;
    const belowReorder=group.reorder>0&&group.available<=group.reorder;

    if((dailyVelocity>0&&daysOfCover<=14)||belowReorder){
      const roundedDays=Number.isFinite(daysOfCover)?Math.max(0,Math.round(daysOfCover)):0;
      const severity:(RestockAlert['severity'])=roundedDays<=6||belowReorder?'critical':'warning';
      const recommendedRestockQty=Math.max(group.reorder>0?group.reorder*2:25,Math.ceil(dailyVelocity*30)-group.available);
      const warehouseName=warehousesByKey.get(group.warehouse)??group.warehouse;
      const message=dailyVelocity>0
        ?`${group.sku} will run out in ~${Math.max(1,roundedDays)} day${Math.max(1,roundedDays)===1?'':'s'} at current ${topChannel} velocity (${dailyVelocity}/day) — schedule an inbound ASN.`
        :`${group.sku} is at or below reorder threshold (${group.available} / ${group.reorder} units) — schedule an inbound ASN.`;
      restockAlerts.push({
        id:key,
        warehouse:group.warehouse,
        warehouseName,
        sku:group.sku,
        title:group.title,
        available:group.available,
        reorder:group.reorder,
        dailyVelocity,
        daysOfCover:Number.isFinite(daysOfCover)?Math.round(daysOfCover*10)/10:0,
        topChannel,
        recommendedRestockQty:Math.max(1,recommendedRestockQty),
        severity,
        message,
      });
    }
  }
  restockAlerts.sort((a,b)=>a.daysOfCover-b.daysOfCover);

  // Group occupied bays by (warehouse, zone) for capacity expansion alerts (>= 80%)
  const zoneTotals=new Map<string,{warehouse:string;zone:string;storedUnits:number;capacityUnits:number;bays:Set<string>}>();
  for(const row of inventory){
    const layout=layoutsByWarehouse.get(row.warehouse);
    const unit=layout?.units.find(u=>u.code===row.position);
    const zone=layout&&unit?resolveUnitHierarchy(layout,unit).zone:'Main Zone';
    const cap=unit?.capacity??100;
    const stored=Math.max(0,row.received+row.returned-row.dispatched-row.damaged);
    const key=`${row.warehouse}::${zone}`;
    const cur=zoneTotals.get(key)??{warehouse:row.warehouse,zone,storedUnits:0,capacityUnits:0,bays:new Set<string>()};
    cur.storedUnits+=stored;
    if(!cur.bays.has(row.position)){
      cur.bays.add(row.position);
      cur.capacityUnits+=cap;
    }
    zoneTotals.set(key,cur);
  }

  const capacityAlerts:CapacityAlert[]=[];
  for(const [key,zInfo] of zoneTotals.entries()){
    if(zInfo.capacityUnits<=0)continue;
    const utilizationPct=Math.round((zInfo.storedUnits/zInfo.capacityUnits)*100);
    if(utilizationPct<80)continue;
    const recommendedExtraBays=Math.min(4,Math.max(1,Math.ceil(zInfo.bays.size*0.5)));
    const warehouseName=warehousesByKey.get(zInfo.warehouse)??zInfo.warehouse;
    const deepLink=`/warehouse-booking/${zInfo.warehouse}/map?recommendZone=${encodeURIComponent(zInfo.zone)}&recommendCount=${recommendedExtraBays}`;
    capacityAlerts.push({
      id:key,
      warehouse:zInfo.warehouse,
      warehouseName,
      zone:zInfo.zone,
      storedUnits:zInfo.storedUnits,
      capacityUnits:zInfo.capacityUnits,
      utilizationPct,
      recommendedExtraBays,
      deepLink,
      message:`Your ${zInfo.zone} bays at ${warehouseName} are at ${utilizationPct}% capacity — reserve ${recommendedExtraBays} adjacent bay${recommendedExtraBays===1?'':'s'} before your next inbound shipment.`,
    });
  }
  capacityAlerts.sort((a,b)=>b.utilizationPct-a.utilizationPct);

  return {restockAlerts,capacityAlerts};
}

export async function getLogisticsOverview({warehouse,ownerId}:{warehouse?:string;ownerId?:string}={}) {
  const [warehouses,layouts,inventory,ledger,allBookings]=await Promise.all([
    list('warehouse'),
    db.warehouseLayout.findMany(),
    db.warehouseInventory.findMany({
      where:{
        ...(warehouse?{warehouse}:{}),
        ...(ownerId?{ownerId}:{}),
      },
      orderBy:{updatedAt:'desc'},
    }),
    list('stock_ledger'),
    list('booking'),
  ]);
  const warehousesByKey=new Map(warehouses.map(w=>[w.key,w.title??w.key]));
  const layoutsByWarehouse=new Map<string,Layout>();
  for(const row of layouts){
    if(row.published){
      try{layoutsByWarehouse.set(row.warehouse,layoutSchema.parse(row.published));}catch{}
    }
  }
  const filteredLedger=ledger.filter(l=>(!warehouse||l.warehouse===warehouse)&&(!ownerId||l.ownerId===ownerId));
  const alerts=computeRestockAndCapacityAlerts({inventory,ledger:filteredLedger,layoutsByWarehouse,warehousesByKey});

  const sellerInventory=inventory.map(row=>{
    const layout=layoutsByWarehouse.get(row.warehouse);
    const unit=layout?.units.find(u=>u.code===row.position);
    const warehouseName=warehousesByKey.get(row.warehouse)??row.warehouse;
    const h=layout&&unit?resolveUnitHierarchy(layout,unit,warehouseName):{zone:'General',rack:'Rack A',path:`${warehouseName} • ${row.position}`};
    const available=Math.max(0,row.received+row.returned-row.dispatched-row.damaged);
    return {
      id:row.id,
      warehouse:row.warehouse,
      warehouseName,
      bookingKey:row.bookingKey,
      position:row.position,
      zone:h.zone,
      rack:h.rack,
      bayPath:h.path,
      capacityUnits:unit?.capacity??100,
      sku:row.sku,
      title:row.title,
      category:row.category??undefined,
      received:row.received,
      returned:row.returned,
      dispatched:row.dispatched,
      damaged:row.damaged,
      available,
      reorder:row.reorder,
      lowStock:row.reorder>0?available<=row.reorder:available<=10,
      batchCode:row.batchCode??undefined,
      expiryDate:row.expiryDate??undefined,
      updatedAt:row.updatedAt.toISOString(),
    };
  });

  const activeBookings=allBookings
    .filter(b=>b.mapped&&(!warehouse||b.facility===warehouse)&&(!ownerId||b.ownerId===ownerId)&&['confirmed','rescheduled','active'].includes(b.status))
    .map(b=>({
      key:b.key,
      warehouse:b.facility,
      warehouseName:b.facilityName??warehousesByKey.get(b.facility)??b.facility,
      start:b.start,
      end:b.end,
      positionCodes:Array.isArray(b.positionCodes)?b.positionCodes:[],
      company:b.company||b.name,
    }));

  const mappedLedger=filteredLedger.slice(0,40).map(l=>({
    key:l.key,
    warehouse:String(l.warehouse??''),
    sku:String(l.sku??''),
    direction:String(l.direction??'outbound'),
    channel:l.channel?String(l.channel):undefined,
    source:l.source?String(l.source):undefined,
    quantity:Number(l.quantity??0),
    orderId:l.orderId?String(l.orderId):undefined,
    reference:l.reference?String(l.reference):undefined,
    occurredAt:l.occurredAt?String(l.occurredAt):undefined,
  }));

  return {
    inventory:sellerInventory,
    ledger:mappedLedger,
    bookings:activeBookings,
    warehouses:warehouses.filter(active).map(w=>({key:w.key,title:w.title})),
    ...alerts,
  };
}
