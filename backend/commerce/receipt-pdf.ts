import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {amountINR} from './commerce';
import type {Row} from '@backend/db/db';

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
  sacCode:string;
};

/** Splits total GST in paise into intra-state CGST+SGST or inter-state IGST using 2-digit GSTIN state codes. */
export function computeGstBreakdown(
  taxPaise:number,
  merchantGst?:string,
  customerGst?:string,
  taxRate=18,
  sacCode:string=WAREHOUSE_SAC_CODE,
):GstBreakdown {
  const safeTax=Math.max(0,Math.round(taxPaise||0));
  const safeRate=Number.isFinite(Number(taxRate))?Math.max(0,Number(taxRate)):18;
  const halfRate=Number((safeRate/2).toFixed(2));
  const mCode=/^\d{2}/.test((merchantGst??'').trim())?(merchantGst??'').trim().slice(0,2):'20';
  const cCode=/^\d{2}/.test((customerGst??'').trim())?(customerGst??'').trim().slice(0,2):'';
  const isInterState=Boolean(cCode&&cCode!==mCode);
  if(isInterState){
    return {
      mode:'IGST',
      cgst:0,
      sgst:0,
      igst:safeTax,
      rate:safeRate,
      halfRate,
      merchantState:mCode,
      customerState:cCode,
      sacCode,
    };
  }
  const cgst=Math.floor(safeTax/2);
  const sgst=safeTax-cgst;
  return {
    mode:'CGST_SGST',
    cgst,
    sgst,
    igst:0,
    rate:safeRate,
    halfRate,
    merchantState:mCode,
    customerState:cCode||mCode,
    sacCode,
  };
}

/** Resolves GST breakdown strictly from frozen invoice snapshot without querying live site_config. */
export function resolveFrozenGstBreakdown(invoice:Record<string,any>):GstBreakdown {
  const summary=invoice?.taxSummary;
  if(summary&&typeof summary==='object'&&(summary.mode==='IGST'||summary.mode==='CGST_SGST')) {
    const rate=Number.isFinite(Number(summary.effectiveRatePct))?Number(summary.effectiveRatePct):0;
    const halfRate=Number.isFinite(Number(summary.halfRatePct))?Number(summary.halfRatePct):Number((rate/2).toFixed(2));
    return {
      mode:summary.mode,
      cgst:Math.max(0,Math.round(Number(summary.cgstPaise??0))),
      sgst:Math.max(0,Math.round(Number(summary.sgstPaise??0))),
      igst:Math.max(0,Math.round(Number(summary.igstPaise??0))),
      rate,
      halfRate,
      merchantState:String(summary.merchantState||'20'),
      customerState:String(summary.customerState||summary.merchantState||'20'),
      sacCode:String(summary.sacOrHsnCode||invoice.sacOrHsnCode||WAREHOUSE_SAC_CODE),
    };
  }
  const merchantGst=invoice?.merchantGST||DEFAULT_MERCHANT_GST;
  const sacCode=String(invoice?.sacOrHsnCode||WAREHOUSE_SAC_CODE);
  let inferredRate:number;
  if(invoice?.effectiveTaxRatePct!=null&&Number.isFinite(Number(invoice.effectiveTaxRatePct))) {
    inferredRate=Number(invoice.effectiveTaxRatePct);
  } else if(Array.isArray(invoice?.lines)&&invoice.lines.length>0&&invoice.lines.every((l:any)=>l?.gstRatePct!=null&&Number(l.gstRatePct)===Number(invoice.lines[0].gstRatePct))) {
    inferredRate=Number(invoice.lines[0].gstRatePct);
  } else if(invoice?.tax!=null&&Number(invoice.subtotal??0)>0) {
    const base=Math.max(1,Number(invoice.subtotal)-Number(invoice.discount??0)+Number(invoice.shipping??0));
    inferredRate=Number(((Number(invoice.tax)/base)*100).toFixed(2));
  } else {
    inferredRate=18;
  }
  return computeGstBreakdown(invoice?.tax??0,merchantGst,invoice?.customerGST,inferredRate,sacCode);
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
  const gst=resolveFrozenGstBreakdown(invoice);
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
    line('SAC / HSN Code: '+gst.sacCode+' (Storage and warehousing services)');
    if(row.arrival)line('Arrival instructions: '+row.arrival);
  } else {
    if(kind==='invoice')line('GST Tax Invoice: '+invoice.number,true);
    line('Receipt: '+row.receipt,true);
    line('Order or booking: '+row.reference);
    if(row.razorpayPaymentId||invoice.razorpayPaymentId||row.key)line('Razorpay Payment ID: '+(row.razorpayPaymentId??invoice.razorpayPaymentId??row.key));
    line('Paid: '+new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(row.paidAt))+' IST');
    line('SAC / HSN Code: '+gst.sacCode);
    if(invoice.merchantAddress)line('ZYNTEK Supplier Address: '+invoice.merchantAddress);
    line('ZYNTEK GSTIN: '+merchantGst+' (State Code '+gst.merchantState+')');
    if(invoice.customer)line('Bill To (Seller): '+invoice.customer);
    if(invoice.customerGST)line('Seller GSTIN: '+invoice.customerGST+' (State Code '+gst.customerState+')');
    if(invoice.facilityName)line('Facility: '+invoice.facilityName);
    if(invoice.positionCodes?.length)line('Allocated Rack / Bays: '+invoice.positionCodes.join(', '));
    if(invoice.start&&invoice.end)line('Storage Period: '+invoice.start+' to '+invoice.end);
    y-=10;
    line('Itemized Charges',true,12);
    for(const item of invoice.lines??[]) {
      const rateTag=item.gstRatePct!=null?` [GST ${item.gstRatePct}%]`:'';
      line(`${item.label}${rateTag}  ${amountINR(item.amount)}`);
    }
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
