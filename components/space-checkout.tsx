'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {AlertCircle,ArrowLeft,ArrowRight,CalendarDays,Check,CreditCard,Loader2,LockKeyhole,RefreshCw,ShieldCheck,Warehouse} from 'lucide-react';
import {inr,typeLabel,type Layout,type PositionInventory,type Review} from '@/lib/space-shared';
import type {SpaceQuoteResult} from '@/lib/warehouse-spaces';
import {BookingJourneyStepper,HoldCountdown,StorageLocationPreview,spaceGet,type HoldView} from './warehouse-map';
import {post,Upload} from './interactive';

type Slot={key:string;date:string;time:string};
type Place={key:string;title:string;terms?:string;restrictions?:string;depositPercent?:number;addons:{key:string;title:string;price:number}[]};
type OrderResponse={
  key:string;
  order:string;
  razorpayOrderId:string;
  bookingKey:string;
  reference:string;
  amount:number;
  currency:string;
  expiresAt:string;
  sandbox?:boolean;
  sandboxPaymentId?:string;
  sandboxSignature?:string;
};
type RazorpayWidget={
  open:()=>void;
  on:(event:string,fn:(resp?:{error?:{description?:string;reason?:string}})=>void)=>void;
};

let loader:Promise<void>|undefined;
async function loadRazorpaySdk() {
  const win=window as Window&{Razorpay?:new (input:Record<string,unknown>)=>RazorpayWidget};
  if(!win.Razorpay){
    loader??=new Promise<void>((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://checkout.razorpay.com/v1/checkout.js';
      script.async=true;
      script.onload=()=>resolve();
      script.onerror=()=>{loader=undefined;script.remove();reject(Error('Razorpay checkout script could not load. Check your network and retry.'));};
      document.head.append(script);
    });
  }
  if(loader)await loader;
  if(!win.Razorpay)throw Error('Razorpay checkout script did not initialize.');
  return win.Razorpay;
}

export function SpaceCheckout({
  hold,
  place,
  ready,
  sandboxAllowed=false,
  preview,
  documents,
  name,
  email,
  layout,
  occupancy,
}:{
  hold:HoldView;
  place:Place;
  ready:boolean;
  sandboxAllowed?:boolean;
  preview:boolean;
  documents:boolean;
  name:string;
  email:string;
  layout?:Layout;
  occupancy?:Record<string,PositionInventory>;
}) {
  const [review,setReview]=useState<Review>({addons:[],deposit:false});
  const [coupon,setCoupon]=useState('');
  const [quote,setQuote]=useState<SpaceQuoteResult>();
  const [slots,setSlots]=useState<Slot[]>([]);
  const [holdExpiresAt,setHoldExpiresAt]=useState(hold.expiresAt);
  const [error,setError]=useState('');
  const [failureReason,setFailureReason]=useState('');
  const [loading,setLoading]=useState(true);
  const [expired,setExpired]=useState(hold.state==='expired');
  const [booking,setBooking]=useState(hold.bookingKey??'');
  const [processing,setProcessing]=useState(false);
  const [verifying,setVerifying]=useState(false);
  const [dismissed,setDismissed]=useState(false);
  const [status,setStatus]=useState('');
  const [orderId,setOrderId]=useState('');
  const [terminal,setTerminal]=useState(false);
  const [returning,setReturning]=useState(false);

  const bookingPoll=useRef(0);
  const form=useRef<HTMLFormElement>(null);
  const selection=hold.selection;
  const map='/warehouse-booking/'+place.key+'/map?'+new URLSearchParams({start:hold.start,end:hold.end});
  const inputBase='warehouses/holds/'+hold.id;
  const paymentEnabled=(ready||sandboxAllowed)&&!preview;

  useEffect(()=>{
    if(expired||booking){setLoading(false);return;}
    let ignore=false;
    setLoading(true);setError('');
    const timer=setTimeout(()=>{
      post(inputBase+'/price',review).then(result=>{
        if(ignore)return;
        setQuote(result.quote);
        setSlots(result.slots);
      }).catch(err=>{
        if(!ignore){setError((err as Error).message);setQuote(undefined);}
      }).finally(()=>{
        if(!ignore)setLoading(false);
      });
    },review.coupon?220:0);
    return()=>{ignore=true;clearTimeout(timer);};
  },[review,expired,booking,inputBase]);

  useEffect(()=>{
    if(!booking||terminal)return;
    let active=true,clock:ReturnType<typeof setTimeout>;
    async function poll(){
      try{
        const record=await spaceGet<{status:string;note?:string}>(place.key+'/booking/'+booking);
        if(!active)return;
        if(['confirmed','active','rescheduled'].includes(record.status)){
          location.assign('/warehouse-booking/confirmation/'+booking);
          return;
        }
        if(['expired','payment_failed','cancelled','resolution','refunded'].includes(record.status)){
          setVerifying(false);
          setStatus(record.note||({
            expired:'This hold expired before payment was confirmed.',
            payment_failed:'Payment failed and your positions were released.',
            cancelled:'This booking was cancelled.',
            resolution:'Payment needs a staff review.',
            refunded:'Payment has been refunded.',
          }[record.status]??'Booking updated.'));
          setTerminal(true);
          return;
        }
        if(++bookingPoll.current<100)clock=setTimeout(poll,1800);
        else setStatus('You can check for a confirmed payment in Your bookings.');
      }catch{
        if(active&&++bookingPoll.current<10)clock=setTimeout(poll,2000);
      }
    }
    void poll();
    return()=>{active=false;clearTimeout(clock);};
  },[booking,terminal,place.key]);

  async function verifyAndConfirm(payload:{
    bookingKey:string;
    razorpay_order_id:string;
    razorpay_payment_id:string;
    razorpay_signature:string;
    method?:string;
  }) {
    setVerifying(true);
    setDismissed(false);
    setFailureReason('');
    setStatus('Verifying payment & locking your warehouse slots…');
    try {
      const verified=await post('warehouses/bookings/razorpay-verify',payload) as {ok?:boolean;status?:string;bookingKey?:string};
      const targetKey=verified.bookingKey||payload.bookingKey;
      if(verified.status==='confirmed'||verified.ok){
        location.assign('/warehouse-booking/confirmation/'+encodeURIComponent(targetKey));
        return;
      }
      setStatus('Payment recorded. Finalizing confirmation…');
    } catch(err) {
      setVerifying(false);
      setError((err as Error).message||'Payment signature could not be verified.');
    }
  }

  async function begin(event?:FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if(processing||verifying||expired||!paymentEnabled||(!quote&&!booking))return;
    const entered=form.current?new FormData(form.current):null;
    const customer={
      ...(entered?Object.fromEntries(entered):{}),
      name:String(entered?.get('name')??name),
      email:String(entered?.get('email')??email),
      phone:String(entered?.get('phone')??''),
      category:String(entered?.get('category')??selection.category??''),
      documentKey:entered?.get('document')||undefined,
      whatsappConsent:entered?.has('whatsappConsent')??false,
    };

    setProcessing(true);
    setError('');
    setFailureReason('');
    setDismissed(false);
    setStatus('');

    try{
      const data=await post('warehouses/bookings/razorpay-order',{
        holdId:hold.id,
        ...(booking?{resume:true}:{customer,review,token:quote?.token??''}),
      }) as OrderResponse;

      setBooking(data.bookingKey);
      setOrderId(data.razorpayOrderId);
      if(data.expiresAt)setHoldExpiresAt(data.expiresAt);

      if(data.sandbox&&data.sandboxPaymentId&&data.sandboxSignature){
        await verifyAndConfirm({
          bookingKey:data.bookingKey,
          razorpay_order_id:data.razorpayOrderId,
          razorpay_payment_id:data.sandboxPaymentId,
          razorpay_signature:data.sandboxSignature,
          method:'sandbox',
        });
        return;
      }

      const Razorpay=await loadRazorpaySdk();
      const isDark=typeof document!=='undefined'&&document.documentElement.dataset.theme==='dark';
      const widget=new Razorpay({
        key:data.key,
        order_id:data.razorpayOrderId,
        amount:data.amount,
        currency:data.currency||'INR',
        name:'ZYNTEK Warehousing',
        description:`${place.title} · ${(selection.codes??[]).join(', ')} (${data.bookingKey})`,
        prefill:{name:customer.name,email:customer.email,contact:customer.phone},
        notes:{bookingKey:data.bookingKey,warehouseId:place.key,holdId:hold.id,type:'warehouse_booking'},
        theme:{color:isDark?'#111111':'#262626'},
        modal:{
          ondismiss:()=>{
            setProcessing(false);
            setDismissed(true);
            setStatus('Payment cancelled — your slots remain held while the countdown is active.');
          },
        },
        handler:async(result:Record<string,string>)=>{
          await verifyAndConfirm({
            bookingKey:data.bookingKey,
            razorpay_order_id:result.razorpay_order_id,
            razorpay_payment_id:result.razorpay_payment_id,
            razorpay_signature:result.razorpay_signature,
          });
        },
      });
      widget.on('payment.failed',resp=>{
        const reason=resp?.error?.description||resp?.error?.reason||'Payment authorization failed at Razorpay.';
        setProcessing(false);
        setFailureReason(reason);
      });
      widget.open();
    }catch(err){
      setError((err as Error).message);
    }finally{
      setProcessing(false);
    }
  }

  async function handleReturnToMap() {
    if(returning||verifying)return;
    setReturning(true);
    setError('');
    try{
      if(booking&&!terminal){
        await post('warehouses/holds/'+hold.id+'/release',{});
      }
      location.assign(map);
    }catch(err){
      setReturning(false);
      setError((err as Error).message||'Could not release the pending payment hold. Please try again.');
    }
  }

  const storageTypesList=quote?.storageTypes?.map(t=>typeLabel[t]).join(', ')||(selection.requirement?typeLabel[selection.requirement]:'Mixed storage');
  const payLabel=verifying?'Verifying payment & locking slots…':processing?'Preparing Razorpay checkout…':booking?'Retry / Reopen Payment':quote?'Pay '+inr(quote.amount)+' via Razorpay':'Check price';

  return <div className="space-checkout">
    <BookingJourneyStepper currentStep={verifying?10:booking?9:7}/>
    <div className="checkout-status-line">
      <small className="card-meta-inline" style={{display:'inline-flex',alignItems:'center',gap:6}}><LockKeyhole size={14}/> Secure Razorpay Checkout</small>
      <span>Positions held for <HoldCountdown expiresAt={holdExpiresAt} onExpire={()=>setExpired(true)}/></span>
    </div>

    <div className="space-checkout-grid">
      <form className="panel form space-checkout-form" ref={form} onSubmit={begin}>
        <div className="checkout-step-heading">
          <span className="service-icon"><Warehouse size={21}/></span>
          <div>
            <h2>Customer and receiving details</h2>
            <p>Provide company, billing, product category, and inbound receiving appointment details.</p>
          </div>
        </div>

        <fieldset disabled={!!booking||expired||verifying}>
          <legend className="sr-only">Warehouse receiving and customer details</legend>
          <div className="split">
            <label>Full name<input name="name" defaultValue={name} maxLength={150} required/></label>
            <label>Company name<input name="company" maxLength={150} required/></label>
          </div>
          <div className="split">
            <label>Email<input name="email" type="email" defaultValue={email} required/></label>
            <label>Phone number<input name="phone" type="tel" minLength={7} maxLength={150} required/></label>
          </div>
          <div className="split">
            <label>GST number (optional)<input name="gst" maxLength={20}/></label>
            <label>Product category<input name="category" defaultValue={selection.category} maxLength={150} placeholder="e.g. Apparel, Electronics"/></label>
          </div>
          <div className="split">
            <label>Emergency contact (optional)<input name="emergency" maxLength={150}/></label>
            <label>Receiving appointment (IST)
              <select value={review.slot??''} onChange={e=>setReview(current=>({...current,slot:e.target.value||undefined}))} required>
                <option value="">Choose an appointment</option>
                {slots.map(slot=><option value={slot.key} key={slot.key}>{slot.date} · {slot.time}</option>)}
              </select>
            </label>
          </div>
          <label>Billing address<textarea name="billingAddress" rows={2} minLength={5} maxLength={500} required/></label>
          {!loading&&!slots.length&&<p className="notice">There are no receiving appointments in this date range. Change the dates or ask the warehouse team.</p>}
          <label>Special instructions<textarea name="instructions" rows={2} maxLength={1000}/></label>
          {documents&&<Upload privateFile name="document" label="Required / supporting documents (optional PDF or image)"/>}
          <label className="inline-label"><input name="whatsappConsent" type="checkbox"/>Send booking updates on WhatsApp when available</label>
        </fieldset>

        <fieldset disabled={!!booking||expired||verifying}>
          <legend>Optional add-ons, coupons &amp; deposit options</legend>
          {place.addons.length>0?<div className="booking-addons">{place.addons.map(addon=><label className="inline-label" key={addon.key}>
            <input type="checkbox" checked={review.addons.includes(addon.key)} onChange={e=>setReview(current=>({...current,addons:e.target.checked?[...current.addons,addon.key]:current.addons.filter(value=>value!==addon.key)}))}/>
            {addon.title}<strong>{inr(Math.round(addon.price*100))}</strong></label>)}</div>:<p className="muted">No optional add-on services are configured for this warehouse.</p>}
          {!!place.depositPercent&&place.depositPercent<100&&<label className="inline-label"><input type="checkbox" checked={review.deposit} onChange={e=>setReview(current=>({...current,deposit:e.target.checked}))}/> Pay a {place.depositPercent}% booking deposit now (balance on arrival)</label>}
          <div className="split" style={{alignItems:'end'}}>
            <label>Coupon code<input value={coupon} onChange={e=>setCoupon(e.target.value)} maxLength={150} placeholder="Enter coupon code"/></label>
            <button className="button secondary small" type="button" onClick={()=>setReview(current=>({...current,coupon:coupon.trim()||undefined}))}>Apply coupon</button>
          </div>
        </fieldset>

        <div className="payment-method-card">
          <div className="payment-method-head">
            <span className="service-icon"><CreditCard size={18}/></span>
            <div>
              <strong>Pay Online via Razorpay</strong>
              <small>UPI · Credit / Debit Cards · NetBanking · Wallets · 256-bit HMAC verified</small>
            </div>
            <span className="payment-method-shield"><ShieldCheck size={14}/> Verified</span>
          </div>
          {!ready&&sandboxAllowed&&!preview&&<p className="payment-sandbox-note">
            <strong>Sandbox Test Mode:</strong> Live Razorpay keys are not set in `.env`. Completing checkout runs signed local sandbox verification so you can test the full booking &amp; PDF invoice flow end-to-end.
          </p>}
        </div>

        {verifying&&<p className="payment-verifying" role="status"><Loader2 size={16} className="spin"/> Verifying payment signature &amp; locking your warehouse slots…</p>}
        {error&&<p className="form-error" role="alert"><AlertCircle size={15}/> {error}</p>}
        {failureReason&&<div className="payment-banner is-error" role="alert">
          <p><AlertCircle size={15}/> {failureReason}</p>
          {!expired&&<button type="button" className="button small" onClick={()=>void begin()}><RefreshCw size={14}/> Retry Payment</button>}
        </div>}
        {dismissed&&!failureReason&&<div className="payment-banner" role="status">
          <p>{status||'Payment cancelled — your slots remain held while the timer is active.'}</p>
          {!expired&&<button type="button" className="button secondary small" onClick={()=>void begin()}><RefreshCw size={14}/> Resume Payment</button>}
        </div>}
        {status&&!dismissed&&!verifying&&<p className="notice" role="status">{status}</p>}
        {expired&&<p className="notice">The hold has expired. Choose positions again to continue.</p>}
        {!ready&&!sandboxAllowed&&<p className="notice">Online payments are awaiting Razorpay configuration.</p>}
        {preview&&<p className="notice">This is an illustrative floor plan. Payments are disabled for the preview warehouse.</p>}

        <div className="actions">
          <button type="button" className="button secondary" disabled={returning||verifying} onClick={()=>void handleReturnToMap()}>
            <ArrowLeft size={16}/> {returning?'Returning to map…':booking?'Release & change slot':'Change slot on map'}
          </button>
          {!terminal&&<button type="submit" className="button" disabled={expired||returning||!paymentEnabled||processing||verifying||!booking&&(loading||!quote?.size.sufficient||!review.slot)}>
            {payLabel}<ArrowRight size={16}/>
          </button>}
          {!!booking&&<a className="text-link" href="/account/bookings">Your bookings</a>}
        </div>
      </form>

      <aside className="panel space-checkout-summary layer-stack">
        <div className="space-summary-title">
          <div>
            <small className="card-meta-inline">Booking summary</small>
            <h2>{place.title}</h2>
          </div>
          {!terminal&&!verifying&&<button type="button" className="button secondary small" disabled={returning} onClick={()=>void handleReturnToMap()}>
            Change slot
          </button>}
        </div>
        <div className="selected-positions">{(selection.codes??[]).map(code=><span key={code}><Check size={15}/>{code}</span>)}</div>
        {layout&&!!selection.codes?.length&&<StorageLocationPreview warehouse={place.key} title={place.title} layout={layout} selectedCodes={selection.codes} occupancy={occupancy} dates={{start:hold.start,end:hold.end}}/>}
        <p><CalendarDays size={16}/> {hold.start} to {hold.end} {quote?`(${quote.days} days · ${quote.months} billing mo)`:''}</p>
        <p><strong>Storage type:</strong> {storageTypesList}</p>
        {selection.category&&<p><strong>Product category:</strong> {selection.category}</p>}
        {loading&&<p className="checkout-calculating" role="status"><Loader2 size={16} className="spin" aria-hidden="true"/> Calculating your price…</p>}
        {quote&&<>
          <dl className="space-review-list">
            <div><dt>Base storage price</dt><dd>{inr(quote.baseAmount)}</dd></div>
            {quote.addonAmount>0&&<div><dt>Add-on services</dt><dd>{inr(quote.addonAmount)}</dd></div>}
            {quote.surchargeAmount>0&&<div><dt>Handling &amp; surcharges</dt><dd>{inr(quote.surchargeAmount)}</dd></div>}
            {quote.discount>0&&<div><dt>Discounts</dt><dd>−{inr(quote.discount)}</dd></div>}
            <div><dt>GST / Tax</dt><dd>{inr(quote.tax)}</dd></div>
          </dl>
          {quote.lines.length>0&&<details className="space-quote-items">
            <summary>Itemized charges</summary>
            <dl className="space-review-list">{quote.lines.map((line,index)=><div key={index}><dt>{line.label}</dt><dd>{inr(line.amount)}</dd></div>)}</dl>
          </details>}
          <dl className="space-review-list space-payment-totals">
            {quote.deposit>0&&<div><dt>Total incl. GST</dt><dd>{inr(quote.total)}</dd></div>}
            <div className="space-total"><dt>{quote.deposit>0?'Deposit payable now':'Total payable'}</dt><dd>{inr(quote.amount)}</dd></div>
            {quote.deposit>0&&<div><dt>Balance due later</dt><dd>{inr(quote.deposit)}</dd></div>}
          </dl>
        </>}
        {orderId&&<p className="muted" style={{fontVariantNumeric:'tabular-nums'}}>Razorpay Order: {orderId} · Hold extended by +10m during payment.</p>}
        {place.terms&&<><h3>Booking terms</h3><p>{place.terms}</p></>}
        {place.restrictions&&<p>{place.restrictions}</p>}
      </aside>
    </div>
  </div>;
}

export function WarehouseCancel({warehouse,reference}:{warehouse:string;reference:string}){
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  return <div><button className="button secondary small" type="button" disabled={busy} onClick={async()=>{
    if(!window.confirm('Cancel this unused booking? The positions will be released.'))return;
    setBusy(true);setError('');
    try{await post('warehouses/'+warehouse+'/booking/'+reference+'/cancel',{});location.reload();}
    catch(err){setError((err as Error).message);}
    finally{setBusy(false);}
  }}>Cancel unused booking</button>{error&&<p className="form-error" role="alert">{error}</p>}</div>;
}
