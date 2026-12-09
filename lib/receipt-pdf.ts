import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {amountINR} from './commerce';
import type {Row} from './db';

const plain=(value:unknown)=>String(value??'').replaceAll('₹','INR ').normalize('NFKD').replace(/[^\x20-\x7e]/g,' ').replace(/\s+/g,' ').trim();
export async function receiptPdf(row:Row,kind:'booking'|'payment'|'invoice') {
  const doc=await PDFDocument.create();
  const normal=await doc.embedFont(StandardFonts.Helvetica);
  const heavy=await doc.embedFont(StandardFonts.HelveticaBold);
  const dark=rgb(.1,.11,.18),muted=rgb(.34,.35,.44),blue=rgb(.27,.25,.70);
  const heading=kind==='booking'?'Warehouse booking confirmation':kind==='invoice'?'Warehouse booking invoice':'Payment receipt';
  const invoice=row.invoice??{};
  doc.setTitle(heading+' '+row.key);
  let page=doc.addPage([595,842]);
  let y=784;
  function line(value:unknown,strong=false, size=11) {
    const font=strong?heavy:normal;
    const content=plain(value);
    const words=content.split(' ');
    let text='';
    for(const raw of words) {
      const word=raw.length<=90?raw:raw.slice(0,87)+'...';
      if(font.widthOfTextAtSize(text+' '+word,size)>493&&text) {write(text,font,size);text=word;}
      else text=text?text+' '+word:word;
    }
    write(text,font,size);
  }
  function write(text:string,font:typeof normal,size:number) {
    if(y<72) {page=doc.addPage([595,842]);y=784;}
    page.drawText(text,{x:49,y,font,size,color:font===heavy?dark:muted});y-=size+7;
  }
  page.drawRectangle({x:0,y:823,width:595,height:19,color:blue});
  line(invoice.merchant??'ZYNTEK',true,14);
  line(heading,true,25);
  y-=8;
  if(kind==='booking') {
    line('Booking reference: '+row.key,true);
    line('Facility: '+row.facilityName);
    line('Receiving address: '+(row.receivingAddress??'See your customer account'));
    line('Receiving appointment: '+row.appointmentDate+' at '+row.time+' IST');
    line('Storage period: '+row.start+' to '+row.end);
    if(row.positionCodes?.length)line('Positions: '+row.positionCodes.join(', '));
    if(row.facilityContact)line('Warehouse contact: '+row.facilityContact);
    line('Reserved: '+row.quantity+' '+row.unitTitle);
    line('Received: '+(row.received??0)+' | In storage: '+(row.balance??0));
    line('Payment receipt: '+(row.receipt??''));
    if(row.razorpayPaymentId)line('Razorpay Payment ID: '+row.razorpayPaymentId);
    if(row.arrival)line('Arrival instructions: '+row.arrival);
  } else {
    if(kind==='invoice')line('Commercial invoice: '+invoice.number,true);
    line('Receipt: '+row.receipt,true);
    line('Order or booking: '+row.reference);
    if(row.razorpayPaymentId||row.key)line('Razorpay Payment ID: '+(row.razorpayPaymentId??row.key));
    line('Paid: '+new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(row.paidAt))+' IST');
    if(invoice.merchantAddress)line('Supplier address: '+invoice.merchantAddress);
    if(invoice.merchantGST)line('Supplier GSTIN: '+invoice.merchantGST);
    if(invoice.customer)line('Customer: '+invoice.customer);
    if(invoice.customerGST)line('Customer GSTIN: '+invoice.customerGST);
    y-=12;
    for(const item of invoice.lines??[])line(item.label+'  '+amountINR(item.amount));
    if(invoice.discount)line('Discount: '+amountINR(invoice.discount));
    if(invoice.shipping!=null)line('Shipping: '+amountINR(invoice.shipping));
    line('Tax shown on order: '+amountINR(invoice.tax??0));line('Order total: '+amountINR(invoice.total??row.amount));
    line('Amount paid: '+amountINR(row.amount),true,14);
    if(row.refunded)line('Refunded: '+amountINR(row.refunded));
  }
  return doc.save();
}
