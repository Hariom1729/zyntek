export const WORKSPACE_ROLES=['SELLER_OWNER','SELLER_OPS','SELLER_FINANCE'] as const;
export type WorkspaceRole=(typeof WORKSPACE_ROLES)[number];

export const WORKSPACE_ROLE_LABEL:Record<WorkspaceRole,string>={
  SELLER_OWNER:'Seller Owner',
  SELLER_OPS:'Seller Operations',
  SELLER_FINANCE:'Seller Finance',
};

export const WORKSPACE_PERMISSIONS=[
  'workspace:read',
  'team:manage',
  'bookings:read',
  'bookings:write',
  'inventory:read',
  'inventory:write',
  'pickups:write',
  'discrepancies:write',
  'billing:read',
  'billing:pay',
  'notifications:manage',
  'integrations:manage',
  'assistant:briefing',
] as const;
export type WorkspacePermission=(typeof WORKSPACE_PERMISSIONS)[number];

export const ROLE_PERMISSION_MATRIX:Record<WorkspaceRole,readonly WorkspacePermission[]>={
  SELLER_OWNER:[
    'workspace:read',
    'team:manage',
    'bookings:read',
    'bookings:write',
    'inventory:read',
    'inventory:write',
    'pickups:write',
    'discrepancies:write',
    'billing:read',
    'billing:pay',
    'notifications:manage',
    'integrations:manage',
    'assistant:briefing',
  ],
  SELLER_OPS:[
    'workspace:read',
    'bookings:read',
    'bookings:write',
    'inventory:read',
    'inventory:write',
    'pickups:write',
    'discrepancies:write',
    'assistant:briefing',
  ],
  SELLER_FINANCE:[
    'workspace:read',
    'bookings:read',
    'billing:read',
    'billing:pay',
    'assistant:briefing',
  ],
};

export function hasWorkspacePermission(role:string|undefined,perm:WorkspacePermission):boolean {
  if(!role)return false;
  const list=ROLE_PERMISSION_MATRIX[role as WorkspaceRole];
  return Array.isArray(list)?list.includes(perm):false;
}

export const STORAGE_BILLING_BASES=['RESERVED','OCCUPIED'] as const;
export type StorageBillingBasis=(typeof STORAGE_BILLING_BASES)[number];

export const PARTIAL_DAY_RULES=['CEIL_FULL_DAY','PRORATA_HALF_DAY'] as const;
export type PartialDayRule=(typeof PARTIAL_DAY_RULES)[number];

export const OPS_TASK_CATEGORIES=[
  'UPCOMING_ARRIVAL',
  'DISCREPANCY',
  'OVERDUE_PICKUP',
  'EXPIRING_BOOKING',
  'PAYMENT_RECONCILIATION',
  'OWNERSHIP_RECONCILIATION',
] as const;
export type OpsTaskCategory=(typeof OPS_TASK_CATEGORIES)[number];

export const OPS_TASK_STATUSES=['OPEN','ACKNOWLEDGED','IN_PROGRESS','RESOLVED'] as const;
export type OpsTaskStatus=(typeof OPS_TASK_STATUSES)[number];

export const NOTIFICATION_EVENTS=[
  'goods_received',
  'discrepancy_opened',
  'booking_expiring',
  'pickup_confirmed',
  'invoice_issued',
] as const;
export type NotificationEventKey=(typeof NOTIFICATION_EVENTS)[number];

export const WEBHOOK_EVENTS=[
  'goods.received',
  'stock.released',
  'invoice.issued',
] as const;
export type WebhookEventType=(typeof WEBHOOK_EVENTS)[number];

export const API_KEY_SCOPES=[
  'bookings:read',
  'inventory:read',
  'inventory:write',
  'receipts:read',
  'billing:read',
  'webhooks:manage',
] as const;

export function formatPaiseINR(paise:number):string {
  return new Intl.NumberFormat('en-IN',{
    style:'currency',
    currency:'INR',
    minimumFractionDigits:2,
    maximumFractionDigits:2,
  }).format((Number.isFinite(paise)?paise:0)/100);
}

/**
 * Pure deterministic calculation of billable days between two ISO timestamps/dates in a facility timezone.
 * - Full calendar dates (`YYYY-MM-DD`): `end - start` days (end date excluded, minimum 1).
 * - Datetime strings: converts to facility timezone or UTC ms and applies `partialDayRule` (`CEIL_FULL_DAY` rounds up partial days).
 */
export function computeBillableDays(
  startInput:string,
  endInput:string,
  _timezone='Asia/Kolkata',
  partialDayRule:PartialDayRule='CEIL_FULL_DAY',
):number {
  if(/^\d{4}-\d{2}-\d{2}$/.test(startInput)&&/^\d{4}-\d{2}-\d{2}$/.test(endInput)){
    const diff=Math.round((Date.parse(endInput+'T00:00:00Z')-Date.parse(startInput+'T00:00:00Z'))/86400_000);
    return Math.max(1,diff);
  }
  const s=Date.parse(startInput);
  const e=Date.parse(endInput);
  if(!Number.isFinite(s)||!Number.isFinite(e)||e<=s)return 1;
  const exactDays=(e-s)/86400_000;
  if(partialDayRule==='PRORATA_HALF_DAY'){
    return Math.max(0.5,Math.ceil(exactDays*2)/2);
  }
  return Math.max(1,Math.ceil(exactDays));
}

export interface StorageChargeInput {
  billingBasis:StorageBillingBasis;
  reservedUnits:number;
  occupiedUnits:number;
  days:number;
  unitRatePaise:number;
  includedUnitDays?:number;
  taxRatePercent?:number;
  feesPaise?:number;
  prepaidCreditPaise?:number;
}

export interface StorageChargeBreakdown {
  billingBasis:StorageBillingBasis;
  chargeableUnitDays:number;
  billableOverIncludedUnitDays:number;
  storageSubtotalPaise:number;
  feesPaise:number;
  taxPaise:number;
  grossTotalPaise:number;
  prepaidCreditPaise:number;
  balanceDuePaise:number;
}

/**
 * Computes integer-paise storage charge under explicit RESERVED vs OCCUPIED capacity policy.
 * Example: ₹10/pallet/day (1000 paise), 2 days, 10 reserved, 8 occupied:
 * - RESERVED: 10 * 2 * 1000 = 20000 paise (₹200) -> with ₹100 prepaid => ₹100 due
 * - OCCUPIED:  8 * 2 * 1000 = 16000 paise (₹160) -> with ₹100 prepaid => ₹60 due
 */
export function computeStorageCharge(input:StorageChargeInput):StorageChargeBreakdown {
  const basisUnits=input.billingBasis==='OCCUPIED'
    ?Math.max(0,input.occupiedUnits)
    :Math.max(0,input.reservedUnits);
  const rawUnitDays=Math.round(basisUnits*Math.max(0,input.days));
  const included=Math.max(0,Math.floor(input.includedUnitDays??0));
  const billable=Math.max(0,rawUnitDays-included);
  const storageSubtotalPaise=Math.round(billable*Math.max(0,Math.round(input.unitRatePaise)));
  const feesPaise=Math.max(0,Math.round(input.feesPaise??0));
  const taxRate=Math.max(0,Number(input.taxRatePercent??0));
  const taxPaise=Math.round(((storageSubtotalPaise+feesPaise)*taxRate)/100);
  const grossTotalPaise=storageSubtotalPaise+feesPaise+taxPaise;
  const prepaid=Math.max(0,Math.round(input.prepaidCreditPaise??0));
  const balanceDuePaise=Math.max(0,grossTotalPaise-prepaid);
  return {
    billingBasis:input.billingBasis,
    chargeableUnitDays:rawUnitDays,
    billableOverIncludedUnitDays:billable,
    storageSubtotalPaise,
    feesPaise,
    taxPaise,
    grossTotalPaise,
    prepaidCreditPaise:prepaid,
    balanceDuePaise,
  };
}

export type BillingPeriodPreviewLine={
  sourceEventKey:string;
  bookingKey?:string;
  warehouse?:string;
  metric:string;
  quantity:number;
  unit:string;
  dates:string;
  unitRatePaise:number;
  amountPaise:number;
  billingBasis:string;
  description:string;
};
