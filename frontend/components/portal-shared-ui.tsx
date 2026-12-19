import Link from 'next/link';
import {ArrowUpRight,LogIn} from 'lucide-react';
import {amountINR,type Row} from '@shared/commerce-shared';
import {safeNavigationHref} from '@shared/url-safety';
import {PrintReceipt,RetryPayment} from './interactive';

export type PortalIdentity={id:string;name:string;email:string;role:string;activeWorkspaceId?:string|null};
export type PortalQuery=Record<string,string|undefined>;

export const kindTitles:Record<string,string>={
  booking:'Booking',order:'Order',payment:'Payment',lead:'Enquiry',ticket:'Support request',
  notification:'Notification',document:'Document',conversation:'Assistant conversation',milestone:'Completed work',
};

export function StatusLabel({value}:{value?:string}) {
  return value?<span data-status={value} className={'status '+(['active','paid','confirmed','captured','published','completed'].includes(value)?'positive':'')}>{value.replaceAll('_',' ')}</span>:null;
}

export function DateText({value}:{value:string}) {
  return <time dateTime={value}>{new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value))} IST</time>;
}

export function Denied({admin=false}:{admin?:boolean}) {
  return <main className="shell section" id="main"><h1>{admin?'Admin sign in required':'Sign in to view your account'}</h1><p>Continue with an authorised account to view this page.</p><Link className="button" href={'/login?next='+encodeURIComponent(admin?'/admin':'/account')}><LogIn size={17}/> Sign in</Link></main>;
}

export function BookingRecord({row,staff=false,confirmationPage=false}:{row:Row;staff?:boolean;confirmationPage?:boolean}) {
  const history=row.history??[];
  return <article className="panel record"><div className="record-title"><div><small className="card-meta-inline">{row.key}</small><h3>{row.facilityName??'Warehouse booking'}</h3></div><StatusLabel value={row.status}/></div>
    <div className="metric-row"><div><strong>{row.quantity}</strong><span>Reserved</span></div><div><strong>{row.received??0}</strong><span>Received</span></div><div><strong>{row.balance??0}</strong><span>In storage</span></div></div>
    <dl className="facts"><div><dt>Storage</dt><dd>{row.start} to {row.end}</dd></div>{row.positionCodes?.length>0&&<div><dt>Positions</dt><dd>{row.positionCodes.join(', ')}</dd></div>}<div><dt>Receiving appointment</dt><dd>{row.appointmentDate} · {row.time} IST</dd></div>
    <div><dt>Goods</dt><dd>{row.description}</dd></div>{row.receivingAddress&&<div><dt>Receiving address</dt><dd>{row.receivingAddress}</dd></div>}{row.arrival&&<div><dt>Arrival instructions</dt><dd>{row.arrival}</dd></div>}
    <div><dt>Quoted total</dt><dd>{amountINR(row.total)}</dd></div>{row.paidAt&&<div><dt>Paid</dt><dd>{amountINR(row.amount)} · {row.receipt}</dd></div>}{row.razorpayPaymentId&&<div><dt>Payment ID</dt><dd>{row.razorpayPaymentId}</dd></div>}
    {row.paidAt&&row.total>row.amount&&<div><dt>Balance due</dt><dd>{amountINR(row.total-row.amount)}</dd></div>}{staff&&<div><dt>Business details</dt><dd>{[row.company,row.gst,row.phone].filter(Boolean).join(' · ')}</dd></div>}</dl>
    {row.note&&<p className="notice">{row.note}</p>}
    {!!history.length&&<details><summary>Booking history</summary><ul className="history">{history.map((event:Row,index:number)=><li key={index}><strong>{event.type}{event.quantity?' · '+event.quantity:''}</strong> <DateText value={event.at}/>{event.note&&<p>{event.note}</p>}{event.location&&<p>Storage location: {event.location}</p>}</li>)}</ul></details>}
    {!staff&&!confirmationPage&&row.receipt&&row.receivingAddress&&<div className="actions"><Link className="text-link" href={row.mapped?'/warehouse-booking/confirmation/'+row.key:'/account/bookings?confirmation='+row.key}>Open booking confirmation <ArrowUpRight size={15}/></Link><a className="text-link" href={'/api/download/invoice/'+row.receipt}>Download GST invoice <ArrowUpRight size={15}/></a></div>}
    {!staff&&row.mapped&&row.status==='payment_started'&&row.spaceHold&&<Link className="button secondary small" href={'/warehouse-booking/checkout?hold='+row.spaceHold}>Continue payment</Link>}
    {!staff&&row.status==='pending'&&row.providerOrder&&Date.parse(row.expiresAt)>Date.now()&&<RetryPayment reference={row.key}/>}
  </article>;
}

export function AccountRecord({row}:{row:Row}) {
  if(row.kind==='booking')return <BookingRecord row={row}/>;
  return <article className="panel record"><div className="record-title"><div><small className="card-meta-inline">{kindTitles[row.kind]??row.kind}</small><h3>{row.title??row.receipt??row.key}</h3></div><StatusLabel value={row.status}/></div>
    <p><DateText value={row.createdAt}/></p>{row.message&&<p>{row.message}</p>}{row.description&&<p>{row.description}</p>}{row.reply&&<p>Support reply: {row.reply}</p>}
    {row.kind==='milestone'&&<p>{row.quantity} {row.unit} · {row.performedOn}{row.notes?' · '+row.notes:''}</p>}{row.kind==='document'&&<a className="text-link" href={safeNavigationHref(row.url,'#',{allowHttp:false,allowMailTel:false})} rel="noopener noreferrer">Download document</a>}
    {row.kind==='order'&&<><ul>{row.items?.map((item:Row,index:number)=><li key={index}>{item.title} × {item.quantity} · {amountINR(item.unitPrice)} each</li>)}</ul>{row.receipt&&<p>Receipt {row.receipt}</p>}</>}
    {row.kind==='payment'&&<><p>Reference {row.reference} · {amountINR(row.amount)}</p>{row.refunded>0&&<p>Refunded {amountINR(row.refunded)}</p>}
      <Link className="text-link" href={'/account/payments?receipt='+encodeURIComponent(row.receipt)}>Open printable receipt</Link><details><summary>Receipt breakdown</summary>{row.invoice?.lines?.map((line:Row,index:number)=><p key={index}>{line.label} · {amountINR(line.amount)}</p>)}<p>GST / tax: {amountINR(row.invoice?.tax)} · Total: {amountINR(row.invoice?.total)}</p></details></>}
    {row.kind==='conversation'&&<details><summary>Conversation messages</summary>{row.messages?.map((event:Row,i:number)=><div key={i}><p><strong>You:</strong> {event.message}</p><p><strong>Assistant:</strong> {event.answer}</p></div>)}</details>}
    {row.status==='pending'&&row.kind==='order'&&row.providerOrder&&Date.parse(row.expiresAt)>Date.now()&&<RetryPayment reference={row.key}/>}</article>;
}
