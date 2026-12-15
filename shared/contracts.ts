import type { Row } from './commerce-shared';
import type { LeadStatus } from './crm-constants';
import type { SiteConfig } from './site-config-shared';
import type { Layout, Position } from './space-shared';
import type { Visual } from './visuals';

export type CrossSellProduct = {
  key: string;
  title: string;
  category?: string;
  priceInr: number | null;
  imageSrc?: string;
  imageAlt?: string;
};

export type BulkPricingScope =
  | 'all_products'
  | 'products_by_category'
  | 'selected_products'
  | 'all_services'
  | 'services_by_group'
  | 'warehouse_positions'
  | 'warehouse_addons';

export type BulkPricingOperation = 'percent_price' | 'flat_price' | 'set_gst' | 'clear_sale_price';
export type BulkPricingRounding = 'none' | 'nearest_1' | 'nearest_10' | 'end_99';

export type BulkPreviewRow = {
  kind: 'product' | 'service' | 'warehouse' | 'warehouse_addon';
  key: string;
  title: string;
  group: string;
  beforePrice: number | null;
  afterPrice: number | null;
  beforeSalePrice: number | null;
  afterSalePrice: number | null;
  beforeGst: number | null;
  afterGst: number | null;
  effectiveBeforeGst: number | null;
  effectiveAfterGst: number | null;
  deltaPrice: number;
  unitCount?: number;
  note?: string;
};

export type BulkPricingPreview = {
  scope: BulkPricingScope;
  operation: BulkPricingOperation;
  value: number | null;
  rounding: BulkPricingRounding;
  affectedCount: number;
  skippedCount: number;
  summary: string;
  warnings: string[];
  rows: BulkPreviewRow[];
};

export type BulkPricingBatchSummary = {
  batchId: string;
  actorEmail: string;
  scope: string;
  operation: string;
  summary: string;
  affectedCount: number;
  createdAt: string;
  rolledBack: boolean;
  rolledBackAt: string | null;
  rolledBackBy: string | null;
};

export type ControlCenterPermissions = {
  service: boolean;
  category: boolean;
  product: boolean;
  warehouse: boolean;
  settings: boolean;
  coupon: boolean;
  faq: boolean;
  testimonial: boolean;
  legal: boolean;
  media: boolean;
  audit: boolean;
  payment: boolean;
};

export type WarehouseControlFacility = {
  key: string;
  title: string;
  address: string;
  open: boolean;
  published: boolean;
  tax: number | null;
  effectiveTax: number;
  handling: number;
  inboundRate: number;
  skuRate: number;
  depositPercent: number | null;
  effectiveDepositPercent: number;
  minDays: number;
  maxDays: number;
  addons: { key: string; title: string; price: number }[];
  hasLayout: boolean;
  layoutPublished: boolean;
  revision: number;
  version: number;
  discount: number;
  rules: {
    seasonal: { label: string; start: string; end: string; multiplier: number }[];
    peakPeriods: { label: string; start: string; end: string; multiplier: number }[];
    zoneRules: { zone: string; multiplier: number; surcharge: number }[];
    typeRules: { type: string; daily: number | null; monthly: number | null; multiplier: number }[];
    sizePricing: { perSqFt: number; perCuFt: number };
    categoryFees: { category: string; fee: number }[];
    weightFee: number;
  };
  units: (Position & {
    liveStatus: string;
    storedQty: number;
  })[];
};

export type MediaOption = {
  key: string;
  title: string;
  alt: string;
  src: string;
};

export type AuditRow = {
  key: string;
  actor: string;
  action: string;
  target: string;
  reference: string;
  summary: string;
  changes: { field: string; before: unknown; after: unknown }[];
  createdAt: string;
};

export type ControlCenterGroup = {
  key: string;
  anchor: string;
  title: string;
  icon: string;
  description: string;
};

export type ControlCenterData = {
  permissions: ControlCenterPermissions;
  siteConfig: SiteConfig;
  bulkBatches: BulkPricingBatchSummary[];
  groups: ControlCenterGroup[];
  services: Row[];
  categories: Row[];
  products: Row[];
  warehouses: WarehouseControlFacility[];
  website: Record<string, any>;
  coupons: Row[];
  faqs: Row[];
  testimonials: Row[];
  legal: Row[];
  audits: AuditRow[];
  media: MediaOption[];
};

export type EnquiryChallenge =
  | { mode: 'turnstile'; siteKey: string; action: string }
  | { mode: 'local'; prompt: string; token: string }
  | { mode: 'unavailable' };

export type PublicTrackMilestone = {
  id: string;
  label: string;
  done: boolean;
  active: boolean;
  detail: string;
};

export type PublicTrackResult = {
  type: 'booking' | 'order';
  reference: string;
  status: string;
  verifiedPayment: boolean;
  maskedCustomer: { name: string; contact: string };
  facilityName: string | null;
  facilityCity: string | null;
  positionCodes: string[];
  dates: { start?: string; end?: string; appointmentDate?: string; time?: string } | null;
  carrier: string | null;
  trackingCode: string | null;
  milestones: PublicTrackMilestone[];
  summaryAmountInr: number | null;
  receiptDownloadUrl: string | null;
};

export type SpaceQuoteSize = {
  count: number;
  space: number;
  weight: number;
  totalSqFt: number;
  totalCuFt: number;
  byType: Record<string, number>;
  sufficient: boolean;
};

export type SpaceQuoteResult = {
  lines: { label: string; amount: number; tax: number }[];
  baseAmount: number;
  addonAmount: number;
  surchargeAmount: number;
  storageTypes: Position['type'][];
  subtotal: number;
  discount: number;
  tax: number;
  effectiveTaxRatePct: number;
  effectiveTaxRateBps: number;
  sacCode: string;
  total: number;
  amount: number;
  days: number;
  months: number;
  monthly: boolean;
  deposit: number;
  depositPercent: number;
  size: SpaceQuoteSize;
  units: Position[];
  token: string;
};

export type SpaceEditorData = {
  facility: { key: string; title: any };
  draft: Layout;
  published: Layout | null;
  revision: number;
  version: number;
  versions: { version: number; actorId: string | null; createdAt: string }[];
  media: { key: string; title: any; visual: Visual; published: any }[];
};

export type AdminWarehousePricingData = {
  facility: {
    key: string;
    title: any;
    tax: number | null;
    effectiveTax: number;
    handling: any;
    inboundRate: any;
    skuRate: any;
    depositPercent: number | null;
    effectiveDepositPercent: number;
    minDays: any;
    maxDays: any;
    addons: any[];
  };
  globalTaxPct: number;
  globalDepositPercent: number;
  standardAddons: { key: string; title: string; price: number }[];
  draft: Layout;
  published: Layout | null;
  revision: number;
  version: number;
  coupons: { key: string; type: any; value: any; minimum: any; expires: any; published: any }[];
};

export type AdminOverviewSeriesPoint = { date: string; value: number };

export type AdminOverviewData = {
  visible: (string | null)[];
  range: { start: string; end: string };
  revenue: number;
  revenueChange: number | null;
  revenueSeries: AdminOverviewSeriesPoint[];
  customerCount: number;
  newCustomers: number;
  returning: number;
  customerAvatars: { name: string; avatar?: Visual }[];
  capacity: {
    label: string;
    used: number;
    capacity: number;
    available: number;
    image?: Visual;
  }[];
  latestBookings: {
    key: string;
    status: any;
    date: string;
    facility: any;
    name: string;
    avatar?: Visual;
    href: string;
  }[];
  products: {
    key: string;
    title: any;
    image?: Visual;
    sold: number;
    views: number;
    orders: number;
    stock: any;
    price: string;
  }[];
  services: {
    key: string;
    title: any;
    image?: Visual;
    views: number;
    leads: number;
    bookings: number;
  }[];
  activities: {
    key: string;
    label: string;
    detail: string;
    time: string;
    type: string;
    href?: string;
  }[];
  fulfillment: {
    packed: number;
    dispatched: number;
    services: number;
    image: Visual;
  };
  assistant: {
    conversations: number;
    image: Visual;
  };
  bookings: {
    pending: number;
    confirmed: number;
    active: number;
    timeline: { key: string; date: any; time: any; title: any; status: any }[];
  };
  funnel: [string, number][];
  charts: {
    visitors: AdminOverviewSeriesPoint[];
    leads: AdminOverviewSeriesPoint[];
    bookings: AdminOverviewSeriesPoint[];
    orders: AdminOverviewSeriesPoint[];
    productViews: AdminOverviewSeriesPoint[];
    productSales: AdminOverviewSeriesPoint[];
    assistant: AdminOverviewSeriesPoint[];
  };
  image: Visual;
  capacityImageOverride: boolean;
};

export type CrmOverviewRow = {
  id: string;
  userId: string | null;
  name: string;
  company: string;
  email: string;
  phone: string;
  whatsapp: string;
  gst: string;
  city: string;
  state: string;
  service: string;
  leadStatus: LeadStatus;
  customerType: string;
  assignedTo: string;
  submissionDate: string;
  lastContactDate: string;
  followUpAt: string;
  archived: boolean;
  leadReference: string;
};

export type CrmStaffMember = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export type CrmOverviewData = {
  metrics: {
    totalCustomers: number;
    newLeads: number;
    contactedLeads: number;
    qualifiedLeads: number;
    convertedCustomers: number;
    followUpsDue: number;
    conversionRate: number;
    mostRequestedServices: [string, number][];
  };
  rows: CrmOverviewRow[];
  staff: CrmStaffMember[];
};

export type CrmDetailData = {
  customer: Record<string, any> & {
    id: string;
    userId: string | null;
    name: string;
    company: string | null;
    email: string;
    phone: string;
    whatsapp: string | null;
    gst: string | null;
    leadStatus: string;
    customerType: string;
    source?: string | null;
    assignedTo: string | null;
    followUpAt: Date | string | null;
    lastContactAt: Date | string | null;
    archived: boolean;
    createdAt: Date | string;
    updatedAt: Date | string;
    addresses: Record<string, any>[];
    interests: Record<string, any>[];
    leads: Record<string, any>[];
    consents: Record<string, any>[];
    activities: Record<string, any>[];
    notes: Record<string, any>[];
  };
  user: {
    id: string;
    name: string;
    email: string | null;
    role: string;
    createdAt: Date | string;
  } | null;
  bookings: Row[];
  orders: Row[];
  payments: Row[];
  conversations: Row[];
  documents: Row[];
};
