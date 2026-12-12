'use client';

import {useEffect,useId,useMemo,useState,type FormEvent} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {ArrowUpRight,CheckCircle2,Clock3,MapPin,Navigation,PackageCheck,ShieldCheck,Warehouse} from 'lucide-react';
import Link from 'next/link';
import {mergeNetworkHubs,resolvePinCodeReach,type FacilitySummary,type StorefrontHub} from '@/lib/storefront-tools';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {MaskedHeadline,RollingNumber,ScrollScaleFrame,useSafeReducedMotion} from './motion-primitives';

function addDaysUtc(days:number) {
  const dt=new Date(Date.now()+days*86400_000);
  return dt.toISOString().slice(0,10);
}

type LiveAvailabilityState={
  loading:boolean;
  available:number|null;
  totalOpen:number|null;
};

export function HubNetworkMap({
  facilities=[],
  compact=false,
  customHubs,
}: {
  facilities?:FacilitySummary[];
  compact?:boolean;
  customHubs?:readonly StorefrontHub[];
}) {
  const hubs=useMemo(()=>mergeNetworkHubs(facilities,customHubs),[facilities,customHubs]);
  const [selectedId,setSelectedId]=useState(()=>hubs[0]?.id??'ranchi');
  const [availabilityMap,setAvailabilityMap]=useState<Record<string,LiveAvailabilityState>>({});
  const [pinInput,setPinInput]=useState('834001');
  const [checkedPin,setCheckedPin]=useState('834001');
  const reduce=useSafeReducedMotion();
  const headingId=useId();
  const pinInputId=useId();

  const activeHub=useMemo(()=>hubs.find(h=>h.id===selectedId)??hubs[0],[hubs,selectedId]);

  useEffect(()=>{
    if(!activeHub?.key||!activeHub.mapped)return;
    const cacheKey=activeHub.key;
    if(availabilityMap[cacheKey])return;
    let cancelled=false;
    setAvailabilityMap(cur=>({...cur,[cacheKey]:{loading:true,available:null,totalOpen:null}}));
    const start=addDaysUtc(1),end=addDaysUtc(31);
    fetch(`/api/warehouses/${encodeURIComponent(cacheKey)}/availability?start=${start}&end=${end}`)
      .then(res=>res.ok?res.json():null)
      .then(json=>{
        if(cancelled)return;
        const entries=Object.values((json?.states??{}) as Record<string,string>);
        const available=entries.filter(s=>s==='available').length;
        setAvailabilityMap(cur=>({...cur,[cacheKey]:{loading:false,available:entries.length?available:null,totalOpen:entries.length||null}}));
      })
      .catch(()=>{
        if(!cancelled)setAvailabilityMap(cur=>({...cur,[cacheKey]:{loading:false,available:null,totalOpen:null}}));
      });
    return()=>{cancelled=true;};
  },[activeHub?.key,activeHub?.mapped,availabilityMap]);

  const pinReach=useMemo(()=>resolvePinCodeReach(checkedPin,facilities,customHubs),[checkedPin,facilities,customHubs]);
  const live=activeHub.key?availabilityMap[activeHub.key]:undefined;
  const openBayCount=live?.available??activeHub.defaultOpenBays;

  function onCheckPin(e:FormEvent) {
    e.preventDefault();
    const cleaned=pinInput.replace(/\D/g,'').slice(0,6);
    setPinInput(cleaned);
    setCheckedPin(cleaned);
    const resolved=resolvePinCodeReach(cleaned,facilities,customHubs);
    if(resolved.valid)setSelectedId(resolved.nearestHub.id);
  }

  return <ScrollScaleFrame><section className={'sf-hub-section'+(compact?' is-compact':'')} aria-labelledby={headingId}>
    <div className="sf-section-head">
      <div>
        <span className="kicker">Pan-India Fulfillment Network</span>
        <MaskedHeadline as="h2" id={headingId}>Check hub reach &amp; live warehouse capacity</MaskedHeadline>
        <p className="sf-lead">Select any logistics node or enter a 6-digit destination PIN code to preview cutoff times, transit speed, and open storage bays.</p>
      </div>
    </div>

    <AnimatedCardGrid className="sf-hub-grid" disableParallax>
      <AnimatedCard as="div" disableParallax className="sf-map-card">
        <div className="sf-map-topbar">
          <span className="sf-map-chip"><Navigation size={13} aria-hidden="true"/> 6 Strategic Nodes · Pan-India Line-Haul</span>
          <span className="sf-map-caption">Click any hub pin</span>
        </div>

        <div className="sf-india-map-wrap">
          <svg
            viewBox="0 0 380 420"
            role="img"
            aria-label="Interactive India warehouse hub network map"
            className="sf-india-svg"
          >
            {/* Stylized minimalist outline of India logistics corridor */}
            <path
              d="M148 28 L174 36 L190 54 L182 82 L212 96 L246 118 L294 128 L334 114 L350 132 L322 162 L308 188 L294 218 L266 236 L240 256 L218 292 L198 338 L176 378 L156 394 L142 366 L124 328 L104 282 L88 242 L58 216 L54 186 L86 168 L74 142 L106 112 L116 74 L134 48 Z"
              className="sf-india-silhouette"
            />
            {/* Trunk corridor arcs connecting hubs */}
            {hubs.map(hub=>hub.id!==activeHub.id&&(
              <line
                key={'link-'+hub.id}
                x1={activeHub.x}
                y1={activeHub.y}
                x2={hub.x}
                y2={hub.y}
                className="sf-corridor-line"
              />
            ))}
            {hubs.map(hub=>{
              const active=hub.id===activeHub.id;
              return <g
                key={hub.id}
                className={'sf-hub-node'+(active?' is-active':'')}
                tabIndex={0}
                role="button"
                aria-label={`${hub.name}, ${hub.city}`}
                aria-pressed={active}
                onClick={()=>setSelectedId(hub.id)}
                onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelectedId(hub.id);}}}
              >
                {active&&!reduce&&(
                  <circle cx={hub.x} cy={hub.y} r="18" className="sf-hub-pulse"/>
                )}
                <circle cx={hub.x} cy={hub.y} r={active?9:6.5} className="sf-hub-ring"/>
                <circle cx={hub.x} cy={hub.y} r={active?4.5:3.2} className="sf-hub-core"/>
                <g transform={`translate(${hub.id==='ranchi'?hub.x-11:hub.id==='kolkata'?hub.x+11:hub.x+(hub.x>265?-10:12)}, ${hub.id==='kolkata'?hub.y+4:hub.y-6})`}>
                  <text
                    textAnchor={hub.id==='ranchi'?'end':hub.id==='kolkata'?'start':hub.x>265?'end':'start'}
                    className={'sf-hub-label'+(active?' is-active':'')}
                  >
                    {hub.city.split('/')[0].trim()}
                  </text>
                </g>
              </g>;
            })}
          </svg>
        </div>

        <div className="sf-hub-pills" role="tablist" aria-label="Quick hub selector">
          {hubs.map(hub=>(
            <button
              key={hub.id}
              type="button"
              role="tab"
              aria-selected={hub.id===activeHub.id}
              className={'sf-hub-pill'+(hub.id===activeHub.id?' is-active':'')}
              onClick={()=>setSelectedId(hub.id)}
            >
              {hub.city.split('/')[0].trim()}
            </button>
          ))}
        </div>
      </AnimatedCard>

      <div className="sf-hub-side">
        <AnimatePresence mode="wait">
          <motion.article
            key={activeHub.id}
            initial={reduce?false:{opacity:0,y:6}}
            animate={{opacity:1,y:0}}
            exit={reduce?undefined:{opacity:0,y:-4}}
            transition={{duration:0.18}}
            className="sf-hub-detail-card layer-interactive"
          >
            <div className="sf-hub-detail-top">
              <div>
                <span className="kicker">{activeHub.city}, {activeHub.state}</span>
                <h3>{activeHub.name}</h3>
              </div>
              <span className={'sf-live-badge'+(activeHub.mapped?' is-mapped':'')}>
                <Warehouse size={13} aria-hidden="true"/>
                {live?.loading
                  ?<span className="skeleton-shimmer sf-inline-skel" aria-label="Loading bay count"/>
                  :<><RollingNumber value={openBayCount}/> Open Bays</>}
              </span>
            </div>

            <dl className="sf-hub-specs">
              <div>
                <dt><Clock3 size={14} aria-hidden="true"/> Dispatch Cutoff</dt>
                <dd className="tabular-nums">{activeHub.cutoffTime}</dd>
              </div>
              <div>
                <dt><PackageCheck size={14} aria-hidden="true"/> Floor Mode</dt>
                <dd>{activeHub.mapped?'Interactive 2D/3D Slot Map':'Standard Regional Network'}</dd>
              </div>
            </dl>

            <div className="sf-marketplace-tags" aria-label="Supported marketplaces at this hub">
              {activeHub.marketplaces.map(mp=>(
                <span key={mp} className="sf-tag-pill">{mp}</span>
              ))}
            </div>

            <div className="actions">
              <Link href={activeHub.bookingHref} className="button small">
                {activeHub.mapped?'Explore Warehouse Map':'Book This Hub'} <ArrowUpRight size={15}/>
              </Link>
              <Link href={activeHub.detailsHref} className="button secondary small">
                Hub Details
              </Link>
            </div>
          </motion.article>
        </AnimatePresence>

        <AnimatedCard as="div" disableParallax className="sf-pin-checker-card">
          <div className="sf-pin-head">
            <span className="kicker"><MapPin size={12} aria-hidden="true"/> PIN-Code Reach Checker</span>
            <strong>Estimate dispatch &amp; transit speed</strong>
          </div>

          <form onSubmit={onCheckPin} className="sf-pin-form">
            <label htmlFor={pinInputId} className="sr-only">Enter 6-digit Indian PIN code</label>
            <input
              id={pinInputId}
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={e=>{
                const digits=e.target.value.replace(/\D/g,'').slice(0,6);
                setPinInput(digits);
                if(digits.length===6){
                  setCheckedPin(digits);
                  const res=resolvePinCodeReach(digits,facilities);
                  if(res.valid)setSelectedId(res.nearestHub.id);
                }
              }}
              placeholder="e.g. 560001 or 834001"
              aria-describedby={pinInputId+'-result'}
            />
            <button type="submit" className="button small">Check PIN</button>
          </form>

          <div id={pinInputId+'-result'} className="sf-pin-result" aria-live="polite">
            {!pinReach.valid?(
              <p className="sf-pin-error">{pinReach.error}</p>
            ):(
              <div className="sf-pin-ok">
                <div className="sf-pin-ok-row">
                  <span className="sf-pin-status">
                    <CheckCircle2 size={15} aria-hidden="true"/>
                    PIN <strong className="tabular-nums">{pinReach.pin}</strong> · Serviceable
                  </span>
                  <span className="sf-tag-pill tabular-nums">{pinReach.transitWindow}</span>
                </div>
                <p className="sf-pin-meta">
                  Assigned hub: <strong>{pinReach.nearestHub.name}</strong> ({pinReach.distanceTier})
                </p>
                <div className="sf-pin-foot">
                  <span className="sf-pin-storage-badge">
                    <ShieldCheck size={13} aria-hidden="true"/> Storage &amp; Marketplace Pickups Active
                  </span>
                  <Link href={pinReach.bookingHref} className="text-link animated-link">
                    Book Space at This Hub <ArrowUpRight size={14}/>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </AnimatedCard>
      </div>
    </AnimatedCardGrid>
  </section></ScrollScaleFrame>;
}

export function PinCodeReachStrip({productTitle}:{productTitle?:string}) {
  const [pin,setPin]=useState('');
  const [checked,setChecked]=useState('');
  const reach=useMemo(()=>checked?resolvePinCodeReach(checked):null,[checked]);
  const id=useId();

  return <aside className="sf-pin-strip" aria-label="Delivery and warehouse reach check">
    <form className="sf-pin-strip-form" onSubmit={e=>{e.preventDefault();setChecked(pin);}}>
      <label htmlFor={id}>
        <MapPin size={14} aria-hidden="true"/> Check delivery &amp; hub reach{productTitle?` for ${productTitle}`:''}
      </label>
      <div className="sf-pin-strip-inputs">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={e=>{
            const digits=e.target.value.replace(/\D/g,'').slice(0,6);
            setPin(digits);
            if(digits.length===6)setChecked(digits);
          }}
          placeholder="6-digit PIN (e.g. 400001)"
        />
        <button type="submit" className="button secondary small">Verify</button>
      </div>
    </form>
    {reach&&(
      <p className="sf-pin-strip-msg" role="status">
        {reach.valid
          ?<>Dispatches from <strong>{reach.nearestHub.name}</strong> · Estimated <strong className="tabular-nums">{reach.transitWindow}</strong> ({reach.distanceTier})</>
          :<span className="sf-pin-error">{reach.error}</span>}
      </p>
    )}
  </aside>;
}
