'use client';
import {useMemo,useState} from 'react';
import Link from 'next/link';
import {CalendarDays,ChevronLeft,ChevronRight} from 'lucide-react';
import {indiaDate} from '@/lib/space-shared';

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
      <div><span className="kicker">Warehouse schedule</span><h2><CalendarDays size={18}/> Booking &amp; receiving calendar</h2><p>Track confirmed bookings, inbound receiving slots, maintenance blocks, and admin reservations.</p></div>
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
