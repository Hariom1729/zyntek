import Link from 'next/link';
import {notFound} from 'next/navigation';
import {db,list,type Row} from '@/lib/db';
import {amountINR} from '@/lib/commerce';
import {getCustomerPortalData} from '@/lib/portals';
import {listAsns,listDispatchRequests,listDockAppointments} from '@/lib/logistics';
import {getLogisticsOverview} from '@/lib/marketplace-sync';
import {visuals} from '@/lib/visuals';
import {EmptyState,ScrollReveal} from './cinematic';
import {AccountInventoryPortal} from './account-inventory';
import {CustomerPortal} from './customer-portal';
import {GatePassCard} from './gate-pass';
import {PrintReceipt,Upload} from './interactive';
import {AccountRecord,BookingRecord,DateText,type PortalIdentity} from './portal-shared-ui';

const names=[
  ['','Overview'],['orders','My Orders & Payments'],['services','Service Requests'],['support','Support Tickets'],
  ['profile','Profile & Addresses'],['bookings','Warehouse bookings'],['payments','Payments and receipts'],
  ['inventory','Inventory & Inbound'],['documents','Documents'],['chat','Assistant history'],
  ['milestones','Completed work'],['notifications','Notifications'],
];
const privateSections:Record<string,string[]>={
  bookings:['booking'],orders:['order'],payments:['payment'],services:['lead'],support:['lead','ticket'],
  documents:['document'],chat:['conversation'],milestones:['milestone'],notifications:['notification'],
};

export async function Account({current,section,receipt,confirmation,upgrade,brand='ZYNTEK'}:{current:PortalIdentity;section:string;receipt?:string;confirmation?:string;upgrade?:string;brand?:string}) {
  if(section&&!names.some(([key])=>key===section))notFound();
  if(section==='inventory') {
    const [portalData,overview,asns,dispatches,docks]=await Promise.all([
      getCustomerPortalData(current.id),
      getLogisticsOverview({ownerId:current.id}),
      listAsns({ownerId:current.id}),
      listDispatchRequests({ownerId:current.id}),
      listDockAppointments({ownerId:current.id}),
    ]);
    return <CustomerPortal initial={portalData} section="bookings" brand={brand}>
      <AccountInventoryPortal initial={{...overview,asns,dispatches,docks}}/>
    </CustomerPortal>;
  }
  const portalData=await getCustomerPortalData(current.id);
  if(section==='bookings'&&confirmation) {
    const booking=portalData.bookings.find(row=>row.key===confirmation&&row.receipt&&row.receivingAddress);
    if(!booking)notFound();
    return <CustomerPortal initial={portalData} section="bookings" brand={brand}><ScrollReveal className="receipt-sheet panel"><small className="card-meta-inline">Warehouse confirmation</small>
      <h1>{booking.status==='cancelled'?'Booking cancelled':'Your booking is confirmed'}</h1><BookingRecord row={booking} confirmationPage/>
      {booking.gatePass&&<div style={{marginTop:14}}><GatePassCard pass={booking.gatePass} compact/></div>}
      <div className="actions"><a className="button" href={'/api/download/booking/'+booking.key}>Download confirmation</a><PrintReceipt/><Link className="text-link" href="/account/bookings">All bookings</Link></div>
    </ScrollReveal></CustomerPortal>;
  }
  if(section==='payments'&&receipt) {
    const payment=portalData.payments.find(row=>row.receipt===receipt);
    if(!payment)notFound();
    const invoice=payment.invoice??{};
    return <CustomerPortal initial={portalData} section="orders" brand={brand}><article className="panel receipt-sheet">
      <small className="card-meta-inline">{invoice.merchant??'ZYNTEK'}</small><h1>Payment receipt</h1><p>{invoice.merchantAddress}</p>
      {invoice.merchantGST&&<p>Supplier GSTIN: {invoice.merchantGST}</p>}<p>{invoice.customer}{invoice.customerGST&&' · GSTIN '+invoice.customerGST}</p>
      <dl className="facts"><div><dt>Receipt</dt><dd>{payment.receipt}</dd></div><div><dt>Booking or order</dt><dd>{payment.reference}</dd></div>
      <div><dt>Paid on</dt><dd><DateText value={payment.paidAt}/></dd></div>{invoice.lines?.map((line:Row,index:number)=><div key={index}><dt>{line.label}</dt><dd>{amountINR(line.amount)}</dd></div>)}
      <div><dt>Discount</dt><dd>{amountINR(invoice.discount)}</dd></div>{invoice.shipping!=null&&<div><dt>Shipping</dt><dd>{amountINR(invoice.shipping)}</dd></div>}
      <div><dt>Tax</dt><dd>{amountINR(invoice.tax)}</dd></div><div><dt>Order total</dt><dd>{amountINR(invoice.total)}</dd></div>
      <div><dt>Amount paid</dt><dd><strong>{amountINR(payment.amount)}</strong></dd></div>{payment.refunded>0&&<div><dt>Refunded</dt><dd>{amountINR(payment.refunded)}</dd></div>}</dl>
      <div className="actions"><a className="button" href={'/api/download/payment/'+payment.receipt}>Download receipt</a><PrintReceipt/><Link className="text-link" href="/account/orders">All orders &amp; receipts</Link></div></article></CustomerPortal>;
  }
  if(['','orders','services','support','profile','bookings'].includes(section)) {
    return <CustomerPortal initial={portalData} section={section} brand={brand} upgradeOpen={upgrade==='seller'}/>;
  }
  const groups=privateSections[section]??['booking','order','payment','notification','milestone'];
  const rows=(await Promise.all(groups.map(kind=>list(kind,db,current.id)))).flat().toSorted((a,b)=>b.createdAt.localeCompare(a.createdAt));
  return <CustomerPortal initial={portalData} section="" brand={brand}>
    {section==='documents'&&<div className="panel"><Upload privateFile label="Upload a supporting document"/></div>}
    {!rows.length?<EmptyState title="There are no records here yet" description="Your records will appear here once created." image={visuals.hero} action={<Link className="text-link" href="/products">Explore products</Link>}/>:
      <div className="record-list">{rows.map(row=><AccountRecord key={row.kind+row.key} row={row}/>)}</div>}
  </CustomerPortal>;
}
