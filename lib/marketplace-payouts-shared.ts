export const IFSC_REGEX=/^[A-Z]{4}0[A-Z0-9]{6}$/;
export const BANK_ACCOUNT_REGEX=/^\d{9,18}$/;
export const RAZORPAY_ACCOUNT_REGEX=/^acc_[A-Za-z0-9]{8,30}$/;

export type PayoutRailMode='MANUAL_LEDGER'|'RAZORPAY_ROUTE';
export type PayoutRailType='MANUAL_UTR'|'RAZORPAY_ROUTE';
export type LedgerStatus='PENDING_HOLD'|'ELIGIBLE'|'PROCESSING'|'SETTLED'|'REVERSED';
export type LedgerEntryType='ORDER_CREDIT'|'CLAWBACK_ADJUSTMENT';

export type MarketplaceCommissionConfig={
  defaultCommissionPct:number;
  commissionGstPct:number;
  tcsEnabled:boolean;
  tcsPct:number;
  returnHoldDays:number;
  payoutRailMode:PayoutRailMode;
  categoryCommissionOverrides:Record<string,number>;
};

export type SellerItemSplit={
  sellerUserId:string|null;
  grossPaise:number;
  commissionRateBps:number;
  commissionPaise:number;
  commissionGstPaise:number;
  tcsPaise:number;
  sellerNetPaise:number;
};

export type SellerBankProfileDto={
  bankAccountHolder:string|null;
  bankAccountMasked:string|null;
  bankAccountLast4:string|null;
  bankIfsc:string|null;
  bankName:string|null;
  hasBankDetails:boolean;
  hasRazorpayAccount:boolean;
  razorpayAccountIdMasked:string|null;
  commissionOverrideBps:number|null;
  payoutsEnabled:boolean;
};

export type SellerPayoutSummaryDto={
  grossSalesPaise:number;
  commissionAndTaxesPaise:number;
  onHoldEscrowPaise:number;
  eligiblePaise:number;
  processingPaise:number;
  settledPaise:number;
  clawbackOpenPaise:number;
};

export type SellerPayoutLedgerDto={
  id:string;
  entryType:LedgerEntryType|string;
  orderId:string|null;
  orderNumber:string|null;
  productTitle?:string|null;
  batchId:string|null;
  grossPaise:number;
  commissionRateBps:number;
  commissionPaise:number;
  commissionGstPaise:number;
  tcsPaise:number;
  netPaise:number;
  status:LedgerStatus|string;
  holdDays:number;
  eligibleAt:string|null;
  settledAt:string|null;
  reversedAt:string|null;
  reversalReason:string|null;
  payoutRail:PayoutRailType|string;
  utrNumber:string|null;
  razorpayTransferId:string|null;
  createdAt:string;
};

export type SellerPayoutBatchDto={
  id:string;
  batchNumber:string;
  sellerUserId:string;
  businessName?:string;
  status:string;
  payoutRail:string;
  grossPaise:number;
  commissionPaise:number;
  commissionGstPaise:number;
  tcsPaise:number;
  adjustmentsPaise:number;
  netPayoutPaise:number;
  utrNumber:string|null;
  razorpayTransferId:string|null;
  notes:string|null;
  settledAt:string|null;
  createdAt:string;
  entryCount:number;
};

export type AdminSellerPayoutRowDto={
  sellerUserId:string;
  businessName:string;
  email:string;
  verificationStatus:string;
  effectiveCommissionBps:number;
  commissionOverrideBps:number|null;
  payoutsEnabled:boolean;
  bankAccountHolder:string|null;
  bankAccountMasked:string|null;
  bankIfsc:string|null;
  bankName:string|null;
  hasBankDetails:boolean;
  hasRazorpayAccount:boolean;
  razorpayAccountIdMasked:string|null;
  pendingHoldPaise:number;
  eligibleNetPaise:number;
  eligibleCount:number;
  eligibleLedgerIds:string[];
  settledTotalPaise:number;
  commissionEarnedPaise:number;
};

/**
 * Precedence:
 * 1. Admin-owned products (`sellerUserId == null`) => 0 bps (100% Admin revenue).
 * 2. `SellerProfile.commissionOverrideBps != null` => seller override (0..10000 bps).
 * 3. Case-insensitive category match in `marketplaceConfig.categoryCommissionOverrides`.
 * 4. `marketplaceConfig.defaultCommissionPct`.
 */
export function resolveCommissionRateBps({
  sellerUserId,
  category,
  sellerOverrideBps,
  marketplaceConfig,
}:{
  sellerUserId:string|null|undefined;
  category?:string|null;
  sellerOverrideBps?:number|null;
  marketplaceConfig:Pick<MarketplaceCommissionConfig,'defaultCommissionPct'|'categoryCommissionOverrides'>;
}):number {
  if(!sellerUserId)return 0;
  if(sellerOverrideBps!=null&&Number.isFinite(Number(sellerOverrideBps))) {
    return Math.max(0,Math.min(10_000,Math.round(Number(sellerOverrideBps))));
  }
  const cleanCat=typeof category==='string'?category.trim().toLowerCase():'';
  if(cleanCat&&marketplaceConfig.categoryCommissionOverrides) {
    for(const [key,pct] of Object.entries(marketplaceConfig.categoryCommissionOverrides)) {
      if(key.trim().toLowerCase()===cleanCat&&Number.isFinite(Number(pct))) {
        return Math.max(0,Math.min(10_000,Math.round(Number(pct)*100)));
      }
    }
  }
  return Math.max(0,Math.min(10_000,Math.round(Number(marketplaceConfig.defaultCommissionPct||0)*100)));
}

/**
 * Integer-paise seller split calculation. Zero floating-point drift.
 */
export function computeSellerItemSplit({
  sellerUserId,
  grossPaise,
  commissionRateBps,
  commissionGstPct,
  tcsEnabled,
  tcsPct,
}:{
  sellerUserId:string|null|undefined;
  grossPaise:number;
  commissionRateBps:number;
  commissionGstPct:number;
  tcsEnabled:boolean;
  tcsPct:number;
}):SellerItemSplit {
  const safeGross=Math.max(0,Math.round(Number(grossPaise)||0));
  if(!sellerUserId||safeGross<=0) {
    return {
      sellerUserId:null,
      grossPaise:safeGross,
      commissionRateBps:0,
      commissionPaise:0,
      commissionGstPaise:0,
      tcsPaise:0,
      sellerNetPaise:0,
    };
  }
  const safeBps=Math.max(0,Math.min(10_000,Math.round(Number(commissionRateBps)||0)));
  const safeGstPct=Math.max(0,Math.min(100,Number(commissionGstPct)||0));
  const safeTcsPct=Math.max(0,Math.min(100,Number(tcsPct)||0));

  const commissionPaise=Math.round((safeGross*safeBps)/10_000);
  const commissionGstPaise=Math.round((commissionPaise*safeGstPct)/100);
  const tcsPaise=tcsEnabled?Math.round((safeGross*safeTcsPct)/100):0;
  const sellerNetPaise=Math.max(0,safeGross-commissionPaise-commissionGstPaise-tcsPaise);

  return {
    sellerUserId,
    grossPaise:safeGross,
    commissionRateBps:safeBps,
    commissionPaise,
    commissionGstPaise,
    tcsPaise,
    sellerNetPaise,
  };
}

export function maskBankAccountLast4(last4OrPlain:string|null|undefined):string|null {
  const clean=typeof last4OrPlain==='string'?last4OrPlain.trim():'';
  if(!clean)return null;
  const tail=clean.slice(-4);
  return tail?`XXXX${tail}`:null;
}

export function maskRazorpayAccountId(raw:string|null|undefined):string|null {
  const clean=typeof raw==='string'?raw.trim():'';
  if(!clean)return null;
  const tail=clean.slice(-4);
  return clean.startsWith('acc_')?`acc_****${tail}`:`****${tail}`;
}
