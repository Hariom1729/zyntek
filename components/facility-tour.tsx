'use client';

import {useEffect,useId,useMemo,useState,type FormEvent} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {
  Boxes,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  PackageCheck,
  RotateCcw,
  Send,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import {AnimatedCard} from './animated-card';
import {RollingNumber,useSafeReducedMotion} from './motion-primitives';
import {SpaceUnitSwitcher,useSpaceUnit} from './unit-context';
import {convertBetweenSpaceUnits,indiaDate} from '@/lib/space-shared';
import {pushToast} from './toast-provider';

type StationId='gate'|'dock'|'racks'|'pickpack'|'returns';

type TourStation={
  id:StationId;
  label:string;
  title:string;
  summary:string;
  highlights:readonly {label:string;value:string}[];
};

const TOUR_STATIONS:readonly TourStation[]=[
  {
    id:'gate',
    label:'Gate Security',
    title:'24×7 Access Gate, CCTV & QR Vehicle Pass Verification',
    summary:'Every inbound truck and courier van clears HMAC-signed digital gate pass verification, weighbridge tally, and perimeter camera logging before entering loading aprons.',
    highlights:[
      {label:'Perimeter Monitoring',value:'24×7 HD CCTV'},
      {label:'Gate Intake Auth',value:'Signed QR Pass'},
      {label:'Guard Desk Coverage',value:'3 Shifts / 365d'},
    ],
  },
  {
    id:'dock',
    label:'Loading Dock',
    title:'Slotted Loading Bays & Damage-Checked ASN Receiving',
    summary:'Scheduled 60-minute dock windows eliminate vehicle wait queues. Receiving staff scan every carton against seller ASN manifests and flag transit damage at the bay door.',
    highlights:[
      {label:'Dock Scheduling',value:'Conflict-Free Slots'},
      {label:'Inbound Verification',value:'Split-Delivery Safe'},
      {label:'Receiving Output',value:'Instant Digital GRN'},
    ],
  },
  {
    id:'racks',
    label:'High-Bay Racks',
    title:'Zone-Separated Pallet Racking, Bins & Tiered Shelves',
    summary:'Inventory sits cleanly in 3D-mapped coordinates (Zone A Heavy Pallets, Zone B Small-Item Bins, Zone C Tiered Shelves) with live stock occupancy and expiry alerts.',
    highlights:[
      {label:'Zoning Structure',value:'Zone A · B · C'},
      {label:'Batch Tracking',value:'FEFO Expiry Ready'},
      {label:'Hold Protection',value:'10-Min Bay Lock'},
    ],
  },
  {
    id:'pickpack',
    label:'Pick & Pack Floor',
    title:'Barcode-Verified Multi-Channel Pick Waves & Pack Desks',
    summary:'Dedicated packing stations prepare Amazon FBA, Flipkart FBF, Meesho, and D2C parcels under standardized thermal barcoding and double-wall carton SOPs.',
    highlights:[
      {label:'Print Fidelity',value:'300 DPI Thermal'},
      {label:'Dispatch Target',value:'Same-Day Cutoff'},
      {label:'Pack Verification',value:'Scan + Weight QC'},
    ],
  },
  {
    id:'returns',
    label:'Returns QC',
    title:'Structured Return-to-Origin Grading & Inventory Restock',
    summary:'Courier returns undergo seal inspection and photo grading within 24 hours so clean sellable stock returns to active bays immediately while damaged claims are isolated.',
    highlights:[
      {label:'QC Turnaround',value:'< 24 Hours'},
      {label:'Evidence Audit',value:'Timestamped Photos'},
      {label:'Leakage Prevention',value:'Tamper Void Check'},
    ],
  },
];

const VISIT_WINDOWS=[
  '10:00–11:00 IST',
  '11:30–12:30 IST',
  '14:00–15:00 IST',
  '15:30–16:30 IST',
] as const;

function StationBlueprintSvg({station}:{station:StationId}) {
  return <svg viewBox="0 0 420 210" className="sf-tour-blueprint" role="img" aria-label={`${station} facility diagram`}>
    <rect x="8" y="8" width="404" height="194" rx="14" className="sf-bp-bg"/>
    <g className="sf-bp-grid" strokeWidth="1">
      <line x1="8" y1="68" x2="412" y2="68"/>
      <line x1="8" y1="138" x2="412" y2="138"/>
      <line x1="140" y1="8" x2="140" y2="202"/>
      <line x1="280" y1="8" x2="280" y2="202"/>
    </g>
    {station==='gate'&&(
      <g>
        <rect x="38" y="54" width="120" height="96" rx="10" className="sf-bp-block"/>
        <rect x="195" y="86" width="170" height="14" rx="5" className="sf-bp-accent"/>
        <circle cx="182" cy="93" r="18" className="sf-bp-node"/>
        <rect x="230" y="122" width="120" height="46" rx="8" className="sf-bp-block"/>
        <text x="52" y="106" className="sf-bp-text">SECURITY GATE</text>
        <text x="242" y="150" className="sf-bp-text">QR VEHICLE LOG</text>
      </g>
    )}
    {station==='dock'&&(
      <g>
        {[0,1,2].map(i=>(
          <g key={i} transform={`translate(${40+i*118},40)`}>
            <rect x="0" y="0" width="96" height="58" rx="8" className={i===1?'sf-bp-accent-box':'sf-bp-block'}/>
            <rect x="16" y="74" width="64" height="58" rx="8" className="sf-bp-block"/>
            <text x="16" y="34" className="sf-bp-text">DOCK 0{i+1}</text>
            <text x="20" y="108" className="sf-bp-text">ASN BAY</text>
          </g>
        ))}
      </g>
    )}
    {station==='racks'&&(
      <g>
        {[0,1,2,3].map(col=>(
          [0,1].map(row=>(
            <rect
              key={`${col}-${row}`}
              x={38+col*92}
              y={36+row*76}
              width="74"
              height="52"
              rx="7"
              className={(col+row)%3===0?'sf-bp-accent-box':'sf-bp-block'}
            />
          ))
        ))}
        <text x="46" y="106" className="sf-bp-text">HIGH-BAY AISLE CLEARANCE · ZONE A / B / C</text>
      </g>
    )}
    {station==='pickpack'&&(
      <g>
        <rect x="34" y="42" width="94" height="120" rx="10" className="sf-bp-block"/>
        <rect x="160" y="72" width="104" height="60" rx="10" className="sf-bp-accent-box"/>
        <rect x="296" y="42" width="92" height="120" rx="10" className="sf-bp-block"/>
        <line x1="128" y1="102" x2="160" y2="102" className="sf-bp-arrow"/>
        <line x1="264" y1="102" x2="296" y2="102" className="sf-bp-arrow"/>
        <text x="48" y="106" className="sf-bp-text">PICK WAVE</text>
        <text x="176" y="106" className="sf-bp-text">SCAN &amp; SEAL</text>
        <text x="312" y="106" className="sf-bp-text">MANIFEST</text>
      </g>
    )}
    {station==='returns'&&(
      <g>
        <rect x="42" y="54" width="100" height="92" rx="10" className="sf-bp-block"/>
        <rect x="168" y="42" width="100" height="52" rx="8" className="sf-bp-accent-box"/>
        <rect x="168" y="112" width="100" height="52" rx="8" className="sf-bp-block"/>
        <rect x="294" y="54" width="90" height="92" rx="10" className="sf-bp-block"/>
        <text x="56" y="104" className="sf-bp-text">RTO INTAKE</text>
        <text x="184" y="72" className="sf-bp-text">GRADE A → STOCK</text>
        <text x="180" y="142" className="sf-bp-text">HOLD DISPUTE</text>
        <text x="310" y="104" className="sf-bp-text">PHOTO LOG</text>
      </g>
    )}
  </svg>;
}

function stationIcon(id:StationId) {
  if(id==='gate')return <ShieldCheck size={15} aria-hidden="true"/>;
  if(id==='dock')return <Truck size={15} aria-hidden="true"/>;
  if(id==='racks')return <Boxes size={15} aria-hidden="true"/>;
  if(id==='pickpack')return <PackageCheck size={15} aria-hidden="true"/>;
  return <RotateCcw size={15} aria-hidden="true"/>;
}

export function FacilityTour({
  facilities,
}: {
  facilities:readonly {key:string;title:string}[];
}) {
  const [activeStation,setActiveStation]=useState<StationId>('gate');
  const [selectedFacility,setSelectedFacility]=useState(facilities[0]?.key??'ranchi-layout-preview');
  const [liveFreeBays,setLiveFreeBays]=useState<number|null>(null);
  const [liveTotalBays,setLiveTotalBays]=useState<number|null>(null);
  const [visitDate,setVisitDate]=useState(()=>indiaDate());
  const [timeWindow,setTimeWindow]=useState<string>(VISIT_WINDOWS[0]);
  const [name,setName]=useState('');
  const [email,setEmail]=useState('');
  const [phone,setPhone]=useState('');
  const [company,setCompany]=useState('');
  const [notes,setNotes]=useState('');
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [bookedRef,setBookedRef]=useState('');

  const {unit}=useSpaceUnit();
  const reduce=useSafeReducedMotion();
  const headingId=useId();

  useEffect(()=>{
    let active=true;
    const today=indiaDate();
    const nextWeekDate=new Date(Date.now()+7*86400_000).toISOString().slice(0,10);
    fetch(`/api/warehouses/${encodeURIComponent(selectedFacility)}/availability?start=${today}&end=${nextWeekDate}`)
      .then(r=>r.ok?r.json():null)
      .then(data=>{
        if(!active||!data?.states)return;
        const vals=Object.values(data.states as Record<string,string>);
        setLiveTotalBays(vals.length);
        setLiveFreeBays(vals.filter(s=>s==='available').length);
      })
      .catch(()=>{});
    return ()=>{active=false;};
  },[selectedFacility]);

  const station=useMemo(
    ()=>TOUR_STATIONS.find(s=>s.id===activeStation)??TOUR_STATIONS[0],
    [activeStation],
  );

  const facilityTitle=facilities.find(f=>f.key===selectedFacility)?.title??selectedFacility;
  const convertedFreeReadout=liveFreeBays!=null
    ?(unit==='pallets'
      ?`${liveFreeBays} bays / pallets free`
      :`~${Math.round(convertBetweenSpaceUnits(liveFreeBays,'pallets',unit)).toLocaleString('en-IN')} ${unit==='sqm'?'sq m':'sq ft'} free`)
    :null;

  async function submitVisit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const response=await fetch('/api/public/site-visit',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          facility:selectedFacility,
          facilityTitle,
          visitDate,
          timeWindow,
          name,
          email,
          phone,
          company,
          notes,
          consent,
          pageUrl:typeof window!=='undefined'?window.location.pathname:'/warehouses',
        }),
      });
      const payload=await response.json().catch(()=>null);
      if(!response.ok||!payload)throw new Error(payload?.error??'Could not schedule walk-through.');
      setBookedRef(payload.reference);
      pushToast({
        title:'Site walk-through scheduled',
        description:`Reference ${payload.reference} for ${facilityTitle} on ${visitDate} (${timeWindow}).`,
      });
    } catch(err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="sf-tour-section" aria-labelledby={headingId}>
    <div className="sf-tour-header">
      <div>
        <span className="kicker"><ClipboardCheck size={13} aria-hidden="true"/> Guided Facility Tour</span>
        <h2 id={headingId}>Inspect every fulfillment station &amp; schedule an on-site visit</h2>
        <p className="sf-lead">Step through how goods clear security, dock intake, high-bay slotting, pick-and-pack, and returns QC—or book an inline facility walk-through.</p>
      </div>
      <SpaceUnitSwitcher compact layoutId="tour-unit-pill"/>
    </div>

    <div className="sf-tour-grid">
      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-tour-stage-card">
        <div className="sf-tour-tabs" role="tablist" aria-label="Facility tour stations">
          {TOUR_STATIONS.map(item=>{
            const active=item.id===activeStation;
            return <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={'sf-tour-tab'+(active?' is-active':'')}
              onClick={()=>setActiveStation(item.id)}
            >
              {active&&!reduce&&(
                <motion.span
                  layoutId="facility-tour-pill"
                  className="sf-tour-tab-pill"
                  transition={{type:'spring',stiffness:400,damping:32}}
                />
              )}
              <span className="sf-tour-tab-label">
                {stationIcon(item.id)}
                <span>{item.label}</span>
              </span>
            </button>;
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={station.id}
            className="sf-tour-station-body"
            initial={reduce?false:{opacity:0,y:8}}
            animate={{opacity:1,y:0}}
            exit={reduce?undefined:{opacity:0,y:-6}}
            transition={{duration:0.22}}
          >
            <StationBlueprintSvg station={station.id}/>
            <div className="sf-tour-copy">
              <h3>{station.title}</h3>
              <p>{station.summary}</p>
            </div>
            <dl className="sf-tour-highlights tabular-nums">
              {station.highlights.map(item=>(
                <div key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          </motion.div>
        </AnimatePresence>

        {liveFreeBays!=null&&liveTotalBays!=null&&(
          <div className="sf-tour-live-strip tabular-nums">
            <span>Live status · <strong>{facilityTitle}</strong></span>
            <span><RollingNumber value={liveFreeBays}/> of <RollingNumber value={liveTotalBays}/> bays open ({convertedFreeReadout})</span>
          </div>
        )}
      </AnimatedCard>

      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-tour-scheduler-card">
        <span className="kicker"><CalendarDays size={13} aria-hidden="true"/> Inline Walk-Through Scheduler</span>
        <h3>Book an on-site inspection</h3>
        <p className="muted">Pick your hub and a 1-hour slot. No popup—confirmed directly with our facility operations desk.</p>

        {bookedRef?(
          <div className="sf-visit-success" role="status">
            <CheckCircle2 size={24} aria-hidden="true"/>
            <strong>Walk-through request confirmed ({bookedRef})</strong>
            <p>{facilityTitle} on <span className="tabular-nums">{visitDate}</span> ({timeWindow}). Our warehouse coordinator will send gate entry instructions.</p>
            <button type="button" className="button secondary small" onClick={()=>{setBookedRef('');setNotes('');}}>
              Schedule another visit
            </button>
          </div>
        ):(
          <form className="sf-visit-form" onSubmit={submitVisit}>
            <label>
              Facility Hub
              <select value={selectedFacility} onChange={e=>setSelectedFacility(e.target.value)}>
                {(facilities.length?facilities:[{key:'ranchi-layout-preview',title:'Ranchi layout preview'}]).map(fac=>(
                  <option key={fac.key} value={fac.key}>{fac.title}</option>
                ))}
              </select>
            </label>
            <div className="sf-visit-two-col">
              <label>
                Preferred Date
                <input type="date" min={indiaDate()} required value={visitDate} onChange={e=>setVisitDate(e.target.value)}/>
              </label>
              <label>
                1-Hour Window
                <select value={timeWindow} onChange={e=>setTimeWindow(e.target.value)}>
                  {VISIT_WINDOWS.map(w=><option key={w} value={w}>{w}</option>)}
                </select>
              </label>
            </div>
            <div className="sf-visit-two-col">
              <label>
                Full Name
                <input required minLength={2} value={name} onChange={e=>setName(e.target.value)} placeholder="Contact name"/>
              </label>
              <label>
                Company / Brand
                <input value={company} onChange={e=>setCompany(e.target.value)} placeholder="Optional"/>
              </label>
            </div>
            <div className="sf-visit-two-col">
              <label>
                Email
                <input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@brand.in"/>
              </label>
              <label>
                Phone / WhatsApp
                <input required minLength={7} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="10-digit number"/>
              </label>
            </div>
            <label>
              Storage scope (optional)
              <input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="e.g. 12 pallets apparel, FBA prep check"/>
            </label>
            <label className="sf-inline-consent">
              <input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/>
              <span>Confirm permission for ZYNTEK hub team to confirm gate entry details.</span>
            </label>
            {error&&<p className="form-error" role="alert">{error}</p>}
            <button type="submit" className="button" disabled={busy}>
              {busy?<><Loader2 size={16} className="spin"/> Scheduling…</>:<><Send size={16}/> Request Walk-Through</>}
            </button>
          </form>
        )}
      </AnimatedCard>
    </div>
  </section>;
}
