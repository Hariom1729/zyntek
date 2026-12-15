import {db,list,active} from '@backend/db/db';
import {indiaDate} from '@shared/space-shared';

export type AdminSaasMetrics={
  definitions:Record<string,string>;
  totals:{
    activeWorkspaces:number;
    warehouseUtilizationPct:number;
    totalUsablePositions:number;
    occupiedPositions:number;
    expectedUnits:number;
    receivedUnits:number;
    unresolvedDiscrepancies:number;
    subscriptionRevenuePaise:number;
    variableWarehouseRevenuePaise:number;
    totalInvoicedPaise:number;
    paymentsCollectedPaise:number;
    outstandingBalancesPaise:number;
  };
  workspaces:{
    id:string;
    name:string;
    slug:string;
    planName:string;
    activeBookings:number;
    onsiteUnits:number;
    openDiscrepancies:number;
    invoicedPaise:number;
    collectedPaise:number;
    outstandingPaise:number;
    drilldownHref:string;
  }[];
  facilities:{
    warehouse:string;
    title:string;
    usablePositions:number;
    occupiedPositions:number;
    utilizationPct:number;
    expectedUnits:number;
    receivedUnits:number;
    openDiscrepancies:number;
  }[];
};

export async function getAdminSaasAnalytics():Promise<AdminSaasMetrics> {
  const [
    workspaces,
    subscriptions,
    plans,
    layouts,
    warehouses,
    allocations,
    inventory,
    receipts,
    expectedStocks,
    tasks,
    invoices,
    bookings,
  ]=await Promise.all([
    db.workspace.findMany({where:{status:'ACTIVE'},orderBy:{createdAt:'desc'}}),
    db.workspaceSubscription.findMany(),
    db.subscriptionPlan.findMany(),
    db.warehouseLayout.findMany(),
    list('warehouse'),
    db.storageAllocation.findMany({where:{kind:'booking',end:{gt:new Date(indiaDate()+'T00:00:00Z')}}}),
    db.warehouseInventory.findMany(),
    db.goodsReceipt.findMany(),
    db.sellerExpectedStock.findMany(),
    db.opsTask.findMany({where:{status:{not:'RESOLVED'}}}),
    db.workspaceInvoice.findMany({orderBy:{createdAt:'desc'}}),
    list('booking'),
  ]);

  const planMap=new Map(plans.map(p=>[p.id,p]));
  const subByWs=new Map(subscriptions.map(s=>[s.workspaceId,s]));
  const whMap=new Map(warehouses.filter(active).map(w=>[w.key,w]));

  // Utilization & Expected vs Received per facility
  const positionsByWh=new Map<string,number>();
  for(const l of layouts) {
    const design=l.published as {units?:{state:string}[]}|null;
    const openCount=Array.isArray(design?.units)?design!.units.filter(u=>u.state==='open').length:0;
    positionsByWh.set(l.warehouse,openCount);
  }

  let totalUsablePositions=0;
  let occupiedPositions=0;
  const facilities=[];

  for(const [whKey,wh] of whMap) {
    const usable=positionsByWh.get(whKey)??0;
    const allocPos=new Set(allocations.filter(a=>a.warehouse===whKey).map(a=>a.position));
    const occPos=new Set([
      ...allocPos,
      ...inventory.filter(i=>i.warehouse===whKey&&i.received+i.returned-i.dispatched>0).map(i=>i.position),
    ]);
    const occ=Math.min(usable||occPos.size,occPos.size);
    totalUsablePositions+=usable;
    occupiedPositions+=occ;

    const whExpected=expectedStocks.filter(e=>e.warehouse===whKey).reduce((s,e)=>s+e.expectedQty,0)+
      bookings.filter(b=>b.facility===whKey&&['confirmed','active','rescheduled','completed'].includes(String(b.status))).reduce((s,b)=>s+Number(b.quantity??0),0);
    const whReceived=receipts.filter(r=>r.warehouse===whKey).reduce((s,r)=>s+r.receivedQty,0);
    const whDisc=tasks.filter(t=>t.facility===whKey&&t.category==='DISCREPANCY').length;

    facilities.push({
      warehouse:whKey,
      title:String(wh.title??whKey),
      usablePositions:usable,
      occupiedPositions:occ,
      utilizationPct:usable>0?Math.round((occ/usable)*100):0,
      expectedUnits:whExpected,
      receivedUnits:whReceived,
      openDiscrepancies:whDisc,
    });
  }

  const subscriptionRevenuePaise=invoices.reduce((s,i)=>s+i.subscriptionPaise,0);
  const variableWarehouseRevenuePaise=invoices.reduce((s,i)=>s+i.usagePaise,0);
  const totalInvoicedPaise=invoices.reduce((s,i)=>s+i.totalPaise,0);
  const paymentsCollectedPaise=invoices.reduce((s,i)=>s+i.paidPaise+i.prepaidCreditPaise,0);
  const outstandingBalancesPaise=invoices.reduce((s,i)=>s+i.balanceDuePaise,0);
  const expectedUnits=facilities.reduce((s,f)=>s+f.expectedUnits,0);
  const receivedUnits=facilities.reduce((s,f)=>s+f.receivedUnits,0);
  const unresolvedDiscrepancies=tasks.filter(t=>t.category==='DISCREPANCY').length;

  const workspaceRows=workspaces.map(ws=>{
    const sub=subByWs.get(ws.id);
    const plan=sub?planMap.get(sub.planId):null;
    const wsBookings=bookings.filter(b=>b.workspaceId===ws.id&&['confirmed','active','rescheduled'].includes(String(b.status)));
    const wsOnsite=inventory.filter(i=>i.workspaceId===ws.id).reduce((s,i)=>s+Math.max(0,i.received+i.returned-i.dispatched-i.damaged),0);
    const wsDisc=tasks.filter(t=>t.workspaceId===ws.id&&t.category==='DISCREPANCY').length;
    const wsInv=invoices.filter(i=>i.workspaceId===ws.id);
    return {
      id:ws.id,
      name:ws.name,
      slug:ws.slug,
      planName:plan?.name??'Pay-as-you-go',
      activeBookings:wsBookings.length,
      onsiteUnits:wsOnsite,
      openDiscrepancies:wsDisc,
      invoicedPaise:wsInv.reduce((s,i)=>s+i.totalPaise,0),
      collectedPaise:wsInv.reduce((s,i)=>s+i.paidPaise+i.prepaidCreditPaise,0),
      outstandingPaise:wsInv.reduce((s,i)=>s+i.balanceDuePaise,0),
      drilldownHref:`/admin/inbox?workspace=${encodeURIComponent(ws.id)}`,
    };
  });

  return {
    definitions:{
      activeWorkspaces:'Workspaces with status=ACTIVE and team/booking access.',
      warehouseUtilizationPct:'Allocated + physically occupied positions divided by total open positions across published layouts.',
      receivedVsExpected:'Total confirmed goods receipt units divided against expected booking + CSV inbound quantities.',
      unresolvedDiscrepancies:'Open/acknowledged DISCREPANCY tasks in Daily Operations Inbox.',
      subscriptionRevenuePaise:'Base monthly/annual recurring SaaS plan fees billed separately from variable warehouse usage.',
      variableWarehouseRevenuePaise:'Variable pallet-day storage, carton handling, pickup release, and extension usage charges.',
      paymentsCollectedPaise:'Prepaid booking credits applied plus InvoicePaymentRecord captures.',
      outstandingBalancesPaise:'Remaining unpaid balanceDuePaise across finalized invoices.',
    },
    totals:{
      activeWorkspaces:workspaces.length,
      warehouseUtilizationPct:totalUsablePositions>0?Math.round((occupiedPositions/totalUsablePositions)*100):0,
      totalUsablePositions,
      occupiedPositions,
      expectedUnits,
      receivedUnits,
      unresolvedDiscrepancies,
      subscriptionRevenuePaise,
      variableWarehouseRevenuePaise,
      totalInvoicedPaise,
      paymentsCollectedPaise,
      outstandingBalancesPaise,
    },
    workspaces:workspaceRows,
    facilities,
  };
}
