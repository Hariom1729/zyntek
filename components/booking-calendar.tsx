'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {CalendarDays,ChevronLeft,ChevronRight,LogIn,LogOut,RefreshCw,Truck} from 'lucide-react';
import {DOCK_DOORS,type DockAppointmentRecord} from '@/lib/logistics-shared';
import {indiaDate} from '@/lib/space-shared';
import {post} from './interactive';
import {InfoTip} from './dashboard-clarity';

type CalendarBooking={key:string;facility:string;facilityName:string;company:string;start:string;end:string;appointmentDate?:string;time?:string;status:string;positionCodes?:string[]};
type CalendarSlot={key:string;facility:string;date:string;time:string;capacity:number;published?:boolean};
type CalendarBlock={key:string;warehouse:string;start:string;end:string;kind:string;positions:string[];note?:string};

function pad(n:number){return String(n).padStart(2,'0');}
export function BookingCalendar({warehouses,bookings,slots,blocks}:{warehouses:{key:string;title:string}[];bookings:CalendarBooking[];slots:CalendarSlot[];blocks:CalendarBlock[]}) {
  const today=indiaDate();
  const [month,setMonth]=useState(today.slice(0,7));
  const [facility,setFacility]=useState('');
  const [selectedDay,setSelectedDay]=useState(today);

  const [yearNum,monthNum]=month.split('-').map(Number);
  const daysInMonth=new Date(Date.UTC(yearNum,monthNum,0)).getUTCDate();
  const firstWeekday=new Date(Date.UTC(yearNum,monthNum-1,1)).getUTCDay();

  function shiftMonth(delta:number){
    const d=new Date(Date.UTC(yearNum,monthNum-1+delta,1));
    setMonth(d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1));
  }

  const filteredBookings=useMemo(()=>bookings.filter(b=>!facility||b.facility===facility),[bookings,facility]);
  const filteredSlots=useMemo(()=>slots.filter(s=>!facility||s.facility===facility),[slots,facility]);
  const filteredBlocks=useMemo(()=>blocks.filter(b=>!facility||b.warehouse===facility),[blocks,facility]);

  const dayEvents=(day:string)=>({
    arrivals:filteredBookings.filter(b=>b.appointmentDate===day&&['confirmed','active','rescheduled'].includes(b.status)),
    active:filteredBookings.filter(b=>b.start<=day&&b.end>day&&['confirmed','active','rescheduled','payment_started'].includes(b.status)),
    slots:filteredSlots.filter(s=>s.date===day),
    blocks:filteredBlocks.filter(b=>b.start<=day&&b.end>day),
  });

  const chosen=dayEvents(selectedDay);
  const monthLabel=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(yearNum,monthNum-1,1)));

  return <div className="warehouse-admin-page">
    <div className="panel layout-toolbar">
      <div><span className="kicker">Warehouse schedule</span><h2><CalendarDays size={18}/> Booking &amp; receiving calendar <InfoTip label="Daily Traffic Coordination" what="Combines active storage leases, receiving appointment slots, and maintenance blocks by calendar day." why="Click any date cell to inspect exact arrivals and prevent overloading dock crews."/></h2><p>Track confirmed bookings, inbound receiving slots, maintenance blocks, and admin reservations.</p></div>
      <div className="actions" style={{flexWrap:'wrap',gap:8}}>
        <select aria-label="Filter warehouse" value={facility} onChange={e=>setFacility(e.target.value)} style={{width:'auto',minWidth:180}}>
          <option value="">All warehouses</option>
          {warehouses.map(w=><option key={w.key} value={w.key}>{w.title}</option>)}
        </select>
        <div style={{display:'inline-flex',alignItems:'center',gap:8,whiteSpace:'nowrap'}}>
          <button type="button" className="button secondary small" aria-label="Previous month" onClick={()=>shiftMonth(-1)}><ChevronLeft size={16}/></button>
          <strong>{monthLabel}</strong>
          <button type="button" className="button secondary small" aria-label="Next month" onClick={()=>shiftMonth(1)}><ChevronRight size={16}/></button>
        </div>
      </div>
    </div>

    <div className="calendar-grid panel">
      {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><div key={d} className="calendar-weekday">{d}</div>)}
      {Array.from({length:firstWeekday},(_,i)=><div key={'empty-'+i} className="calendar-cell empty"/>)}
      {Array.from({length:daysInMonth},(_,i)=>{
        const day=month+'-'+pad(i+1);
        const info=dayEvents(day);
        const isSelected=day===selectedDay,isToday=day===today;
        return <button key={day} type="button" onClick={()=>setSelectedDay(day)}
          className={'calendar-cell'+(isSelected?' selected':'')+(isToday?' today':'')}>
          <span className="calendar-day-num">{i+1}</span>
          <div className="calendar-badges">
            {info.active.length>0&&<span className="cal-badge booking">{info.active.length} active</span>}
            {info.arrivals.length>0&&<span className="cal-badge arrival">{info.arrivals.length} inbound</span>}
            {info.blocks.length>0&&<span className="cal-badge block">{info.blocks.length} block</span>}
            {info.slots.length>0&&<span className="cal-badge slot">{info.slots.length} slot</span>}
          </div>
        </button>;
      })}
    </div>

    <div className="chart-grid">
      <section className="panel">
        <h3>Schedule for {selectedDay}</h3>
        <h4>Active bookings ({chosen.active.length})</h4>
        {chosen.active.length?<ul>{chosen.active.map(b=><li key={b.key}><Link className="text-link" href={b.positionCodes?.length?'/admin/warehouses/'+b.facility+'/bookings?record='+b.key:'/admin/bookings?record='+b.key}>{b.key} · {b.company} ({b.facilityName})</Link> — {b.status.replaceAll('_',' ')} {b.positionCodes?.length?'['+b.positionCodes.join(', ')+']':''}</li>)}</ul>:<p className="muted">No active bookings on this date.</p>}
        <h4>Inbound receiving appointments ({chosen.arrivals.length})</h4>
        {chosen.arrivals.length?<ul>{chosen.arrivals.map(b=><li key={b.key}>{b.time} IST · {b.key} · {b.company}</li>)}</ul>:<p className="muted">No inbound arrivals scheduled.</p>}
      </section>
      <section className="panel">
        <h3>Slots &amp; blocks on {selectedDay}</h3>
        <h4>Published receiving slots ({chosen.slots.length})</h4>
        {chosen.slots.length?<ul>{chosen.slots.map(s=><li key={s.key}><Link className="text-link" href={'/admin/calendar?record='+s.key}>{s.time} IST · {s.facility} (cap {s.capacity})</Link></li>)}</ul>:<p className="muted">No receiving slots on this date.</p>}
        <h4>Maintenance &amp; admin blocks ({chosen.blocks.length})</h4>
        {chosen.blocks.length?<ul>{chosen.blocks.map(bl=><li key={bl.key}><strong>{bl.kind}</strong> · {bl.warehouse} [{bl.positions.join(', ')}] — {bl.note}</li>)}</ul>:<p className="muted">No maintenance or admin blocks on this date.</p>}
      </section>
    </div>
  </div>;
}

export function DockTimelineBoard({
  warehouses,
  initialDocks,
  defaultWarehouse,
}:{
  warehouses:Array<{key:string;title:string}>;
  initialDocks:DockAppointmentRecord[];
  defaultWarehouse?:string;
}) {
  const [warehouse,setWarehouse]=useState(defaultWarehouse||warehouses[0]?.key||'');
  const [date,setDate]=useState(indiaDate());
  const [docks,setDocks]=useState<DockAppointmentRecord[]>(initialDocks);
  const [doors,setDoors]=useState<string[]>([...DOCK_DOORS]);
  const [slots,setSlots]=useState<string[]>([]);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');

  async function reload(nextWh=warehouse,nextDate=date) {
    if(!nextWh)return;
    setError('');
    try{
      const res=await fetch(`/api/warehouses/${encodeURIComponent(nextWh)}/docks?date=${encodeURIComponent(nextDate)}`,{cache:'no-store'});
      if(res.ok){
        const data=await res.json() as {appointments:DockAppointmentRecord[];doors?:string[];slots?:string[]};
        setDocks(data.appointments);
        if(Array.isArray(data.doors)&&data.doors.length)setDoors(data.doors);
        if(Array.isArray(data.slots)&&data.slots.length)setSlots(data.slots);
      }
    }catch(err){
      setError((err as Error).message);
    }
  }

  useEffect(()=>{
    if(warehouse) void reload(warehouse,date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  async function setDockStatus(appt:DockAppointmentRecord,status:'CHECKED_IN'|'CHECKED_OUT'|'CANCELLED') {
    setBusy(appt.key);setError('');
    try{
      const updated=await post(`warehouses/${appt.warehouse}/docks/${appt.key}/status`,{status}) as DockAppointmentRecord;
      setDocks(cur=>cur.map(d=>d.key===updated.key?updated:d));
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusy('');
    }
  }

  const dayRows=useMemo(()=>docks.filter(d=>(!warehouse||d.warehouse===warehouse)&&d.date===date),[docks,warehouse,date]);
  const visibleDoors=useMemo(()=>{
    const set=new Set(doors);
    for(const row of dayRows)if(row.dock)set.add(row.dock);
    return Array.from(set);
  },[doors,dayRows]);
  const windowLabel=slots.length?`${slots[0]}–${slots[slots.length-1]} IST`:'08:00–20:00 IST';

  return <section className="dock-timeline-board panel" aria-label="Daily Loading Dock Timeline">
    <div className="layout-toolbar">
      <div>
        <span className="kicker"><Truck size={13}/> Dock Door Scheduler ({windowLabel})</span>
        <h3>Daily Dock Timeline View <InfoTip label="Loading Dock Door Lanes" what="Tracks hourly inbound and outbound truck reservations across active loading doors." why="Check vehicles In and Out in real time so arriving trucks never collide on the same loading door."/></h3>
      </div>
      <div className="actions" style={{flexWrap:'wrap',gap:8}}>
        {warehouses.length>1&&<select aria-label="Dock warehouse" value={warehouse} onChange={e=>{const next=e.target.value;setWarehouse(next);void reload(next,date);}} style={{width:'auto',minWidth:180}}>
          {warehouses.map(w=><option key={w.key} value={w.key}>{w.title}</option>)}
        </select>}
        <input type="date" aria-label="Dock schedule date" value={date} onChange={e=>{const next=e.target.value;setDate(next);void reload(warehouse,next);}} style={{width:'auto'}}/>
        <button type="button" className="button small secondary" onClick={()=>void reload()}><RefreshCw size={14}/> Refresh</button>
      </div>
    </div>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="dock-lane-grid">
      {visibleDoors.map(door=>{
        const items=dayRows.filter(d=>d.dock===door).sort((a,b)=>a.startTime.localeCompare(b.startTime));
        return <div key={door} className="dock-lane">
          <div className="dock-lane-head"><strong>{door}</strong><span className="muted">{items.length} slot{items.length===1?'':'s'}</span></div>
          {!items.length?<p className="muted" style={{fontSize:'.8rem'}}>Open all day ({windowLabel})</p>:
          <div className="dock-slot-list">{items.map(appt=><article key={appt.key} className={'dock-appointment-card is-'+appt.status.toLowerCase()}>
            <div className="dock-appt-meta">
              <strong>{appt.startTime}–{appt.endTime}</strong>
              <span className="status">{appt.direction} · {appt.status}</span>
            </div>
            <p>{appt.company} · <code>{appt.vehicleNumber}</code>{appt.reference?` · ${appt.reference}`:''}</p>
            <div className="actions">
              {appt.status==='SCHEDULED'&&<button type="button" className="button small" disabled={busy===appt.key} onClick={()=>void setDockStatus(appt,'CHECKED_IN')}><LogIn size={13}/> Check In</button>}
              {appt.status==='CHECKED_IN'&&<button type="button" className="button small secondary" disabled={busy===appt.key} onClick={()=>void setDockStatus(appt,'CHECKED_OUT')}><LogOut size={13}/> Check Out</button>}
            </div>
          </article>)}</div>}
        </div>;
      })}
    </div>
  </section>;
}
