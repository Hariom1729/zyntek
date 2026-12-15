'use client';

import {useEffect,useState} from 'react';
import {CheckCircle2,Download,Landmark,RefreshCw,Search,Send,ShieldCheck,SlidersHorizontal,Wallet} from 'lucide-react';
import {
  RAZORPAY_ACCOUNT_REGEX,
  type AdminSellerPayoutRowDto,
  type SellerPayoutBatchDto,
} from '@shared/marketplace-payouts-shared';
import {inr} from '@shared/space-utils';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {post,Status,useJob} from './interactive';
import {pushToast} from './toast-provider';

type OverviewData={
  marketplace:{defaultCommissionPct:number;commissionGstPct:number;tcsEnabled:boolean;tcsPct:number;returnHoldDays:number;payoutRailMode:string};
  kpis:{totalPendingHoldPaise:number;totalEligiblePaise:number;totalSettledPaise:number;totalCommissionEarnedPaise:number};
  sellers:AdminSellerPayoutRowDto[];
  batches:SellerPayoutBatchDto[];
  routeLiveEnabled:boolean;
};

export function ControlCenterPayoutsManager({
  canEdit,
  onMutated,
}:{
  canEdit:boolean;
  onMutated:()=>void;
}) {
  const [data,setData]=useState<OverviewData|null>(null);
  const [loading,setLoading]=useState(true);
  const [search,setSearch]=useState('');
  const [settleSeller,setSettleSeller]=useState<AdminSellerPayoutRowDto|null>(null);
  const [utrInput,setUtrInput]=useState('');
  const [railInput,setRailInput]=useState<'MANUAL_UTR'|'RAZORPAY_ROUTE'>('MANUAL_UTR');
  const [notesInput,setNotesInput]=useState('');
  const [overrideSeller,setOverrideSeller]=useState<AdminSellerPayoutRowDto|null>(null);
  const [overridePct,setOverridePct]=useState('');
  const [rzpAccountInput,setRzpAccountInput]=useState('');
  const job=useJob();

  async function reload() {
    setLoading(true);
    try {
      const res=await fetch('/api/admin/payouts',{cache:'no-store'});
      if(res.ok)setData(await res.json() as OverviewData);
    } finally {
      setLoading(false);
    }
  }

  useEffect(()=>{void reload();},[]);

  async function runEscrowRelease() {
    if(!canEdit)return;
    await job.run(async()=>{
      const res=await post('admin/payouts/release-eligible',{}) as {checked:number;promoted:number;routeHoldsReleased:number};
      await reload();
      onMutated();
      return `Escrow check complete: promoted ${res.promoted} eligible entry(ies).`;
    });
  }

  async function submitSettle() {
    if(!settleSeller||!canEdit)return;
    await job.run(async()=>{
      const res=await post('admin/payouts/settle',{
        sellerUserId:settleSeller.sellerUserId,
        ledgerIds:settleSeller.eligibleLedgerIds,
        payoutRail:railInput,
        utrNumber:railInput==='MANUAL_UTR'?utrInput.trim():undefined,
        notes:notesInput.trim()||undefined,
      }) as {batch:{batchNumber:string;netPayoutPaise:number}};
      setSettleSeller(null);
      setUtrInput('');
      setNotesInput('');
      await reload();
      onMutated();
      pushToast({title:`Settled ${res.batch.batchNumber}`,description:inr(res.batch.netPayoutPaise),tone:'success'});
      return `Settled ${res.batch.batchNumber} (${inr(res.batch.netPayoutPaise)}).`;
    });
  }

  async function submitOverride() {
    if(!overrideSeller||!canEdit)return;
    const trimmedPct=overridePct.trim();
    const pctVal=trimmedPct===''?null:Math.max(0,Math.min(100,Number(trimmedPct)));
    const rzpTrim=rzpAccountInput.trim();
    if(rzpTrim&&!RAZORPAY_ACCOUNT_REGEX.test(rzpTrim)) {
      pushToast({title:'Invalid Linked Account ID',description:'Razorpay Route account ID must start with acc_.',tone:'error'});
      return;
    }
    await job.run(async()=>{
      await post('admin/payouts/seller-override',{
        sellerUserId:overrideSeller.sellerUserId,
        commissionOverridePct:pctVal,
        ...(rzpTrim?{razorpayAccountId:rzpTrim}:{}),
      });
      setOverrideSeller(null);
      setRzpAccountInput('');
      await reload();
      onMutated();
      return `Updated commission & payout settings for ${overrideSeller.businessName}.`;
    });
  }

  const sellers=(data?.sellers??[]).filter(s=>{
    const q=search.trim().toLowerCase();
    return !q||[s.businessName,s.email,s.verificationStatus].join(' ').toLowerCase().includes(q);
  });

  return <section className="cc-section">
    <div className="cc-section-head">
      <div>
        <h3>Marketplace Seller Payouts &amp; Escrow Ledger</h3>
        <p className="muted">
          Rail: <strong>{data?.marketplace.payoutRailMode==='RAZORPAY_ROUTE'?'Razorpay Route + Ledger':'Manual Settlement Ledger'}</strong> · Hold: <strong className="tabular-nums">{data?.marketplace.returnHoldDays??7}d</strong> post-delivery
        </p>
      </div>
      <div className="actions">
        <a className="button secondary small" href="/api/admin/payouts?format=csv">
          <Download size={14}/> Export CSV
        </a>
        {canEdit&&<button type="button" className="button secondary small" disabled={job.busy} onClick={()=>void runEscrowRelease()}>
          <RefreshCw size={14}/> Release Due Holds
        </button>}
      </div>
    </div>

    <AnimatedCardGrid variant="portal" disableParallax className="cc-summary tabular-nums">
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">On-Hold Escrow</span><Wallet size={15}/></div>
        <p className="ops-value">{inr(data?.kpis.totalPendingHoldPaise??0)}</p>
        <p className="ops-kpi-note">Return window active</p>
      </AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Eligible to Settle</span><Send size={15}/></div>
        <p className="ops-value">{inr(data?.kpis.totalEligiblePaise??0)}</p>
        <p className="ops-kpi-note">Ready for UTR / Route payout</p>
      </AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Settled to Sellers</span><CheckCircle2 size={15}/></div>
        <p className="ops-value">{inr(data?.kpis.totalSettledPaise??0)}</p>
        <p className="ops-kpi-note">{data?.batches.length??0} payout batches</p>
      </AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Platform Commission</span><Landmark size={15}/></div>
        <p className="ops-value">{inr(data?.kpis.totalCommissionEarnedPaise??0)}</p>
        <p className="ops-kpi-note">Default {(data?.marketplace.defaultCommissionPct??10).toFixed(1)}%</p>
      </AnimatedCard>
    </AnimatedCardGrid>

    <Status job={job}/>

    {settleSeller&&<div className="ops-card cc-card-form" style={{marginBottom:16}}>
      <div className="cc-card-head">
        <h4>Settle Payout — {settleSeller.businessName}</h4>
        <button type="button" className="button secondary small" onClick={()=>setSettleSeller(null)}>Cancel</button>
      </div>
      <div className="split">
        <label>Net Eligible Payout<input readOnly className="tabular-nums" value={inr(settleSeller.eligibleNetPaise)}/></label>
        <label>Payout Rail
          <select value={railInput} onChange={e=>setRailInput(e.target.value as 'MANUAL_UTR'|'RAZORPAY_ROUTE')}>
            <option value="MANUAL_UTR">Manual Bank Transfer (NEFT / IMPS / RTGS)</option>
            {settleSeller.hasRazorpayAccount&&<option value="RAZORPAY_ROUTE">Razorpay Route ({settleSeller.razorpayAccountIdMasked})</option>}
          </select>
        </label>
        {railInput==='MANUAL_UTR'&&<label>Bank UTR / Reference *
          <input value={utrInput} onChange={e=>setUtrInput(e.target.value)} placeholder="e.g. UTRHDFC261213001"/>
        </label>}
        <label>Settlement Notes
          <input value={notesInput} onChange={e=>setNotesInput(e.target.value)} placeholder="Weekly cycle"/>
        </label>
      </div>
      <div className="actions">
        <button type="button" className="button small" disabled={job.busy||(railInput==='MANUAL_UTR'&&utrInput.trim().length<4)} onClick={()=>void submitSettle()}>
          <Send size={14}/> Confirm Settlement ({inr(settleSeller.eligibleNetPaise)})
        </button>
      </div>
    </div>}

    {overrideSeller&&<div className="ops-card cc-card-form" style={{marginBottom:16}}>
      <div className="cc-card-head">
        <h4>Seller Commission Override &amp; Route Account — {overrideSeller.businessName}</h4>
        <button type="button" className="button secondary small" onClick={()=>setOverrideSeller(null)}>Cancel</button>
      </div>
      <div className="split">
        <label>Commission Override % (blank = category/global default)
          <input type="number" min="0" max="100" step="0.1" className="tabular-nums" value={overridePct}
            onChange={e=>setOverridePct(e.target.value)} placeholder="Inherit global/category"/>
        </label>
        <label>Razorpay Route Linked Account ID ({overrideSeller.razorpayAccountIdMasked||'Not linked'})
          <input value={rzpAccountInput} onChange={e=>setRzpAccountInput(e.target.value)} placeholder="acc_... (leave blank to keep existing)"/>
        </label>
      </div>
      <div className="actions">
        <button type="button" className="button small" disabled={job.busy} onClick={()=>void submitOverride()}>
          Save Seller Override
        </button>
      </div>
    </div>}

    <div className="panel cc-card">
      <div className="cc-toolbar">
        <label className="cc-search-box">
          <Search size={15} aria-hidden="true"/>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search seller business, email, or KYC status…"/>
        </label>
      </div>

      {loading&&!data?<p className="muted" style={{margin:0}}>Loading seller payout ledger…</p>:
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Seller payouts table">
        <table className="cc-table tabular-nums">
          <thead>
            <tr>
              <th>Seller</th>
              <th>KYC</th>
              <th>Bank / Route</th>
              <th>Comm %</th>
              <th>On Hold</th>
              <th>Eligible</th>
              <th>Settled</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {sellers.map(s=><tr key={s.sellerUserId}>
              <td>
                <strong>{s.businessName}</strong>
                <small className="cc-slug">{s.email}</small>
              </td>
              <td><span className={'status '+(s.verificationStatus==='VERIFIED'?'positive':'')}>{s.verificationStatus}</span></td>
              <td>
                {s.bankAccountMasked?<><strong>{s.bankAccountMasked}</strong><small className="cc-slug">{s.bankName||'Bank'} · {s.bankIfsc}</small></>:<span className="muted">Not set</span>}
              </td>
              <td>{(s.effectiveCommissionBps/100).toFixed(2)}%</td>
              <td>{inr(s.pendingHoldPaise)}</td>
              <td><strong>{inr(s.eligibleNetPaise)}</strong></td>
              <td>{inr(s.settledTotalPaise)}</td>
              <td>
                <div className="cc-row-actions">
                  {canEdit&&<button type="button" className="button secondary small"
                    onClick={()=>{setOverrideSeller(s);setOverridePct(s.commissionOverrideBps!=null?(s.commissionOverrideBps/100).toString():'');setRzpAccountInput('');}}>
                    <SlidersHorizontal size={13}/> Rate
                  </button>}
                  {canEdit&&s.eligibleNetPaise>0&&s.verificationStatus==='VERIFIED'&&<button type="button" className="button small"
                    onClick={()=>{setSettleSeller(s);setRailInput(s.hasRazorpayAccount&&data?.marketplace.payoutRailMode==='RAZORPAY_ROUTE'?'RAZORPAY_ROUTE':'MANUAL_UTR');setUtrInput('');}}>
                    <Send size={13}/> Settle
                  </button>}
                </div>
              </td>
            </tr>)}
            {!sellers.length&&<tr><td colSpan={8} className="cc-empty-cell">No seller accounts with KYC profiles or order splits yet.</td></tr>}
          </tbody>
        </table>
      </div>}
    </div>

    {(data?.batches.length??0)>0&&<div className="panel cc-card" style={{marginTop:16}}>
      <h4 style={{margin:'0 0 10px'}}>Recent Settlement Batches ({data!.batches.length})</h4>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Recent settlement batches">
        <table className="cc-table tabular-nums">
          <thead><tr><th>Batch</th><th>Seller</th><th>Rail</th><th>UTR / Transfer</th><th>Net Payout</th><th>Settled</th><th>Statement</th></tr></thead>
          <tbody>
            {data!.batches.slice(0,25).map(b=><tr key={b.id}>
              <td><strong>{b.batchNumber}</strong><small className="cc-slug">{b.entryCount} entry(ies)</small></td>
              <td>{b.businessName||'Seller'}</td>
              <td>{b.payoutRail}</td>
              <td><code>{b.utrNumber||b.razorpayTransferId||'—'}</code></td>
              <td><strong>{inr(b.netPayoutPaise)}</strong></td>
              <td>{b.settledAt?b.settledAt.slice(0,10):'—'}</td>
              <td><a className="button secondary small" href={`/api/seller/payouts/statement/${encodeURIComponent(b.id)}`}><Download size={13}/> PDF</a></td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </div>}
  </section>;
}
