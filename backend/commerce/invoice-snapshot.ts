import type {RecordData,Row} from '@backend/db/db';
import {extractStateCodeFromGstin,type SiteConfig} from '@shared/site-config-shared';

export type FrozenInvoiceLine={
  label:string;
  sku?:string;
  quantity?:number;
  unitPricePaise?:number;
  amount:number;
  gstRatePct:number;
  gstRateBps:number;
  gstPaise:number;
  sacOrHsnCode:string;
};

export type FrozenTaxSummary={
  mode:'CGST_SGST'|'IGST';
  effectiveRatePct:number;
  effectiveRateBps:number;
  halfRatePct:number;
  cgstPaise:number;
  sgstPaise:number;
  igstPaise:number;
  totalTaxPaise:number;
  merchantState:string;
  customerState:string;
  sacOrHsnCode:string;
};

export type InvoiceSnapshotV1={
  schemaVersion:1;
  number?:string;
  receipt:string;
  reference:string;
  kind:'order'|'booking'|'saas';
  issuedAt:string;
  currency:'INR';
  lines:FrozenInvoiceLine[];
  subtotal:number;
  discount:number;
  tax:number;
  shipping?:number;
  handling?:number;
  deposit?:number;
  total:number;
  paidPaise:number;
  effectiveTaxRatePct:number;
  effectiveTaxRateBps:number;
  sacOrHsnCode:string;
  taxSummary:FrozenTaxSummary;
  facilityName?:string;
  positionCodes?:string[];
  start?:string;
  end?:string;
  razorpayPaymentId?:string;
  merchant:string;
  merchantLegalName:string;
  merchantAddress:string;
  merchantGST:string;
  customer?:string;
  customerGST?:string;
  billingAddress?:string;
};

export function buildFrozenInvoiceSnapshot(params:{
  kind:'order'|'booking'|'saas';
  record:Row;
  receiptNumber:string;
  issuedAt:string;
  paidPaise:number;
  razorpayPaymentId?:string;
  siteConfig:SiteConfig;
  sellerWebsite?:RecordData|null;
}):InvoiceSnapshotV1 {
  const {kind,record,receiptNumber,issuedAt,paidPaise,razorpayPaymentId,siteConfig,sellerWebsite}=params;
  const sacOrHsnCode=kind==='booking'
    ?siteConfig.tax.defaultWarehouseSacCode
    :kind==='saas'
      ?siteConfig.tax.defaultServiceSacCode
      :(Array.isArray(record.items)&&(record.items as RecordData[]).every(i=>i.service)
        ?siteConfig.tax.defaultServiceSacCode
        :siteConfig.tax.defaultProductHsnCode);

  const merchantGST=String(sellerWebsite?.gst||siteConfig.tax.merchantGstin||'20AAICZ9412K1Z5').trim();
  const merchantState=extractStateCodeFromGstin(merchantGST,siteConfig.tax.merchantStateCode||'20');
  const customerGST=typeof record.gst==='string'&&record.gst.trim()?record.gst.trim():undefined;
  const customerState=customerGST?extractStateCodeFromGstin(customerGST,merchantState):merchantState;
  const isInterState=Boolean(customerGST&&customerState!==merchantState);

  const subtotal=Math.max(0,Math.round(Number(record.subtotal??0)));
  const discount=Math.max(0,Math.round(Number(record.discount??0)));
  const shipping=record.shipping!=null?Math.max(0,Math.round(Number(record.shipping))):undefined;
  const handling=record.handling!=null?Math.max(0,Math.round(Number(record.handling))):undefined;
  const rawDeposit=record.depositBalance!=null?record.depositBalance:typeof record.deposit==='number'?record.deposit:undefined;
  const deposit=rawDeposit!=null?Math.max(0,Math.round(Number(rawDeposit))):undefined;
  const tax=Math.max(0,Math.round(Number(record.tax??0)));
  const total=Math.max(0,Math.round(Number(record.total??paidPaise)));

  // Build frozen line breakdown with per-line GST %
  const rawLines=Array.isArray(record.lines)?(record.lines as RecordData[]):[];
  const rawItems=Array.isArray(record.items)?(record.items as RecordData[]):[];
  const defaultScopeRate=kind==='booking'
    ?siteConfig.tax.defaultWarehouseGstPct
    :kind==='saas'
      ?siteConfig.tax.defaultSaasGstPct
      :siteConfig.tax.defaultProductGstPct;

  const lines:FrozenInvoiceLine[]=rawItems.length
    ?rawItems.map(item=>{
      const ratePct=item.tax!=null&&Number.isFinite(Number(item.tax))?Number(item.tax):defaultScopeRate;
      const amount=Math.max(0,Math.round(Number(item.amount??0)));
      const qty=Math.max(1,Math.round(Number(item.quantity??1)));
      const unitPricePaise=Math.max(0,Math.round(Number(item.unitPrice??Math.round(amount/qty))));
      const gstPaise=Math.round((amount*ratePct)/100);
      return {
        label:`${String(item.title??item.product??'Item')} × ${qty}`,
        sku:item.sku?String(item.sku):undefined,
        quantity:qty,
        unitPricePaise,
        amount,
        gstRatePct:ratePct,
        gstRateBps:Math.round(ratePct*100),
        gstPaise,
        sacOrHsnCode:item.service?siteConfig.tax.defaultServiceSacCode:siteConfig.tax.defaultProductHsnCode,
      };
    })
    :rawLines.map(line=>{
      const ratePct=line.tax!=null&&Number.isFinite(Number(line.tax))
        ?Number(line.tax)
        :(record.effectiveTaxRatePct!=null&&Number.isFinite(Number(record.effectiveTaxRatePct))
          ?Number(record.effectiveTaxRatePct)
          :defaultScopeRate);
      const amount=Math.max(0,Math.round(Number(line.amount??0)));
      return {
        label:String(line.label??'Charge'),
        amount,
        gstRatePct:ratePct,
        gstRateBps:Math.round(ratePct*100),
        gstPaise:Math.round((amount*ratePct)/100),
        sacOrHsnCode,
      };
    });

  // Compute accurate weighted/effective GST rate from frozen lines & taxable base
  const taxableBase=Math.max(0,subtotal-discount+(shipping??0));
  let effectiveRatePct:number;
  if(record.effectiveTaxRatePct!=null&&Number.isFinite(Number(record.effectiveTaxRatePct))) {
    effectiveRatePct=Number(Number(record.effectiveTaxRatePct).toFixed(2));
  } else if(lines.length>0&&lines.every(l=>l.gstRatePct===lines[0].gstRatePct)) {
    effectiveRatePct=lines[0].gstRatePct;
  } else if(taxableBase>0) {
    effectiveRatePct=Number(((tax/taxableBase)*100).toFixed(2));
  } else {
    effectiveRatePct=0;
  }

  const cgstPaise=isInterState?0:Math.floor(tax/2);
  const sgstPaise=isInterState?0:tax-cgstPaise;
  const igstPaise=isInterState?tax:0;

  return {
    schemaVersion:1,
    number:record.mapped||kind==='saas'?receiptNumber.replace(/^ZR-/,'ZI-'):undefined,
    receipt:receiptNumber,
    reference:String(record.key??''),
    kind,
    issuedAt,
    currency:'INR',
    lines,
    subtotal,
    discount,
    tax,
    ...(shipping!==undefined?{shipping}:{}),
    ...(handling!==undefined?{handling}:{}),
    ...(deposit!==undefined?{deposit}:{}),
    total,
    paidPaise:Math.max(0,Math.round(paidPaise)),
    effectiveTaxRatePct:effectiveRatePct,
    effectiveTaxRateBps:Math.round(effectiveRatePct*100),
    sacOrHsnCode,
    taxSummary:{
      mode:isInterState?'IGST':'CGST_SGST',
      effectiveRatePct,
      effectiveRateBps:Math.round(effectiveRatePct*100),
      halfRatePct:Number((effectiveRatePct/2).toFixed(2)),
      cgstPaise,
      sgstPaise,
      igstPaise,
      totalTaxPaise:tax,
      merchantState,
      customerState,
      sacOrHsnCode,
    },
    ...(record.facilityName?{facilityName:String(record.facilityName)}:{}),
    ...(Array.isArray(record.positionCodes)?{positionCodes:record.positionCodes.map(String)}:{}),
    ...(record.start?{start:String(record.start)}:{}),
    ...(record.end?{end:String(record.end)}:{}),
    ...(razorpayPaymentId?{razorpayPaymentId}:{}),
    merchant:String(sellerWebsite?.brand||'ZYNTEK'),
    merchantLegalName:siteConfig.tax.merchantLegalName,
    merchantAddress:String(sellerWebsite?.address||siteConfig.tax.merchantAddress),
    merchantGST,
    ...(record.company?{customer:String(record.company)}:record.name?{customer:String(record.name)}:{}),
    ...(customerGST?{customerGST}:{}),
    ...(record.billingAddress?{billingAddress:String(record.billingAddress)}:typeof record.address==='string'?{billingAddress:record.address}:{}),
  };
}
