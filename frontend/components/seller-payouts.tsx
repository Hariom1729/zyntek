'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {Building2,CheckCircle2,Clock3,Download,Landmark,Lock,ShieldAlert,ShieldCheck,Wallet} from 'lucide-react';
import {
  BANK_ACCOUNT_REGEX,
  IFSC_REGEX,
  type SellerBankProfileDto,
  type SellerPayoutBatchDto,
  type SellerPayoutLedgerDto,
  type SellerPayoutSummaryDto,
} from '@shared/marketplace-payouts-shared';
import {inr} from '@shared/space-utils';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {post,Status,useJob} from './interactive';

type SellerPayoutResponse={
  bankProfile:SellerBankProfileDto;
  verificationStatus:string;
  summary:SellerPayoutSummaryDto;
  ledgers:SellerPayoutLedgerDto[];
  batches:SellerPayoutBatchDto[];
};

export function SellerPayoutsPanel() {
  const [data,setData]=useState<SellerPayoutResponse|null>(null);
  const [loading,setLoading]=useState(true);
  const [editingBank,setEditingBank]=useState(false);
  const [holder,setHolder]=useState('');
  const [accountNumber,setAccountNumber]=useState('');
  const [ifsc,setIfsc]=useState('');
  const [bankName,setBankName]=useState('');
  const [formErr,setFormErr]=useState('');
  const job=useJob();

  async function loadPayouts() {
    setLoading(true);
    try {
      const res=await fetch('/api/seller/payouts',{cache:'no-store'});
      if(res.ok) {
        const json=await res.json() as SellerPayoutResponse;
        setData(json);
        if(!json.bankProfile.hasBankDetails)setEditingBank(true);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(()=>{void loadPayouts();},[]);

  async function saveBank(e:FormEvent) {
    e.preventDefault();
    setFormErr('');
    const cleanAcc=accountNumber.trim();
    const cleanIfsc=ifsc.trim().toUpperCase();
    if(!BANK_ACCOUNT_REGEX.test(cleanAcc)) {
      setFormErr('Account number must be 9–18 digits.');
      return;
    }
    if(!IFSC_REGEX.test(cleanIfsc)) {
      setFormErr('Enter a valid 11-character IFSC code (e.g. HDFC0001234).');
      return;
    }
    await job.run(async()=>{
      await post('seller/payouts/bank',{
        bankAccountHolder:holder.trim(),
        bankAccountNumber:cleanAcc,
        bankIfsc:cleanIfsc,
        bankName:bankName.trim(),
      });
      setAccountNumber('');
      setEditingBank(false);
      await loadPayouts();
      return 'Encrypted payout bank account saved securely.';
    });
  }

  const summary=data?.summary??{
    grossSalesPaise:0,
    commissionAndTaxesPaise:0,
    onHoldEscrowPaise:0,
    eligiblePaise:0,
    processingPaise:0,
    settledPaise:0,
    clawbackOpenPaise:0,
  };
  const verified=data?.verificationStatus==='VERIFIED';

  return <div className="portal-grid">
    <AnimatedCardGrid variant="portal" disableParallax className="cc-summary tabular-nums">
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Gross Sales</span><Wallet size={15}/></div>
        <p className="ops-value">{inr(summary.grossSalesPaise)}</p>
        <p className="ops-kpi-note">Total marketplace item credits</p>
      </AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Commission &amp; Taxes</span><Landmark size={15}/></div>
        <p className="ops-value">{inr(summary.commissionAndTaxesPaise)}</p>
        <p className="ops-kpi-note">Platform fee + GST + Sec. 52 TCS</p>
      </AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">On-Hold Escrow</span><Clock3 size={15}/></div>
        <p className="ops-value">{inr(summary.onHoldEscrowPaise)}</p>
        <p className="ops-kpi-note">Released after return window</p>
      </AnimatedCard>
      <AnimatedCard variant="portal" interactive disableParallax className="ops-card ops-kpi-card">
        <div className="ops-kpi-top"><span className="kpi-label-inline">Eligible / Settled</span><CheckCircle2 size={15}/></div>
        <p className="ops-value">{inr(summary.eligiblePaise+summary.settledPaise)}</p>
        <p className="ops-kpi-note">{inr(summary.eligiblePaise)} ready · {inr(summary.settledPaise)} settled</p>
      </AnimatedCard>
    </AnimatedCardGrid>

    <section className="panel">
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginBottom:10}}>
        <div style={{display:'flex',alignItems:'center',gap:8}}>
          <Building2 size={18}/>
          <div>
            <h3 style={{margin:0}}>Encrypted Bank &amp; Payout Account</h3>
            <small className="muted"><Lock size={12} style={{verticalAlign:'middle'}}/> AES-256-GCM encrypted at rest · Payouts unlock automatically after Verified Seller KYC</small>
          </div>
        </div>
        <div className="actions">
          <span className={'status '+(verified?'positive':'')}>
            {verified?<ShieldCheck size={13}/>:<ShieldAlert size={13}/>} {data?.verificationStatus??'UNVERIFIED'}
          </span>
          {data?.bankProfile.hasBankDetails&&<button type="button" className="button secondary small" onClick={()=>{
            setEditingBank(v=>!v);
            setHolder(data.bankProfile.bankAccountHolder??'');
            setIfsc(data.bankProfile.bankIfsc??'');
            setBankName(data.bankProfile.bankName??'');
            setAccountNumber('');
          }}>
            {editingBank?'Cancel':'Update Bank Account'}
          </button>}
        </div>
      </div>

      <Status job={job}/>

      {data?.bankProfile.hasBankDetails&&!editingBank&&(
        <div className="cc-bank-summary tabular-nums">
          <div><small className="muted">Account Holder</small><strong>{data.bankProfile.bankAccountHolder}</strong></div>
          <div><small className="muted">Bank Name</small><strong>{data.bankProfile.bankName}</strong></div>
          <div><small className="muted">Account Number</small><strong><code>{data.bankProfile.bankAccountMasked}</code></strong></div>
          <div><small className="muted">IFSC</small><strong><code>{data.bankProfile.bankIfsc}</code></strong></div>
        </div>
      )}

      {editingBank&&<form className="form" onSubmit={e=>void saveBank(e)}>
        <div className="split">
          <label>Account Holder Name *<input required value={holder} onChange={e=>setHolder(e.target.value)} placeholder="Nimbus D2C Apparel Pvt Ltd"/></label>
          <label>Bank Name *<input required value={bankName} onChange={e=>setBankName(e.target.value)} placeholder="HDFC Bank"/></label>
        </div>
        <div className="split">
          <label>Bank Account Number * (9–18 digits)<input required inputMode="numeric" value={accountNumber} onChange={e=>setAccountNumber(e.target.value)} placeholder="Enter full account number"/></label>
          <label>IFSC Code *<input required value={ifsc} onChange={e=>setIfsc(e.target.value.toUpperCase())} placeholder="HDFC0001234" maxLength={11}/></label>
        </div>
        {formErr&&<p className="pip-status is-error" role="alert">{formErr}</p>}
        <div className="actions">
          <button type="submit" className="button small" disabled={job.busy}>{job.busy?'Encrypting & Saving…':'Save Bank Details'}</button>
        </div>
      </form>}
    </section>

    <section className="panel">
      <h3>Order Splits &amp; Settlement Ledger ({data?.ledgers.length??0})</h3>
      {loading&&!data?<p className="muted">Loading ledger…</p>:
      !(data?.ledgers.length)?<p className="muted">No seller product orders captured yet. Order splits appear here immediately on payment capture.</p>:
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Seller payout ledger">
        <table className="tabular-nums">
          <thead>
            <tr>
              <th>Order</th>
              <th>Item</th>
              <th>Gross</th>
              <th>Commission</th>
              <th>GST + TCS</th>
              <th>Net Payout</th>
              <th>Status</th>
              <th>UTR / Statement</th>
            </tr>
          </thead>
          <tbody>
            {data!.ledgers.map(row=><tr key={row.id}>
              <td><strong>{row.orderNumber||'—'}</strong><br/><small className="muted">{row.createdAt.slice(0,10)}</small></td>
              <td>{row.entryType==='CLAWBACK_ADJUSTMENT'?'Refund Clawback':(row.productTitle||'Marketplace SKU')}</td>
              <td>{inr(row.grossPaise)}</td>
              <td>{inr(row.commissionPaise)} <small className="muted">({(row.commissionRateBps/100).toFixed(1)}%)</small></td>
              <td>{inr(row.commissionGstPaise+row.tcsPaise)}</td>
              <td><strong>{inr(row.netPaise)}</strong></td>
              <td><span className={'status '+(row.status==='SETTLED'||row.status==='ELIGIBLE'?'positive':'')}>{row.status.replaceAll('_',' ')}</span></td>
              <td>
                {row.batchId?(
                  <a className="button secondary small" href={`/api/seller/payouts/statement/${encodeURIComponent(row.batchId)}`}>
                    <Download size={13}/> {row.utrNumber||'Statement PDF'}
                  </a>
                ):row.utrNumber?<code>{row.utrNumber}</code>:<span className="muted">{row.eligibleAt?`Unlocks ${row.eligibleAt.slice(0,10)}`:'Awaiting delivery'}</span>}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </section>

    {(data?.batches.length??0)>0&&<section className="panel">
      <h3>Settled Payout Statements ({data!.batches.length})</h3>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Seller settlement batches">
        <table className="tabular-nums">
          <thead><tr><th>Batch</th><th>Rail</th><th>UTR / Reference</th><th>Gross</th><th>Deductions</th><th>Net Paid</th><th>Statement</th></tr></thead>
          <tbody>
            {data!.batches.map(b=><tr key={b.id}>
              <td><strong>{b.batchNumber}</strong><br/><small className="muted">{b.settledAt?b.settledAt.slice(0,10):b.createdAt.slice(0,10)}</small></td>
              <td>{b.payoutRail}</td>
              <td><code>{b.utrNumber||b.razorpayTransferId||'—'}</code></td>
              <td>{inr(b.grossPaise)}</td>
              <td>{inr(b.commissionPaise+b.commissionGstPaise+b.tcsPaise)}</td>
              <td><strong>{inr(b.netPayoutPaise)}</strong></td>
              <td><a className="button small" href={`/api/seller/payouts/statement/${encodeURIComponent(b.id)}`}><Download size={13}/> Settlement PDF</a></td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </section>}
  </div>;
}
