'use client';
import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {motion} from 'framer-motion';
import {AlertTriangle,ArrowUpRight,CalendarClock,Check,Package,Plus,QrCode,RefreshCw,Search,Send,Trash2,Truck,Upload} from 'lucide-react';
import {
  DISPATCH_DESTINATIONS,
  DOCK_DOORS,
  DOCK_TIME_SLOTS,
  MARKETPLACE_CHANNELS,
  type AsnRecord,
  type CapacityAlert,
  type DispatchDestination,
  type DispatchRecord,
  type DockAppointmentRecord,
  type MarketplaceChannel,
  type RestockAlert,
  type SellerInventoryRow,
} from '@/lib/logistics-shared';
import {indiaDate} from '@/lib/space-shared';
import {post} from './interactive';
import {GatePassCard} from './gate-pass';
import {FieldHint,InfoTip} from './dashboard-clarity';

type ActiveBookingSummary={
  key:string;
  warehouse:string;
  warehouseName:string;
  start:string;
  end:string;
  positionCodes:string[];
  company:string;
};

type SellerOpsInitial={
  inventory:SellerInventoryRow[];
  bookings:ActiveBookingSummary[];
  asns:AsnRecord[];
  dispatches:DispatchRecord[];
  docks:DockAppointmentRecord[];
  restockAlerts:RestockAlert[];
  capacityAlerts:CapacityAlert[];
  warehouses:Array<{key:string;title:string}>;
  ledger:Array<{key:string;warehouse:string;sku:string;direction:string;channel?:string;source?:string;quantity:number;orderId?:string;reference?:string;occurredAt?:string}>;
};

type DockAvailabilityResponse={
  doors:string[];
  slots:string[];
  appointments:DockAppointmentRecord[];
};

export function AccountInventoryPortal({initial}:{initial:SellerOpsInitial}) {
  const [data,setData]=useState<SellerOpsInitial>(initial);
  const [tab,setTab]=useState<'stock'|'asn'|'sync'>('stock');
  const [search,setSearch]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [openPassKey,setOpenPassKey]=useState('');

  // Dispatch modal state
  const [dispatchOpen,setDispatchOpen]=useState(false);
  const [dispatchRow,setDispatchRow]=useState<SellerInventoryRow|null>(null);
  const [dispatchQty,setDispatchQty]=useState(1);
  const [dispatchDest,setDispatchDest]=useState<DispatchDestination>('Amazon FBA');
  const [dispatchCourier,setDispatchCourier]=useState('Delhivery Surface');
  const [dispatchAddress,setDispatchAddress]=useState('');
  const [dispatchReserveDock,setDispatchReserveDock]=useState(false);
  const [dispatchDockDoor,setDispatchDockDoor]=useState<string>(DOCK_DOORS[0]);
  const [dispatchDockDate,setDispatchDockDate]=useState<string>(indiaDate());
  const [dispatchDockTime,setDispatchDockTime]=useState<string>('10:00');
  const [dispatchVehicle,setDispatchVehicle]=useState('');

  // Inbound ASN form state
  const [asnBookingKey,setAsnBookingKey]=useState(initial.bookings[0]?.key??'');
  const [asnArrival,setAsnArrival]=useState(indiaDate());
  const [asnCartons,setAsnCartons]=useState(12);
  const [asnVehicle,setAsnVehicle]=useState('');
  const [asnAwb,setAsnAwb]=useState('');
  const [asnItems,setAsnItems]=useState<Array<{sku:string;title:string;expectedQty:number;cartons:number;position:string;batchCode:string;expiryDate:string}>>([
    {sku:'',title:'',expectedQty:50,cartons:5,position:'',batchCode:'',expiryDate:''},
  ]);
  const [asnReserveDock,setAsnReserveDock]=useState(true);
  const [asnDockDoor,setAsnDockDoor]=useState<string>(DOCK_DOORS[0]);
  const [asnDockTime,setAsnDockTime]=useState<string>('10:00');
  const [asnDockDuration,setAsnDockDuration]=useState<30|60>(60);
  const [dockAvail,setDockAvail]=useState<DockAvailabilityResponse|null>(null);

  // Channel sync state
  const [syncChannel,setSyncChannel]=useState<MarketplaceChannel>('Amazon');
  const [syncWarehouse,setSyncWarehouse]=useState(initial.bookings[0]?.warehouse??initial.warehouses[0]?.key??'');
  const [syncCsv,setSyncCsv]=useState('');
  const [syncResult,setSyncResult]=useState<{totalDeducted:number;processedRows:number;unmatchedSkus:string[]}|null>(null);

  const selectedBooking=useMemo(()=>data.bookings.find(b=>b.key===asnBookingKey)??data.bookings[0],[data.bookings,asnBookingKey]);

  async function refreshAll() {
    const res=await fetch('/api/warehouses/seller-ops',{cache:'no-store'});
    if(res.ok){
      const next=await res.json() as SellerOpsInitial;
      setData(next);
    }
  }

  useEffect(()=>{
    const wh=dispatchOpen&&dispatchRow?dispatchRow.warehouse:selectedBooking?.warehouse;
    const dt=dispatchOpen&&dispatchRow?dispatchDockDate:asnArrival;
    if(!wh||!dt)return;
    let ignore=false;
    fetch(`/api/warehouses/${encodeURIComponent(wh)}/docks?date=${encodeURIComponent(dt)}`,{cache:'no-store'})
      .then(r=>r.ok?r.json():null)
      .then((res:DockAvailabilityResponse|null)=>{if(!ignore&&res)setDockAvail(res);})
      .catch(()=>{});
    return()=>{ignore=true;};
  },[selectedBooking?.warehouse,asnArrival,dispatchOpen,dispatchRow,dispatchDockDate]);

  function isSlotOccupied(door:string,startTime:string,duration:number):boolean {
    if(!dockAvail)return false;
    const [h,m]=startTime.split(':').map(Number);
    const total=h*60+m+duration;
    const endTime=String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0');
    return dockAvail.appointments.some(a=>
      a.dock===door&&!['CANCELLED','CHECKED_OUT'].includes(a.status)&&a.startTime<endTime&&a.endTime>startTime,
    );
  }

  const filteredInventory=useMemo(()=>{
    const q=search.trim().toLowerCase();
    if(!q)return data.inventory;
    return data.inventory.filter(row=>
      [row.sku,row.title,row.warehouseName,row.position,row.zone,row.batchCode??''].some(v=>v.toLowerCase().includes(q)),
    );
  },[data.inventory,search]);

  function openDispatchFor(row:SellerInventoryRow) {
    setDispatchRow(row);
    setDispatchQty(Math.min(10,Math.max(1,row.available)));
    setDispatchDockDate(indiaDate());
    setDispatchOpen(true);
    setError('');
  }

  function prefillAsnFromAlert(alert:RestockAlert) {
    const bookingForWh=data.bookings.find(b=>b.warehouse===alert.warehouse);
    if(bookingForWh)setAsnBookingKey(bookingForWh.key);
    setAsnItems([{
      sku:alert.sku,
      title:alert.title,
      expectedQty:alert.recommendedRestockQty,
      cartons:Math.max(1,Math.ceil(alert.recommendedRestockQty/10)),
      position:bookingForWh?.positionCodes[0]??'',
      batchCode:'',
      expiryDate:'',
    }]);
    setTab('asn');
    setNotice(`Prefilled inbound ASN for ${alert.sku} (+${alert.recommendedRestockQty} recommended units).`);
  }

  async function submitDispatch(e:FormEvent) {
    e.preventDefault();
    if(!dispatchRow)return;
    setBusy(true);setError('');setNotice('');
    try{
      const payload={
        warehouse:dispatchRow.warehouse,
        bookingKey:dispatchRow.bookingKey,
        destinationType:dispatchDest,
        courier:dispatchCourier,
        destinationAddress:dispatchAddress||undefined,
        vehicleNumber:dispatchVehicle||undefined,
        items:[{sku:dispatchRow.sku,position:dispatchRow.position,quantity:dispatchQty}],
        ...(dispatchReserveDock?{dockSlot:{dock:dispatchDockDoor,date:dispatchDockDate,startTime:dispatchDockTime,durationMinutes:60}}:{}),
      };
      const created=await post('warehouses/dispatches',payload);
      await refreshAll();
      setDispatchOpen(false);
      setNotice(`Dispatch request ${created.key} created${created.dockWindow?' with '+created.dockWindow:''}.`);
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy(false);
    }
  }

  async function submitAsn(e:FormEvent) {
    e.preventDefault();
    if(!selectedBooking){setError('An active confirmed warehouse booking is required to schedule an ASN.');return;}
    const validItems=asnItems.filter(it=>it.sku.trim()&&it.title.trim()&&it.expectedQty>0);
    if(!validItems.length){setError('Add at least one valid SKU item to your ASN manifest.');return;}
    setBusy(true);setError('');setNotice('');
    try{
      const payload={
        warehouse:selectedBooking.warehouse,
        bookingKey:selectedBooking.key,
        cartonCount:asnCartons,
        vehicleNumber:asnVehicle||undefined,
        awbNumber:asnAwb||undefined,
        expectedArrival:asnArrival,
        items:validItems.map(it=>({
          sku:it.sku.trim(),
          title:it.title.trim(),
          expectedQty:it.expectedQty,
          cartons:it.cartons,
          position:it.position||selectedBooking.positionCodes[0]||undefined,
          batchCode:it.batchCode||undefined,
          expiryDate:it.expiryDate||undefined,
        })),
        ...(asnReserveDock?{dockSlot:{dock:asnDockDoor,date:asnArrival,startTime:asnDockTime,durationMinutes:asnDockDuration}}:{}),
      };
      const created=await post('warehouses/asns',payload) as AsnRecord;
      await refreshAll();
      setOpenPassKey(created.key);
      setNotice(`Inbound ASN ${created.key} scheduled${created.dockWindow?' · '+created.dockWindow:''}.`);
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy(false);
    }
  }

  async function submitChannelSync(e:FormEvent) {
    e.preventDefault();
    if(!syncWarehouse||!syncCsv.trim()){setError('Choose a warehouse and paste or upload a CSV file.');return;}
    setBusy(true);setError('');setNotice('');
    try{
      const res=await post('warehouses/channel-sync',{
        channel:syncChannel,
        warehouse:syncWarehouse,
        csv:syncCsv,
        source:'csv',
      });
      setSyncResult(res);
      await refreshAll();
      setNotice(`Synced ${res.processedRows} ${syncChannel} row(s) — deducted ${res.totalDeducted} unit(s) from bay stock.`);
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy(false);
    }
  }

  function loadSampleCsv() {
    const sampleRow=data.inventory.find(r=>r.warehouse===syncWarehouse)||data.inventory[0];
    const sku=sampleRow?.sku||'SKU-104';
    const qty=Math.max(1,Math.min(5,sampleRow?.available??3));
    setSyncCsv(`sku,quantity,order_id,order_date\n${sku},${qty},ORD-${syncChannel.slice(0,3).toUpperCase()}-9041,${indiaDate()}`);
  }

  return <div className="seller-ops-shell">
    {(data.restockAlerts.length>0||data.capacityAlerts.length>0)&&<section className="alert-strip" aria-label="Predictive restock and capacity alerts">
      {data.restockAlerts.map(alert=><article key={alert.id} className={'alert-card panel is-'+alert.severity}>
        <div className="alert-card-head"><AlertTriangle size={16} aria-hidden="true"/><strong>Stockout Risk · {alert.sku}</strong><small className="card-meta-inline tabular-nums">{alert.daysOfCover}d cover</small></div>
        <p>{alert.message}</p>
        <button type="button" className="button small" onClick={()=>prefillAsnFromAlert(alert)}>Schedule Inbound ASN</button>
      </article>)}
      {data.capacityAlerts.map(alert=><article key={alert.id} className="alert-card panel is-capacity">
        <div className="alert-card-head"><Package size={16} aria-hidden="true"/><strong>Capacity Alert · {alert.zone}</strong><small className="card-meta-inline tabular-nums">{alert.utilizationPct}% used</small></div>
        <p>{alert.message}</p>
        <a className="button small secondary" href={alert.deepLink}>Reserve Adjacent Bays <ArrowUpRight size={14}/></a>
      </article>)}
    </section>}

    <div className="seller-ops-tabs" role="tablist" aria-label="Seller warehouse operations">
      {([['stock','Live Bay Stock ('+data.inventory.length+')',Package],['asn','Inbound ASNs & Docks ('+data.asns.length+')',Truck],['sync','Marketplace Channel Sync',RefreshCw]] as const).map(([id,label,Icon])=>{
        const active=tab===id;
        return <button key={id} type="button" role="tab" aria-selected={active} className={'glide-tab'+(active?' is-active':'')} onClick={()=>setTab(id)}>
          {active&&<motion.span layoutId="seller-inv-pill" className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
          <span className="glide-label"><Icon size={15} aria-hidden="true"/> {label}</span>
        </button>;
      })}
    </div>

    {notice&&<p className="notice" role="status"><Check size={15}/> {notice}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}

    {tab==='stock'&&<div className="seller-ops-panel">
      <div className="seller-ops-toolbar">
        <label className="ops-search"><Search size={15}/><span className="sr-only">Filter inventory</span>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filter by SKU, title, bay, or batch code"/>
        </label>
        <button type="button" className="button small secondary" onClick={()=>void refreshAll()}><RefreshCw size={14}/> Refresh stock</button>
      </div>

      {filteredInventory.length?<div className="table-wrap panel"><table>
        <thead><tr><th>SKU &amp; Item</th><th>Bay Location <InfoTip tipKey="seller.bayCode"/></th><th>Batch / Expiry <InfoTip label="Batch & Expiry" what="Lot number and shelf-life date recorded at inbound receiving." why="Helps prioritize older or expiring stock first during dispatch."/></th><th>Available <InfoTip tipKey="seller.kpi.storedUnits"/></th><th>Reorder <InfoTip tipKey="seller.reorderThreshold"/></th><th>Actions</th></tr></thead>
        <tbody>{filteredInventory.map(row=><tr key={row.id}>
          <td><strong>{row.sku}</strong><br/><small className="muted">{row.title}</small></td>
          <td><strong>{row.position}</strong><br/><small className="muted">{row.bayPath}</small></td>
          <td>{row.batchCode||'—'}<br/><small className="muted">{row.expiryDate||'No expiry'}</small></td>
          <td className="tabular-cell"><strong>{row.available}</strong> / {row.capacityUnits}<br/>
            <span className={'status '+(row.lowStock?'':'positive')}>{row.lowStock?'Low stock':'Healthy'}</span></td>
          <td className="tabular-cell">{row.reorder||'—'}</td>
          <td><button type="button" className="button small" disabled={row.available<=0} onClick={()=>openDispatchFor(row)}><Send size={13}/> Request Dispatch</button></td>
        </tr>)}</tbody>
      </table></div>:<div className="panel" style={{padding:20}}>
        <p className="muted">No bay inventory recorded yet. Once an inbound ASN is received into your booked bays, SKUs appear here in real time.</p>
      </div>}

      {data.dispatches.length>0&&<section className="panel" style={{marginTop:20}}>
        <h3>Outbound Dispatch Requests</h3>
        <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Destination</th><th>Courier</th><th>Items</th><th>Dock Window</th><th>Status</th></tr></thead>
          <tbody>{data.dispatches.map(d=><tr key={d.key}>
            <td><strong>{d.key}</strong></td>
            <td>{d.destinationType}</td>
            <td>{d.courier}</td>
            <td>{d.items.map(i=>`${i.sku} × ${i.quantity}`).join(', ')}</td>
            <td>{d.dockWindow||'Standard queue'}</td>
            <td><span className="status">{d.status}</span></td>
          </tr>)}</tbody>
        </table></div>
      </section>}

      {dispatchOpen&&dispatchRow&&<div className="ops-modal-backdrop" role="dialog" aria-modal="true" aria-label="Request outbound dispatch">
        <form className="panel ops-modal-card form" onSubmit={submitDispatch}>
          <div className="ops-modal-head"><h3>Request Dispatch · {dispatchRow.sku}</h3><button type="button" className="button small secondary" onClick={()=>setDispatchOpen(false)}>Close</button></div>
          <p className="muted">Bay: {dispatchRow.bayPath} · {dispatchRow.available} units available</p>
          <div className="calc-grid">
            <label>Quantity to dispatch<input type="number" min={1} max={dispatchRow.available} value={dispatchQty} onChange={e=>setDispatchQty(Math.max(1,Math.min(dispatchRow.available,Number(e.target.value)||1)))}/></label>
            <label>Destination channel<select value={dispatchDest} onChange={e=>setDispatchDest(e.target.value as DispatchDestination)}>
              {DISPATCH_DESTINATIONS.map(d=><option key={d} value={d}>{d}</option>)}
            </select></label>
            <label>Courier preference<input required value={dispatchCourier} onChange={e=>setDispatchCourier(e.target.value)} placeholder="e.g. Bluedart Air / Delhivery"/></label>
            <label>Destination address / FC code<input value={dispatchAddress} onChange={e=>setDispatchAddress(e.target.value)} placeholder="e.g. BLR7 Fulfillment Center"/></label>
          </div>
          <label className="inline-label"><input type="checkbox" checked={dispatchReserveDock} onChange={e=>setDispatchReserveDock(e.target.checked)}/> Reserve outbound loading dock window</label>
          {dispatchReserveDock&&<div className="calc-grid">
            <label>Loading dock<select value={dispatchDockDoor} onChange={e=>setDispatchDockDoor(e.target.value)}>
              {(dockAvail?.doors??DOCK_DOORS).map(d=><option key={d} value={d}>{d}</option>)}
            </select></label>
            <label>Date<input type="date" min={indiaDate()} value={dispatchDockDate} onChange={e=>setDispatchDockDate(e.target.value)}/></label>
            <label>Time window<select value={dispatchDockTime} onChange={e=>setDispatchDockTime(e.target.value)}>
              {(dockAvail?.slots??DOCK_TIME_SLOTS).map(s=><option key={s} value={s} disabled={isSlotOccupied(dispatchDockDoor,s,60)}>{s} IST {isSlotOccupied(dispatchDockDoor,s,60)?'(Booked)':''}</option>)}
            </select></label>
            <label>Pickup vehicle no.<input value={dispatchVehicle} onChange={e=>setDispatchVehicle(e.target.value)} placeholder="e.g. KA01MJ4410"/></label>
          </div>}
          <button type="submit" className="button" disabled={busy}>{busy?'Submitting…':'Confirm Dispatch Request'}</button>
        </form>
      </div>}
    </div>}

    {tab==='asn'&&<div className="seller-ops-panel">
      <form className="panel form" onSubmit={submitAsn}>
        <h3>Schedule Inbound ASN &amp; Dock Appointment</h3>
        {!data.bookings.length&&<p className="notice">You need an active confirmed warehouse booking before creating an ASN. <a className="text-link" href="/warehouse-booking">Book a bay</a></p>}
          <div className="calc-grid">
            <label>Active Warehouse Booking<select value={asnBookingKey} onChange={e=>setAsnBookingKey(e.target.value)}>
              {data.bookings.map(b=><option key={b.key} value={b.key}>{b.warehouseName} · {b.key} ({b.positionCodes.join(', ')})</option>)}
            </select></label>
            <label>Expected arrival date<input type="date" min={indiaDate()} value={asnArrival} onChange={e=>setAsnArrival(e.target.value)} required/></label>
            <label>Total cartons<input type="number" min={1} value={asnCartons} onChange={e=>setAsnCartons(Math.max(1,Number(e.target.value)||1))} required/></label>
            <label>Vehicle registration<input value={asnVehicle} onChange={e=>setAsnVehicle(e.target.value.toUpperCase())} placeholder="e.g. JH01AB4521"/><FieldHint hintKey="vehicleNumber"/></label>
            <label>AWB / LR Number<input value={asnAwb} onChange={e=>setAsnAwb(e.target.value)} placeholder="Optional courier tracking ID"/><FieldHint hintKey="awbNumber"/></label>
          </div>

          <div className="asn-manifest-section">
            <div className="asn-manifest-head"><strong>SKU Manifest <InfoTip label="ASN SKU Manifest" what="Itemized list of SKUs, quantities, target bays, and batch codes in your shipment." why="Lets receiving staff verify counts per SKU and place cartons into the right rack."/></strong>
            <button type="button" className="button small secondary" onClick={()=>setAsnItems(cur=>[...cur,{sku:'',title:'',expectedQty:20,cartons:2,position:selectedBooking?.positionCodes[0]??'',batchCode:'',expiryDate:''}])}>
              <Plus size={14}/> Add SKU row
            </button>
          </div>
          {asnItems.map((it,idx)=><div key={idx} className="asn-manifest-row">
            <input required placeholder="SKU code" value={it.sku} onChange={e=>setAsnItems(cur=>cur.map((r,i)=>i===idx?{...r,sku:e.target.value}:r))}/>
            <input required placeholder="Product title" value={it.title} onChange={e=>setAsnItems(cur=>cur.map((r,i)=>i===idx?{...r,title:e.target.value}:r))}/>
            <input type="number" min={1} placeholder="Units" value={it.expectedQty} onChange={e=>setAsnItems(cur=>cur.map((r,i)=>i===idx?{...r,expectedQty:Math.max(1,Number(e.target.value)||1)}:r))}/>
            <input placeholder="Bay (e.g. A-01)" value={it.position} onChange={e=>setAsnItems(cur=>cur.map((r,i)=>i===idx?{...r,position:e.target.value}:r))}/>
            <input placeholder="Batch code" value={it.batchCode} onChange={e=>setAsnItems(cur=>cur.map((r,i)=>i===idx?{...r,batchCode:e.target.value}:r))}/>
            <input type="date" aria-label="Expiry date" value={it.expiryDate} onChange={e=>setAsnItems(cur=>cur.map((r,i)=>i===idx?{...r,expiryDate:e.target.value}:r))}/>
            {asnItems.length>1&&<button type="button" className="button small secondary" aria-label="Remove item" onClick={()=>setAsnItems(cur=>cur.filter((_,i)=>i!==idx))}><Trash2 size={14}/></button>}
          </div>)}
        </div>

        <label className="inline-label"><input type="checkbox" checked={asnReserveDock} onChange={e=>setAsnReserveDock(e.target.checked)}/>
          <CalendarClock size={15}/> Reserve loading dock window on arrival date ({asnArrival})
        </label>
        {asnReserveDock&&<div className="calc-grid">
          <label>Dock door<select value={asnDockDoor} onChange={e=>setAsnDockDoor(e.target.value)}>
            {(dockAvail?.doors??DOCK_DOORS).map(d=><option key={d} value={d}>{d}</option>)}
          </select></label>
          <label>Window start (IST)<select value={asnDockTime} onChange={e=>setAsnDockTime(e.target.value)}>
            {(dockAvail?.slots??DOCK_TIME_SLOTS).map(s=><option key={s} value={s} disabled={isSlotOccupied(asnDockDoor,s,asnDockDuration)}>
              {s} IST {isSlotOccupied(asnDockDoor,s,asnDockDuration)?'(Booked)':''}
            </option>)}
          </select></label>
          <label>Slot duration<select value={asnDockDuration} onChange={e=>setAsnDockDuration(Number(e.target.value)===30?30:60)}>
            <option value={60}>60 minutes</option>
            <option value={30}>30 minutes</option>
          </select></label>
        </div>}

        <button type="submit" className="button" disabled={busy||!data.bookings.length}>{busy?'Scheduling…':'Create Inbound ASN'}</button>
      </form>

      <section className="panel" style={{marginTop:20}}>
        <h3>Your Inbound ASNs</h3>
        {!data.asns.length?<p className="muted">No inbound ASNs created yet.</p>:
        <div className="asn-list">{data.asns.map(asn=><article key={asn.key} className="asn-card">
          <div className="asn-card-head">
            <div><small className="card-meta-inline">{asn.key} · {asn.warehouseName}</small><strong>{asn.cartonCount} cartons · Arrival {asn.expectedArrival}</strong>
              <p className="muted">{asn.items.map(i=>`${i.sku} (${i.expectedQty} units)`).join(', ')}{asn.dockWindow?` · ${asn.dockWindow}`:''}</p>
            </div>
            <div className="actions">
              <span className={'status '+(asn.status==='RECEIVED'?'positive':'')}>{asn.status}</span>
              {asn.gatePass&&<button type="button" className="button small secondary" onClick={()=>setOpenPassKey(cur=>cur===asn.key?'':asn.key)}>
                <QrCode size={14}/> {openPassKey===asn.key?'Hide QR Pass':'QR Gate Pass'}
              </button>}
            </div>
          </div>
          {openPassKey===asn.key&&asn.gatePass&&<div style={{marginTop:14}}><GatePassCard pass={asn.gatePass}/></div>}
        </article>)}</div>}
      </section>
    </div>}

    {tab==='sync'&&<div className="seller-ops-panel">
      <form className="panel form" onSubmit={submitChannelSync}>
        <h3>Marketplace Inventory &amp; Order Sync <InfoTip tipKey="seller.channelSync"/></h3>
        <p className="muted">Import marketplace order CSVs or point channel webhooks to deduct dispatched SKUs and drive 30-day velocity restock forecasts.</p>
        <div className="calc-grid">
          <label>Marketplace channel<select value={syncChannel} onChange={e=>setSyncChannel(e.target.value as MarketplaceChannel)}>
            {MARKETPLACE_CHANNELS.map(c=><option key={c} value={c}>{c}</option>)}
          </select></label>
          <label>Fulfillment warehouse<select value={syncWarehouse} onChange={e=>setSyncWarehouse(e.target.value)}>
            {data.warehouses.map(w=><option key={w.key} value={w.key}>{w.title}</option>)}
          </select></label>
          <label>Upload CSV file<input type="file" accept=".csv,text/csv" onChange={async e=>{
            const file=e.target.files?.[0];
            if(file)setSyncCsv(await file.text());
          }}/></label>
        </div>
        <label>CSV data (<code>sku,quantity,order_id,order_date</code>)
          <textarea rows={4} value={syncCsv} onChange={e=>setSyncCsv(e.target.value)} placeholder={'sku,quantity,order_id,order_date\nSKU-104,5,ORD-8821,2026-12-09'}/>
          <FieldHint hintKey="channelCsv"/>
        </label>
        <div className="actions">
          <button type="submit" className="button" disabled={busy}><Upload size={15}/> {busy?'Syncing…':'Sync Orders & Deduct Stock'}</button>
          <button type="button" className="button secondary" onClick={loadSampleCsv}>Load Sample CSV</button>
        </div>
        {syncResult&&<p className="muted">Processed {syncResult.processedRows} row(s), deducted {syncResult.totalDeducted} unit(s).{syncResult.unmatchedSkus.length?` Unmatched SKUs: ${syncResult.unmatchedSkus.join(', ')}`:''}</p>}
      </form>

      <section className="panel" style={{marginTop:20}}>
        <h3>Recent Stock Ledger Movements</h3>
        {!data.ledger.length?<p className="muted">No stock movements recorded yet.</p>:
        <div className="table-wrap"><table><thead><tr><th>SKU</th><th>Direction</th><th>Channel / Source</th><th>Qty</th><th>Reference</th><th>Date</th></tr></thead>
          <tbody>{data.ledger.map(item=><tr key={item.key}>
            <td><strong>{item.sku}</strong></td>
            <td><span className={'status '+(item.direction==='inbound'?'positive':'')}>{item.direction}</span></td>
            <td>{item.channel||item.source||'system'}</td>
            <td className="tabular-cell">{item.direction==='inbound'?'+':'-'}{item.quantity}</td>
            <td>{item.orderId||item.reference||'—'}</td>
            <td className="tabular-cell">{String(item.occurredAt||'').slice(0,10)}</td>
          </tr>)}</tbody>
        </table></div>}
      </section>
    </div>}
  </div>;
}
