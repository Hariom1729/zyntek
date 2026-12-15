import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {Problem} from '@backend/auth/auth';
import {amountINR} from './commerce';
import {db} from '@backend/db/db';
import {maskBankAccountLast4} from '@shared/marketplace-payouts-shared';
import {decryptSellerProfile} from '@backend/db/pii';
import {computeGstBreakdown} from './receipt-pdf';
import {getSiteConfig} from '@backend/admin/site-config';

if(typeof window!=='undefined') {
  throw new Error('backend/commerce/payout-statement-pdf.ts is strictly server-only and must never be imported in client code.');
}

const formatInrPdf=(paise:number)=>amountINR(paise).replace('₹','INR ');

export async function generatePayoutStatementPdf(
  batchId:string,
):Promise<{pdf:Uint8Array;batchNumber:string;sellerUserId:string}> {
  const [batch,siteConfig]=await Promise.all([
    db.sellerPayoutBatch.findUnique({
      where:{id:batchId},
      include:{
        seller:{select:{id:true,name:true,email:true}},
        entries:{orderBy:{createdAt:'asc'}},
      },
    }),
    getSiteConfig(),
  ]);
  if(!batch)throw new Problem('Settlement batch not found.',404);

  const rawProfile=await db.sellerProfile.findUnique({where:{userId:batch.sellerUserId}});
  const profile=rawProfile?decryptSellerProfile(rawProfile):null;

  const merchantGst=siteConfig.tax.merchantGstin;
  const sellerGst=profile?.gstin??undefined;
  const gst=computeGstBreakdown(
    batch.commissionGstPaise,
    merchantGst,
    sellerGst,
    siteConfig.marketplace.commissionGstPct,
    siteConfig.tax.defaultServiceSacCode||'998599',
  );

  const doc=await PDFDocument.create();
  const page=doc.addPage([595,842]);
  const font=await doc.embedFont(StandardFonts.Helvetica);
  const bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const ink=rgb(0.11,0.12,0.14);
  const muted=rgb(0.38,0.41,0.45);
  const gold=rgb(0.77,0.63,0.35);

  let y=792;
  const text=(v:string,x:number,size=10,isBold=false,color=ink)=>{
    page.drawText(String(v).slice(0,95),{x,y,size,font:isBold?bold:font,color});
  };

  text('ZYNTEK MARKETPLACE SETTLEMENT & COMMISSION TAX INVOICE',48,14,true);
  y-=16;
  text(`${siteConfig.tax.merchantLegalName} · GSTIN: ${merchantGst} · SAC: ${gst.sacCode}`,48,9.5,false,muted);
  y-=10;
  page.drawLine({start:{x:48,y},end:{x:547,y},thickness:1,color:gold});
  y-=20;

  text(`Batch Number: ${batch.batchNumber}`,48,11,true);
  text(`Status: ${batch.status}`,360,11,true);
  y-=15;
  text(`Seller: ${profile?.businessName||batch.seller.name}`,48,10,false);
  text(`Rail: ${batch.payoutRail}`,360,10,false);
  y-=14;
  text(`Seller GSTIN: ${sellerGst||'Unregistered / Composition'}`,48,9.5,false,muted);
  text(`UTR / Ref: ${batch.utrNumber||batch.razorpayTransferId||'Pending'}`,360,9.5,false,muted);
  y-=14;
  const bankLabel=profile?.bankAccountLast4
    ?`${profile.bankName||'Bank'} (${maskBankAccountLast4(profile.bankAccountLast4)})`
    :'On File';
  text(`Settlement Account: ${bankLabel}`,48,9.5,false,muted);
  text(`Settled On: ${(batch.settledAt??batch.createdAt).toISOString().slice(0,10)}`,360,9.5,false,muted);
  y-=22;

  text('Itemized Order Splits & Adjustments',48,11,true);
  y-=14;
  text('Order / Type',48,9,true,muted);
  text('Gross',255,9,true,muted);
  text('Comm + GST',335,9,true,muted);
  text('TCS',425,9,true,muted);
  text('Net',485,9,true,muted);
  y-=8;
  page.drawLine({start:{x:48,y},end:{x:547,y},thickness:0.6,color:muted});
  y-=14;

  for(const item of batch.entries.slice(0,22)) {
    const label=`${item.orderNumber||'ADJ'} (${item.entryType==='CLAWBACK_ADJUSTMENT'?'Clawback':'Sale'})`;
    text(label,48,9);
    text(formatInrPdf(item.grossPaise),255,9);
    text(formatInrPdf(item.commissionPaise+item.commissionGstPaise),335,9);
    text(formatInrPdf(item.tcsPaise),425,9);
    text(formatInrPdf(item.netPaise),485,9,true);
    y-=14;
    if(y<180)break;
  }

  y-=8;
  page.drawLine({start:{x:48,y},end:{x:547,y},thickness:0.8,color:ink});
  y-=18;

  text('Financial & Tax Summary',48,11,true);
  y-=16;
  text(`Total Gross Seller Sales: ${formatInrPdf(batch.grossPaise)}`,48,10);
  y-=14;
  text(`Less Platform Commission: -${formatInrPdf(batch.commissionPaise)}`,48,10);
  y-=14;
  if(gst.mode==='IGST') {
    text(`Less IGST on Commission (${gst.rate}% · State ${gst.merchantState} -> ${gst.customerState}): -${formatInrPdf(gst.igst)}`,48,10);
  } else {
    text(`Less CGST (${gst.halfRate}%) + SGST (${gst.halfRate}%) on Commission: -${formatInrPdf(gst.cgst)} / -${formatInrPdf(gst.sgst)}`,48,10);
  }
  y-=14;
  text(`Less Sec. 52 TCS Deduction: -${formatInrPdf(batch.tcsPaise)}`,48,10);
  y-=14;
  if(batch.adjustmentsPaise!==0) {
    text(`Clawback / Refund Adjustments: ${formatInrPdf(batch.adjustmentsPaise)}`,48,10);
    y-=14;
  }
  y-=4;
  text(`NET SETTLED PAYOUT: ${formatInrPdf(batch.netPayoutPaise)}`,48,12,true);

  const pdf=await doc.save();
  return {pdf,batchNumber:batch.batchNumber,sellerUserId:batch.sellerUserId};
}
