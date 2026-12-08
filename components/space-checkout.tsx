'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,ArrowRight,CalendarDays,Check,Loader2,LockKeyhole,Warehouse} from 'lucide-react';
import {inr,typeLabel,type Layout,type PositionInventory,type Review} from '@/lib/space-shared';
import type {SpaceQuoteResult} from '@/lib/warehouse-spaces';
import {BookingJourneyStepper,HoldCountdown,StorageLocationPreview,spaceGet,type HoldView} from './warehouse-map';
import {post,Upload} from './interactive';

type Slot={key:string;date:string;time:string};
type Place={key:string;title:string;terms?:string;restrictions?:string;depositPercent?:number;addons:{key:string;title:string;price:number}[]};
let loader:Promise<void>|undefined;
async function razorpay() {
  const win=window as Window&{Razorpay?:new (input:Record<string,unknown>)=>{open:()=>void;on:(event:string,fn:()=>void)=>void}};
  if(!win.Razorpay)loader??=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://checkout.razorpay.com/v1/checkout.js';
    script.onload=()=>resolve();script.onerror=()=>{loader=undefined;script.remove();reject(Error('Razorpay could not load. Retry from your booking.'));};
    document.head.append(script);
  });
  if(loader)await loader;
  if(!win.Razorpay)throw Error('Razorpay could not load.');
  return win.Razorpay;
}
export function SpaceCheckout({hold,place,ready,preview,documents,name,email,layout,occupancy}:{hold:HoldView;place:Place;ready:boolean;preview:boolean;documents:boolean;name:string;email:string;layout?:Layout;occupancy?:Record<string,PositionInventory>}) {
  const [review,setReview]=useState<Review>({addons:[],deposit:false}),[coupon,setCoupon]=useState(''),[quote,setQuote]=useState<SpaceQuoteResult>();
  const [slots,setSlots]=useState<Slot[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[expired,setExpired]=useState(hold.state==='expired');
  const [booking,setBooking]=useState(hold.bookingKey??''),[processing,setProcessing]=useState(false),[status,setStatus]=useState(''),[orderId,setOrderId]=useState('');
  const [terminal,setTerminal]=useState(false);
  const bookingPoll=useRef(0);
  const form=useRef<HTMLFormElement>(null);
  const selection=hold.selection;
  const map='/warehouse-booking/'+place.key+'/map?'+new URLSearchParams({start:hold.start,end:hold.end});
  const inputBase='warehouses/holds/'+hold.id;
  useEffect(()=>{
    if(expired||booking)return;
    let ignore=false;
    setLoading(true);setError('');
    const timer=setTimeout(()=>{
      post(inputBase+'/price',review).then(result=>{
        if(ignore)return;setQuote(result.quote);setSlots(result.slots);
      }).catch(error=>{if(!ignore){setError(error.message);setQuote(undefined);}})
        .finally(()=>{if(!ignore)setLoading(false);});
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
        if(['confirmed','active','rescheduled'].includes(record.status)){location.assign('/warehouse-booking/confirmation/'+booking);return;}
        if(['expired','payment_failed','cancelled','resolution','refunded'].includes(record.status)){
          setStatus(record.note||({expired:'This hold expired before payment was confirmed.',payment_failed:'Payment failed and your positions were released.',cancelled:'This booking was cancelled.',resolution:'Payment needs a staff review.',refunded:'Payment has been refunded.'}[record.status]??'Booking updated.'));
          setTerminal(true);return;
        }
        if(++bookingPoll.current<100)clock=setTimeout(poll,1800);
        else setStatus('You can check for a confirmed payment in Your bookings.');
      }catch{if(active&&++bookingPoll.current<10)clock=setTimeout(poll,2000);}
    }
    void poll();
    return()=>{active=false;clearTimeout(clock);};
  },[booking,terminal,place.key]);
  async function begin(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!form.current||(!quote&&!booking)||expired||!ready||preview)return;
    const entered=new FormData(form.current);
    const customer={...Object.fromEntries(entered),name:String(entered.get('name')??name),email:String(entered.get('email')??email),phone:String(entered.get('phone')??''),
      category:String(entered.get('category')??selection.category??''),documentKey:entered.get('document')||undefined,whatsappConsent:entered.has('whatsappConsent')};
    setProcessing(true);setError('');setStatus('');
    try{
      const data=booking?await post(inputBase+'/resume',{}):await post(inputBase+'/payment',{customer,review,token:quote?.token??''});
      setBooking(data.reference);setOrderId(data.order);
      const Razorpay=await razorpay();
      const widget=new Razorpay({key:data.key,order_id:data.order,amount:data.amount,currency:'INR',name:'ZYNTEK',
        description:'Warehouse booking '+data.reference,prefill:{name:customer.name,email:customer.email,contact:customer.phone},modal:{
          ondismiss:()=>setStatus('Payment window closed. Before the hold ends, you can reopen checkout or view your booking.'),
        },handler:async(result:Record<string,string>)=>{
          setStatus('Payment received by Razorpay. Waiting for the verified webhook…');
          try{await post('checkout/verify',{order:result.razorpay_order_id,payment:result.razorpay_payment_id,signature:result.razorpay_signature});}
          catch(error){setStatus((error as Error).message+' Check your booking for updates.');}
        }});
      widget.on('payment.failed',()=>setStatus('Razorpay reported a failed payment. Waiting for the verified failure event.'));
      widget.open();
    }catch(error){setError((error as Error).message);}
    finally{setProcessing(false);}
  }
  const storageTypesList=quote?.storageTypes?.map(t=>typeLabel[t]).join(', ')||(selection.requirement?typeLabel[selection.requirement]:'Mixed storage');
  return <div className="space-checkout">
    <BookingJourneyStepper currentStep={booking?9:7}/>
    <div className="checkout-status-line"><span className="kicker"><LockKeyhole size={14}/> Checkout</span><span>Positions held for <HoldCountdown expiresAt={hold.expiresAt} onExpire={()=>setExpired(true)}/></span></div>
    <div className="space-checkout-grid">
      <form className="panel form space-checkout-form" ref={form} onSubmit={begin}>
        <div className="checkout-step-heading"><span className="service-icon"><Warehouse size={21}/></span><div><h2>Customer and receiving details</h2><p>Provide company, billing, product category, and inbound receiving appointment details.</p></div></div>
        <fieldset disabled={!!booking||expired}><legend className="sr-only">Warehouse receiving and customer details</legend>
          <div className="split"><label>Full name<input name="name" defaultValue={name} maxLength={150} required/></label><label>Company name<input name="company" maxLength={150} required/></label></div>
          <div className="split"><label>Email<input name="email" type="email" defaultValue={email} required/></label><label>Phone number<input name="phone" type="tel" minLength={7} maxLength={150} required/></label></div>
          <div className="split"><label>GST number (optional)<input name="gst" maxLength={20}/></label><label>Product category<input name="category" defaultValue={selection.category} maxLength={150} placeholder="e.g. Apparel, Electronics"/></label></div>
          <div className="split"><label>Emergency contact (optional)<input name="emergency" maxLength={150}/></label><label>Receiving appointment (IST)<select value={review.slot??''} onChange={e=>setReview(current=>({...current,slot:e.target.value||undefined}))} required>
            <option value="">Choose an appointment</option>{slots.map(slot=><option value={slot.key} key={slot.key}>{slot.date} · {slot.time}</option>)}</select></label></div>
          <label>Billing address<textarea name="billingAddress" rows={2} minLength={5} maxLength={500} required/></label>
          {!loading&&!slots.length&&<p className="notice">There are no receiving appointments in this date range. Change the dates or ask the warehouse team.</p>}
          <label>Special instructions<textarea name="instructions" rows={2} maxLength={1000}/></label>
          {documents&&<Upload privateFile name="document" label="Required / supporting documents (optional PDF or image)"/>}
          <label className="inline-label"><input name="whatsappConsent" type="checkbox"/>Send booking updates on WhatsApp when available</label>
        </fieldset>
        <fieldset disabled={!!booking||expired}><legend>Optional add-ons, coupons &amp; payment options</legend>
          {place.addons.length>0?<div className="booking-addons">{place.addons.map(addon=><label className="inline-label" key={addon.key}>
            <input type="checkbox" checked={review.addons.includes(addon.key)} onChange={e=>setReview(current=>({...current,addons:e.target.checked?[...current.addons,addon.key]:current.addons.filter(value=>value!==addon.key)}))}/>
            {addon.title}<strong>{inr(Math.round(addon.price*100))}</strong></label>)}</div>:<p className="muted">No optional add-on services are configured for this warehouse.</p>}
          {!!place.depositPercent&&place.depositPercent<100&&<label className="inline-label"><input type="checkbox" checked={review.deposit} onChange={e=>setReview(current=>({...current,deposit:e.target.checked}))}/> Pay a {place.depositPercent}% booking deposit now (balance on arrival)</label>}
          <div className="split" style={{alignItems:'end'}}><label>Coupon code<input value={coupon} onChange={e=>setCoupon(e.target.value)} maxLength={150} placeholder="Enter coupon code"/></label>
          <button className="button secondary small" type="button" onClick={()=>setReview(current=>({...current,coupon:coupon.trim()||undefined}))}>Apply coupon</button></div>
        </fieldset>
        {error&&<p className="form-error" role="alert">{error}</p>}{status&&<p className="notice" role="status">{status}</p>}
        {expired&&<p className="notice">The hold has expired. Choose positions again to continue.</p>}
        {!ready&&<p className="notice">Online payments are awaiting Razorpay configuration.</p>}
        {preview&&<p className="notice">This is an illustrative floor plan. Payments are disabled for the preview warehouse.</p>}
        <div className="actions">
          <a href={map} className="button secondary"><ArrowLeft size={16}/> Return to map</a>
          {!terminal&&<button className="button" disabled={expired||!ready||preview||processing||!booking&&(loading||!quote?.size.sufficient||!review.slot)}>
            {processing?'Opening Razorpay…':booking?'Reopen payment':quote?'Pay '+inr(quote.amount):'Check price'}<ArrowRight size={16}/></button>}
          {!!booking&&<a className="text-link" href="/account/bookings">Your bookings</a>}
        </div>
      </form>
      <aside className="panel space-checkout-summary layer-stack">
        <span className="kicker">Booking summary</span><h2>{place.title}</h2>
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
            <div><dt>Taxes (GST)</dt><dd>{inr(quote.tax)}</dd></div>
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
        {orderId&&<p className="muted">Razorpay order created. The booking remains pending until a signed capture is received.</p>}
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
    catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }}>Cancel unused booking</button>{error&&<p className="form-error" role="alert">{error}</p>}</div>;
}
