'use client';

import {useEffect,useId,useState,type FormEvent} from 'react';
import {motion} from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Download,
  Loader2,
  MapPin,
  Package,
  Search,
  ShieldCheck,
  Warehouse,
} from 'lucide-react';
import {AnimatedCard} from './animated-card';
import {useSafeReducedMotion} from './motion-primitives';
import {T,useStorefrontLocale} from './locale-context';
import {WhatsAppButton} from './whatsapp-button';
import {buildOrderOrBookingWhatsAppMessage} from '@/lib/whatsapp-shared';
import type {PublicTrackResult} from '@/lib/public-track';

const formatInr=(amount:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(amount);

export function TrackLookup({
  initialRef='',
  whatsappPhone,
  whatsappEnabled=true,
}:{
  initialRef?:string;
  whatsappPhone?:string;
  whatsappEnabled?:boolean;
}) {
  const [referenceId,setReferenceId]=useState(initialRef);
  const [verificationHint,setVerificationHint]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState<PublicTrackResult|null>(null);
  const reduce=useSafeReducedMotion();
  const {locale}=useStorefrontLocale();
  const headingId=useId();

  useEffect(()=>{
    if(initialRef&&!referenceId)setReferenceId(initialRef);
  },[initialRef,referenceId]);

  async function handleSubmit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const response=await fetch('/api/public/track',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({referenceId,verificationHint}),
      });
      const payload=await response.json().catch(()=>null);
      if(!response.ok||!payload) {
        throw new Error(payload?.error??'Unable to verify this tracking reference.');
      }
      setResult(payload as PublicTrackResult);
    } catch(err) {
      setResult(null);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="sf-track-section" aria-labelledby={headingId}>
    <div className="sf-track-grid">
      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-track-form-card">
        <h2 id={headingId}><T k="track.title"/></h2>
        <p className="sf-lead"><T k="track.subtitle"/></p>

        <form className="sf-track-form" onSubmit={handleSubmit}>
          <label>
            Booking or Order Reference
            <input
              name="referenceId"
              required
              minLength={3}
              maxLength={80}
              value={referenceId}
              onChange={e=>setReferenceId(e.target.value)}
              placeholder="e.g. ZB-XXXXXXXX or ZO-XXXXXXXX"
            />
          </label>
          <label>
            Registered Email OR Last 4 Digits of Phone
            <input
              name="verificationHint"
              required
              minLength={3}
              maxLength={180}
              value={verificationHint}
              onChange={e=>setVerificationHint(e.target.value)}
              placeholder="e.g. seller@brand.in or 4821"
            />
          </label>
          <button type="submit" className="button" disabled={busy}>
            {busy?<><Loader2 size={16} className="spin" aria-hidden="true"/> Checking…</>:<><Search size={16} aria-hidden="true"/> {locale==='hi'?'लाइव स्थिति देखें':'Verify & Track'}</>}
          </button>
        </form>

        {error&&(
          <p className="form-error" role="alert" style={{marginTop:14}}>
            <AlertCircle size={16} aria-hidden="true"/>
            <span>{error}</span>
          </p>
        )}

        <p className="sf-track-privacy-note">
          <ShieldCheck size={14} aria-hidden="true"/>
          <span>Protected lookup: contact numbers and addresses are automatically masked until signed in.</span>
        </p>
      </AnimatedCard>

      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-track-result-card">
        {!result?(
          <div className="sf-track-empty">
            <span className="sf-track-empty-badge"><Package size={24} aria-hidden="true"/></span>
            <h3>Live status milestones &amp; confirmation</h3>
            <p className="muted">Enter your reference ID (`ZB-...` for warehouse reservations or `ZO-...` for packaging/hardware orders) together with your email or phone last 4 digits.</p>
            <ul className="sf-track-preview-hints">
              <li><CheckCircle2 size={15}/> Real-time bay &amp; receiving slot confirmation</li>
              <li><CheckCircle2 size={15}/> Verified Razorpay payment badge</li>
              <li><CheckCircle2 size={15}/> 1-click PDF booking / payment receipt</li>
            </ul>
          </div>
        ):(
          <motion.div
            className="sf-track-result-inner"
            initial={reduce?false:{opacity:0,y:10}}
            animate={{opacity:1,y:0}}
            transition={{duration:0.28}}
          >
            <div className="sf-track-result-head">
              <div>
                <small className="card-meta-inline">{result.type==='booking'?'Warehouse Booking':'Order Dispatch'}</small>
                <h3 className="tabular-nums">{result.reference}</h3>
              </div>
              <div className="sf-track-badges">
                <span className="status positive">{result.status.replaceAll('_',' ')}</span>
                {result.verifiedPayment&&(
                  <span className="sf-verified-pill">
                    <ShieldCheck size={13} aria-hidden="true"/> Verified Paid
                  </span>
                )}
              </div>
            </div>

            <div className="sf-track-meta-grid tabular-nums">
              <div>
                <span>Client</span>
                <strong>{result.maskedCustomer.name}</strong>
                <small>{result.maskedCustomer.contact}</small>
              </div>
              <div>
                <span>Facility / Center</span>
                <strong>{result.facilityName||'ZYNTEK Network'}</strong>
                {result.facilityCity&&<small><MapPin size={12}/> {result.facilityCity}</small>}
              </div>
              {result.summaryAmountInr!=null&&(
                <div>
                  <span>Total Amount</span>
                  <strong>{formatInr(result.summaryAmountInr)}</strong>
                  <small>GST inclusive</small>
                </div>
              )}
              {result.dates?.start&&(
                <div>
                  <span>Storage Dates</span>
                  <strong>{result.dates.start} → {result.dates.end}</strong>
                  {result.dates.appointmentDate&&<small><Clock3 size={12}/> Intake: {result.dates.appointmentDate} {result.dates.time}</small>}
                </div>
              )}
              {result.carrier&&(
                <div>
                  <span>Shipping Carrier</span>
                  <strong>{result.carrier}</strong>
                  {result.trackingCode&&<small>AWB {result.trackingCode}</small>}
                </div>
              )}
            </div>

            {result.positionCodes.length>0&&(
              <div className="sf-track-bays">
                <strong className="card-meta-inline"><Warehouse size={13}/> Allocated Bays</strong>
                <div className="sf-track-bay-chips tabular-nums">
                  {result.positionCodes.map(code=><span key={code}>{code}</span>)}
                </div>
              </div>
            )}

            <ol className="sf-track-stepper" aria-label="Tracking milestones">
              {result.milestones.map((step,idx)=>(
                <li key={step.id} className={'sf-track-step'+(step.done?' is-done':'')+(step.active?' is-active':'')}>
                  <span className="sf-track-step-dot tabular-nums">{step.done?<CheckCircle2 size={16}/>:(idx+1)}</span>
                  <div className="sf-track-step-copy">
                    <strong>{step.label}</strong>
                    <small>{step.detail}</small>
                  </div>
                </li>
              ))}
            </ol>

            <div className="actions">
              {result.receiptDownloadUrl&&(
                <a className="button" href={result.receiptDownloadUrl}>
                  <Download size={16} aria-hidden="true"/> Download Confirmation PDF
                </a>
              )}
              <WhatsAppButton
                phone={whatsappPhone}
                enabled={whatsappEnabled}
                message={buildOrderOrBookingWhatsAppMessage({
                  reference:result.reference,
                  kind:result.type==='booking'?'booking':'order',
                  facilityOrSummary:result.facilityName||undefined,
                })}
                label="WhatsApp Support"
                variant="secondary"
              />
            </div>
          </motion.div>
        )}
      </AnimatedCard>
    </div>
  </section>;
}
