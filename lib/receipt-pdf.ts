import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {amountINR} from './commerce';
import type {Row} from './db';

const DEFAULT_MERCHANT_GST='20AAICZ9412K1Z5';
const WAREHOUSE_SAC_CODE='996729';

export type GstBreakdown={
  mode:'CGST_SGST'|'IGST';
  cgst:number;
  sgst:number;
  igst:number;
  rate:number;
  halfRate:number;
  merchantState:string;
  customerState:string;
  sacCode:'996729';
};

/** Splits total GST in paise into intra-state CGST+SGST or inter-state IGST using 2-digit GSTIN state codes. */
export function computeGstBreakdown(taxPaise:number,merchantGst?:string,customerGst?:string,taxRate=18):GstBreakdown {
  const safeTax=Math.max(0,Math.round(taxPaise||0));
  const mCode=/^\d{2}/.test((merchantGst??'').trim())?(merchantGst??'').trim().slice(0,2):'20';
  const cCode=/^\d{2}/.test((customerGst??'').trim())?(customerGst??'').trim().slice(0,2):'';
  const isInterState=Boolean(cCode&&cCode!==mCode);
  if(isInterState){
    return {
      mode:'IGST',
      cgst:0,
      sgst:0,
      igst:safeTax,
      rate:taxRate,
      halfRate:taxRate/2,
      merchantState:mCode,
      customerState:cCode,
      sacCode:WAREHOUSE_SAC_CODE,
    };
  }
  const cgst=Math.floor(safeTax/2);
  const sgst=safeTax-cgst;
  return {
    mode:'CGST_SGST',
    cgst,
    sgst,
    igst:0,
    rate:taxRate,
    halfRate:taxRate/2,
    merchantState:mCode,
    customerState:cCode||mCode,
    sacCode:WAREHOUSE_SAC_CODE,
  };
}

const plain=(value:unknown)=>String(value??'').replaceAll('₹','INR ').normalize('NFKD').replace(/[^\x20-\x7e]/g,' ').replace(/\s+/g,' ').trim();
export async function receiptPdf(row:Row,kind:'booking'|'payment'|'invoice') {
  const doc=await PDFDocument.create();
  const normal=await doc.embedFont(StandardFonts.Helvetica);
  const heavy=await doc.embedFont(StandardFonts.HelveticaBold);
  const dark=rgb(.1,.11,.18),muted=rgb(.34,.35,.44),blue=rgb(.27,.25,.70);
  const heading=kind==='booking'?'Warehouse booking confirmation':kind==='invoice'?'B2B GST Tax Invoice':'Payment receipt';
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
  line(invoice.merchant??'ZYNTEK Logistics Pvt. Ltd.',true,14);
  line(heading,true,22);
  y-=8;
  const merchantGst=invoice.merchantGST||DEFAULT_MERCHANT_GST;
  const gst=computeGstBreakdown(invoice.tax??0,merchantGst,invoice.customerGST);
  if(kind==='booking') {
    line('Booking reference: '+row.key,true);
    line('Facility: '+row.facilityName);
    line('Receiving address: '+(row.receivingAddress??'See your customer account'));
    line('Receiving appointment: '+row.appointmentDate+' at '+row.time+' IST');
    line('Storage period: '+row.start+' to '+row.end);
    if(row.positionCodes?.length)line('Allocated bays: '+row.positionCodes.join(', '));
    if(row.facilityContact)line('Warehouse contact: '+row.facilityContact);
    line('Reserved: '+row.quantity+' '+row.unitTitle);
    line('Received: '+(row.received??0)+' | In storage: '+(row.balance??0));
    line('Payment receipt: '+(row.receipt??''));
    if(row.razorpayPaymentId)line('Razorpay Payment ID: '+row.razorpayPaymentId);
    line('SAC Code: '+WAREHOUSE_SAC_CODE+' (Storage and warehousing services)');
    if(row.arrival)line('Arrival instructions: '+row.arrival);
  } else {
    if(kind==='invoice')line('GST Tax Invoice: '+invoice.number,true);
    line('Receipt: '+row.receipt,true);
    line('Order or booking: '+row.reference);
    if(row.razorpayPaymentId||invoice.razorpayPaymentId||row.key)line('Razorpay Payment ID: '+(row.razorpayPaymentId??invoice.razorpayPaymentId??row.key));
    line('Paid: '+new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(row.paidAt))+' IST');
    line('SAC Code: '+gst.sacCode+' (Storage and warehousing services)');
    if(invoice.merchantAddress)line('ZYNTEK Supplier Address: '+invoice.merchantAddress);
    line('ZYNTEK GSTIN: '+merchantGst+' (State Code '+gst.merchantState+')');
    if(invoice.customer)line('Bill To (Seller): '+invoice.customer);
    if(invoice.customerGST)line('Seller GSTIN: '+invoice.customerGST+' (State Code '+gst.customerState+')');
    if(invoice.facilityName)line('Facility: '+invoice.facilityName);
    if(invoice.positionCodes?.length)line('Allocated Rack / Bays: '+invoice.positionCodes.join(', '));
    if(invoice.start&&invoice.end)line('Storage Period: '+invoice.start+' to '+invoice.end);
    y-=10;
    line('Itemized Charges',true,12);
    for(const item of invoice.lines??[])line(item.label+'  '+amountINR(item.amount));
    if(invoice.subtotal!=null)line('Taxable Subtotal: '+amountINR(invoice.subtotal));
    if(invoice.discount)line('Discount: -'+amountINR(invoice.discount));
    if(invoice.shipping!=null)line('Shipping: '+amountINR(invoice.shipping));
    if(gst.mode==='IGST'){
      line(`IGST (${gst.rate}%): `+amountINR(gst.igst));
    }else{
      line(`CGST (${gst.halfRate}%): `+amountINR(gst.cgst));
      line(`SGST (${gst.halfRate}%): `+amountINR(gst.sgst));
    }
    if(invoice.deposit&&invoice.deposit>0){
      line('Security Deposit / Balance Payable on Completion: '+amountINR(invoice.deposit));
    }
    line('Grand Total (incl. GST): '+amountINR(invoice.total??row.amount),true);
    line('Amount paid via Razorpay: '+amountINR(row.amount),true,14);
    if(row.refunded)line('Refunded: '+amountINR(row.refunded));
  }
  return doc.save();
}
