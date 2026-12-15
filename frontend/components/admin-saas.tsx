'use client';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {ArrowUpRight,BarChart3,Building2,Database,DollarSign,Layers,ShieldCheck} from 'lucide-react';
import {formatPaiseINR,STORAGE_BILLING_BASES,type StorageBillingBasis} from '@shared/saas-shared';
import {pushToast} from './toast-provider';
import {FieldHint,InfoTip} from './dashboard-clarity';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';

export function AdminPlansAndRatesView() {
  const [plans,setPlans]=useState<any[]>([]);
  const [policies,setPolicies]=useState<any[]>([]);
  const [unowned,setUnowned]=useState<any[]>([]);
  const [workspaces,setWorkspaces]=useState<any[]>([]);
  const [staffData,setStaffData]=useState<{staff:any[];grants:any[];warehouses:any[]}|null>(null);

  // Plan form
  const [planCode,setPlanCode]=useState('growth');
  const [planName,setPlanName]=useState('Growth 3PL');
  const [planPriceInr,setPlanPriceInr]=useState(4999);
  const [incPalletDays,setIncPalletDays]=useState(100);

  // Facility policy form
  const [policyWh,setPolicyWh]=useState('ranchi-layout-preview');
  const [basis,setBasis]=useState<StorageBillingBasis>('RESERVED');
  const [palletRateInr,setPalletRateInr]=useState(10);
  const [handlingInr,setHandlingInr]=useState(15);
  const [dispatchInr,setDispatchInr]=useState(25);
  const [busy,setBusy]=useState(false);

  async function load() {
    const [pRes,rRes,oRes,sRes]=await Promise.all([
      fetch('/api/saas/admin/plans',{cache:'no-store'}),
      fetch('/api/saas/admin/rates',{cache:'no-store'}),
      fetch('/api/saas/admin/ownership-queue',{cache:'no-store'}),
      fetch('/api/saas/admin/staff-access',{cache:'no-store'}),
    ]);
    if(pRes.ok)setPlans((await pRes.json()).plans??[]);
    if(rRes.ok)setPolicies((await rRes.json()).policies??[]);
    if(oRes.ok){const o=await oRes.json();setUnowned(o.unownedBookings??[]);setWorkspaces(o.workspaces??[]);}
    if(sRes.ok)setStaffData(await sRes.json());
  }
  useEffect(()=>{void load();},[]);

  async function savePlan(e:FormEvent) {
    e.preventDefault();setBusy(true);
    try {
      const res=await fetch('/api/saas/admin/plans',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          code:planCode,
          name:planName,
          billingPeriod:'MONTHLY',
          pricePaise:Math.round(Number(planPriceInr)*100),
          includedPalletDays:Number(incPalletDays),
          active:true,
        }),
      });
      if(res.ok){pushToast({title:'Subscription plan saved',tone:'success'});await load();}
    } finally {setBusy(false);}
  }

  async function saveRatePolicy(e:FormEvent) {
    e.preventDefault();setBusy(true);
    try {
      const res=await fetch(`/api/saas/admin/rates/${encodeURIComponent(policyWh)}`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          timezone:'Asia/Kolkata',
          storageBillingBasis:basis,
          palletDayRatePaise:Math.round(Number(palletRateInr)*100),
          cartonHandlingPaise:Math.round(Number(handlingInr)*100),
          orderDispatchPaise:Math.round(Number(dispatchInr)*100),
          partialDayRule:'CEIL_FULL_DAY',
        }),
      });
      if(res.ok){pushToast({title:'Facility billing policy updated',tone:'success'});await load();}
    } finally {setBusy(false);}
  }

  async function runBackfill() {
    setBusy(true);
    try {
      const res=await fetch('/api/saas/admin/migrate-workspaces',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      const data=await res.json();
      if(res.ok){pushToast({title:'Backfill complete',description:`${data.migratedBookings} bookings migrated · ${data.flaggedRecords} flagged`,tone:'success'});await load();}
    } finally {setBusy(false);}
  }

  return <section className="grid gap-4">
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(300px,1fr))',gap:14}}>
      <form className="panel" style={{padding:18,display:'grid',gap:10}} onSubmit={savePlan}>
        <div><h3><Layers size={15}/> Subscription Plans <InfoTip tipKey="admin.saas.subVsVar"/></h3></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
          <label>Code<input value={planCode} onChange={e=>setPlanCode(e.target.value)} required/></label>
          <label>Name<input value={planName} onChange={e=>setPlanName(e.target.value)} required/></label>
          <label>Monthly ₹<input type="number" min={0} value={planPriceInr} onChange={e=>setPlanPriceInr(Number(e.target.value))} required/></label>
          <label>Included Pallet-Days<input type="number" min={0} value={incPalletDays} onChange={e=>setIncPalletDays(Number(e.target.value))}/><FieldHint hintKey="includedPalletDays"/></label>
        </div>
        <button type="submit" className="button small" disabled={busy}>Save Plan</button>
        {plans.length>0&&<div className="table-wrap"><table>
          <thead><tr><th>Plan</th><th>Fee</th><th>Included</th></tr></thead>
          <tbody>{plans.map(p=><tr key={p.id}><td>{p.name}</td><td className="tabular">{formatPaiseINR(p.pricePaise)}</td><td className="tabular">{p.includedPalletDays} pd</td></tr>)}</tbody>
        </table></div>}
      </form>

      <form className="panel" style={{padding:18,display:'grid',gap:10}} onSubmit={saveRatePolicy}>
        <div><h3><DollarSign size={15}/> Facility Rate Policy <InfoTip tipKey="seller.billingBasis"/></h3></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
          <label>Warehouse<input value={policyWh} onChange={e=>setPolicyWh(e.target.value)} required/></label>
          <label>Billing basis<select value={basis} onChange={e=>setBasis(e.target.value as StorageBillingBasis)}>
            {STORAGE_BILLING_BASES.map(b=><option key={b} value={b}>{b}</option>)}
          </select><FieldHint hintKey="billingBasisField"/></label>
          <label>Pallet/Day ₹<input type="number" min={0} step="0.01" value={palletRateInr} onChange={e=>setPalletRateInr(Number(e.target.value))} required/></label>
          <label>Carton Handling ₹<input type="number" min={0} step="0.01" value={handlingInr} onChange={e=>setHandlingInr(Number(e.target.value))}/></label>
          <label>Pickup Release ₹<input type="number" min={0} step="0.01" value={dispatchInr} onChange={e=>setDispatchInr(Number(e.target.value))}/></label>
        </div>
        <button type="submit" className="button small" disabled={busy}>Save Policy</button>
        {policies.length>0&&<div className="table-wrap"><table>
          <thead><tr><th>Warehouse</th><th>Basis</th><th>Pallet/Day</th></tr></thead>
          <tbody>{policies.map(p=><tr key={p.id}><td>{p.warehouse}</td><td>{p.storageBillingBasis}</td><td className="tabular">{formatPaiseINR(p.palletDayRatePaise)}</td></tr>)}</tbody>
        </table></div>}
      </form>
    </div>

    <div className="panel" style={{padding:18,display:'grid',gap:10}}>
      <div className="record-title">
        <div><h3><Database size={15}/> Workspace Backfill &amp; Reconciliation Queue</h3></div>
        <button type="button" className="button secondary small" disabled={busy} onClick={()=>void runBackfill()}>Run Ownership Backfill</button>
      </div>
      {unowned.length>0?(
        <div className="table-wrap"><table>
          <thead><tr><th>Booking</th><th>Facility</th><th>Assign Workspace</th></tr></thead>
          <tbody>{unowned.map(b=><tr key={b.key}>
            <td className="tabular">{b.key}</td><td>{b.facility}</td>
            <td><select onChange={async e=>{if(!e.target.value)return;await fetch('/api/saas/admin/reconcile-owner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({bookingKey:b.key,workspaceId:e.target.value})});await load();}}>
              <option value="">Select workspace…</option>
              {workspaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
            </select></td>
          </tr>)}</tbody>
        </table></div>
      ):<p className="muted">No unowned records pending reconciliation.</p>}
    </div>

    {staffData&&<div className="panel table-wrap">
      <h3><ShieldCheck size={15}/> Staff Facility Access</h3>
      <table>
        <thead><tr><th>Staff</th><th>Role</th><th>Assigned Facilities</th></tr></thead>
        <tbody>{staffData.staff.map(u=>{
          const userGrants=staffData.grants.filter(g=>g.userId===u.id).map(g=>g.warehouse);
          return <tr key={u.id}>
            <td><strong>{u.name}</strong><br/><small className="muted">{u.email}</small></td>
            <td>{u.role}</td>
            <td>{['super-admin','operations-manager'].includes(u.role)?'All facilities':(userGrants.join(', ')||'None assigned')}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </section>;
}

export function AdminSaasAnalyticsView() {
  const [data,setData]=useState<any|null>(null);

  useEffect(()=>{
    fetch('/api/saas/admin/analytics',{cache:'no-store'})
      .then(r=>r.ok?r.json():null)
      .then(setData)
      .catch(()=>{});
  },[]);

  if(!data)return <div className="panel" style={{padding:20}}>Loading multi-tenant SaaS analytics…</div>;
  const {totals,definitions,workspaces,facilities}=data;

  return <section className="grid gap-4">
    <AnimatedCardGrid variant="portal" disableParallax className="metric-cards">
      <AnimatedCard variant="portal" interactive disableParallax className="panel" title={definitions.activeWorkspaces}><span className="kpi-label-inline">Active Workspaces <InfoTip label="Active Seller Workspaces" what={definitions.activeWorkspaces} why="Measures total B2B tenant companies actively onboarded onto ZYNTEK."/></span><strong className="tabular">{totals.activeWorkspaces}</strong></AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="panel" title={definitions.warehouseUtilizationPct}><span className="kpi-label-inline">Warehouse Utilization <InfoTip tipKey="admin.kpi.occupancy"/></span><strong className="tabular">{totals.warehouseUtilizationPct}%</strong><small className="muted">{totals.occupiedPositions}/{totals.totalUsablePositions} pos</small></AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="panel" title={definitions.receivedVsExpected}><span className="kpi-label-inline">Received vs Expected <InfoTip label="Received vs Expected Units" what={definitions.receivedVsExpected} why="Tracks inbound dock fulfillment accuracy against scheduled seller manifests."/></span><strong className="tabular">{totals.receivedUnits} / {totals.expectedUnits}</strong></AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="panel" title={definitions.unresolvedDiscrepancies}><span className="kpi-label-inline">Open Discrepancies <InfoTip tipKey="admin.saas.discrepancies"/></span><strong className="tabular">{totals.unresolvedDiscrepancies}</strong></AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="panel" title={definitions.subscriptionRevenuePaise}><span className="kpi-label-inline">Subscription Revenue <InfoTip tipKey="admin.saas.subVsVar"/></span><strong className="tabular">{formatPaiseINR(totals.subscriptionRevenuePaise)}</strong></AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="panel" title={definitions.variableWarehouseRevenuePaise}><span className="kpi-label-inline">Variable Warehouse Charges <InfoTip tipKey="admin.saas.subVsVar"/></span><strong className="tabular">{formatPaiseINR(totals.variableWarehouseRevenuePaise)}</strong></AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="panel" title={definitions.paymentsCollectedPaise}><span className="kpi-label-inline">Payments Collected <InfoTip tipKey="admin.kpi.netRevenue"/></span><strong className="tabular">{formatPaiseINR(totals.paymentsCollectedPaise)}</strong></AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="panel" title={definitions.outstandingBalancesPaise}><span className="kpi-label-inline">Outstanding Balances <InfoTip label="Outstanding Statement Balances" what={definitions.outstandingBalancesPaise} why="Identifies unpaid finalized seller invoices needing finance follow-up."/></span><strong className="tabular">{formatPaiseINR(totals.outstandingBalancesPaise)}</strong></AnimatedCard>
    </AnimatedCardGrid>

    <div className="panel table-wrap">
      <h3><Building2 size={15}/> Seller Workspaces</h3>
      <table>
        <thead><tr><th>Workspace</th><th>Plan</th><th>Active Bookings</th><th>Onsite Units</th><th>Discrepancies</th><th>Invoiced</th><th>Collected</th><th>Outstanding</th><th>Drilldown</th></tr></thead>
        <tbody>{workspaces.map((w:any)=><tr key={w.id}>
          <td><strong>{w.name}</strong><br/><small className="muted">{w.slug}</small></td>
          <td>{w.planName}</td>
          <td className="tabular">{w.activeBookings}</td>
          <td className="tabular">{w.onsiteUnits}</td>
          <td className="tabular">{w.openDiscrepancies}</td>
          <td className="tabular">{formatPaiseINR(w.invoicedPaise)}</td>
          <td className="tabular">{formatPaiseINR(w.collectedPaise)}</td>
          <td className="tabular"><strong>{formatPaiseINR(w.outstandingPaise)}</strong></td>
          <td><Link className="text-link" href={w.drilldownHref}>Inspect <ArrowUpRight size={13}/></Link></td>
        </tr>)}</tbody>
      </table>
    </div>

    <div className="panel table-wrap">
      <h3><BarChart3 size={15}/> Facility Utilization &amp; Receipts</h3>
      <table>
        <thead><tr><th>Facility</th><th>Occupied / Usable</th><th>Utilization</th><th>Received / Expected</th><th>Discrepancies</th></tr></thead>
        <tbody>{facilities.map((f:any)=><tr key={f.warehouse}>
          <td><strong>{f.title}</strong></td>
          <td className="tabular">{f.occupiedPositions} / {f.usablePositions}</td>
          <td className="tabular">{f.utilizationPct}%</td>
          <td className="tabular">{f.receivedUnits} / {f.expectedUnits}</td>
          <td className="tabular">{f.openDiscrepancies}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
