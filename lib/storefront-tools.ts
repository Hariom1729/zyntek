import {CASE_STUDY_MEDIA} from './media-manifest';

export type StorefrontHub = {
  id: string;
  key?: string;
  name: string;
  city: string;
  state: string;
  x: number;
  y: number;
  prefixes: string[];
  cutoffTime: string;
  marketplaces: string[];
  defaultOpenBays: number;
  mapped: boolean;
  bookingHref: string;
  detailsHref: string;
};

export type PinReachResult = {
  valid: boolean;
  error?: string;
  pin: string;
  zoneLabel: string;
  metroTier: 'Metro Express' | 'Tier-1 Hub' | 'Regional Corridor';
  nearestHub: StorefrontHub;
  distanceTier: string;
  transitWindow: string;
  sameDayDispatch: boolean;
  storageAvailable: boolean;
  bookingHref: string;
};

export type PlatformId = 'Amazon' | 'Flipkart' | 'Meesho' | 'Myntra' | 'JioMart' | 'D2C Store';

export const STOREFRONT_PLATFORMS: readonly PlatformId[] = [
  'Amazon',
  'Flipkart',
  'Meesho',
  'Myntra',
  'JioMart',
  'D2C Store',
] as const;

export type FacilitySummary = {
  key: string;
  title: string;
  mapped?: boolean;
  address?: string;
  description?: string;
  openingHours?: string;
};

export const STOREFRONT_HUBS: readonly StorefrontHub[] = [
  {
    id: 'ranchi',
    name: 'Ranchi Fulfillment Hub',
    city: 'Ranchi',
    state: 'Jharkhand',
    x: 256,
    y: 196,
    prefixes: ['80', '81', '82', '83', '84', '85'],
    cutoffTime: '4:30 PM IST',
    marketplaces: ['Amazon FBA', 'Flipkart FBF', 'Meesho', 'D2C'],
    defaultOpenBays: 43,
    mapped: true,
    bookingHref: '/warehouse-booking',
    detailsHref: '/warehouses',
  },
  {
    id: 'delhi-ncr',
    name: 'Delhi NCR Fulfillment Center',
    city: 'Gurugram / NCR',
    state: 'Haryana',
    x: 148,
    y: 108,
    prefixes: ['10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '30', '31', '32', '33', '34'],
    cutoffTime: '5:00 PM IST',
    marketplaces: ['Amazon Easy Ship', 'Flipkart FBF', 'Myntra', 'D2C'],
    defaultOpenBays: 36,
    mapped: false,
    bookingHref: '/contact?service=Warehouse+Storage',
    detailsHref: '/warehouses',
  },
  {
    id: 'mumbai',
    name: 'Mumbai Bhiwandi Gateway',
    city: 'Mumbai',
    state: 'Maharashtra',
    x: 96,
    y: 254,
    prefixes: ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47', '48', '49'],
    cutoffTime: '5:30 PM IST',
    marketplaces: ['Amazon FBA', 'Flipkart FBF', 'Myntra', 'JioMart', 'D2C'],
    defaultOpenBays: 29,
    mapped: false,
    bookingHref: '/contact?service=Warehouse+Storage',
    detailsHref: '/warehouses',
  },
  {
    id: 'bengaluru',
    name: 'Bengaluru South Logistics Park',
    city: 'Bengaluru',
    state: 'Karnataka',
    x: 152,
    y: 356,
    prefixes: ['56', '57', '58', '59', '60', '61', '62', '63', '64', '67', '68', '69'],
    cutoffTime: '5:00 PM IST',
    marketplaces: ['Amazon FBA', 'Flipkart FBF', 'Meesho', 'Myntra', 'D2C'],
    defaultOpenBays: 34,
    mapped: false,
    bookingHref: '/contact?service=Warehouse+Storage',
    detailsHref: '/warehouses',
  },
  {
    id: 'hyderabad',
    name: 'Hyderabad Deccan Node',
    city: 'Hyderabad',
    state: 'Telangana',
    x: 174,
    y: 288,
    prefixes: ['50', '51', '52', '53'],
    cutoffTime: '4:30 PM IST',
    marketplaces: ['Amazon Easy Ship', 'Flipkart FBF', 'JioMart', 'D2C'],
    defaultOpenBays: 24,
    mapped: false,
    bookingHref: '/contact?service=Warehouse+Storage',
    detailsHref: '/warehouses',
  },
  {
    id: 'kolkata',
    name: 'Kolkata East Port Hub',
    city: 'Kolkata',
    state: 'West Bengal',
    x: 294,
    y: 212,
    prefixes: ['70', '71', '72', '73', '74', '75', '76', '77', '78', '79'],
    cutoffTime: '4:00 PM IST',
    marketplaces: ['Amazon FBA', 'Flipkart FBF', 'Meesho', 'D2C'],
    defaultOpenBays: 27,
    mapped: false,
    bookingHref: '/contact?service=Warehouse+Storage',
    detailsHref: '/warehouses',
  },
];

export function mergeNetworkHubs(
  facilities: FacilitySummary[] = [],
  customHubs?: readonly StorefrontHub[],
): StorefrontHub[] {
  const mappedFacilities = facilities.filter((f) => f.mapped !== false);
  const firstMapped = mappedFacilities[0] ?? facilities[0];
  const baseHubs = customHubs && customHubs.length ? customHubs : STOREFRONT_HUBS;

  return baseHubs.map((hub) => {
    const cityNeedle = hub.city.toLowerCase().split('/')[0].trim();
    const matched = facilities.find((f) => {
      const hay = `${f.key} ${f.title} ${f.address ?? ''}`.toLowerCase();
      return hay.includes(cityNeedle) || hay.includes(hub.id);
    });
    const target = matched ?? (hub.id === 'ranchi' ? firstMapped : undefined);
    if (!target) return hub;
    return {
      ...hub,
      key: target.key,
      name: target.title || hub.name,
      mapped: target.mapped ?? hub.mapped,
      cutoffTime: target.openingHours ? `${target.openingHours.split('-').pop()?.trim() || hub.cutoffTime}` : hub.cutoffTime,
      bookingHref: target.mapped ? `/warehouse-booking/${encodeURIComponent(target.key)}/map` : `/warehouse-booking?facility=${encodeURIComponent(target.key)}`,
      detailsHref: target.mapped ? `/warehouses/${encodeURIComponent(target.key)}` : '/warehouses',
    };
  });
}

const ZONE_LABELS: Record<string, string> = {
  '1': 'North India Zone 1 (Delhi / Haryana / Punjab)',
  '2': 'North-Central Zone 2 (UP / Uttarakhand)',
  '3': 'West Zone 3 (Rajasthan / Gujarat)',
  '4': 'West-Central Zone 4 (Maharashtra / MP / CG)',
  '5': 'South-Central Zone 5 (Telangana / Andhra / Karnataka)',
  '6': 'South Zone 6 (Tamil Nadu / Kerala)',
  '7': 'East Zone 7 (West Bengal / Odisha / North-East)',
  '8': 'East Corridor Zone 8 (Jharkhand / Bihar)',
};

const METRO_PREFIXES = new Set([
  '11', '12', '20', '38', '40', '41', '50', '56', '60', '70', '83',
]);

export function resolvePinCodeReach(
  rawPin: string,
  facilities: FacilitySummary[] = [],
  customHubs?: readonly StorefrontHub[],
): PinReachResult {
  const pin = rawPin.replace(/\D/g, '').slice(0, 6);
  const hubs = mergeNetworkHubs(facilities, customHubs);
  const defaultHub = hubs[0];

  if (!/^[1-8]\d{5}$/.test(pin)) {
    return {
      valid: false,
      error: rawPin.trim().length > 0
        ? 'Enter a valid 6-digit Indian PIN code (starting with 1–8).'
        : 'Enter a 6-digit Indian PIN code to check hub reach.',
      pin,
      zoneLabel: '',
      metroTier: 'Metro Express',
      nearestHub: defaultHub,
      distanceTier: '—',
      transitWindow: '—',
      sameDayDispatch: false,
      storageAvailable: false,
      bookingHref: defaultHub.bookingHref,
    };
  }

  const prefix2 = pin.slice(0, 2);
  const firstDigit = pin[0];
  const matchedHub =
    hubs.find((h) => h.prefixes.includes(prefix2)) ??
    ({
      '1': hubs.find((h) => h.id === 'delhi-ncr'),
      '2': hubs.find((h) => h.id === 'delhi-ncr'),
      '3': hubs.find((h) => h.id === 'mumbai'),
      '4': hubs.find((h) => h.id === 'mumbai'),
      '5': hubs.find((h) => h.id === 'hyderabad'),
      '6': hubs.find((h) => h.id === 'bengaluru'),
      '7': hubs.find((h) => h.id === 'kolkata'),
      '8': hubs.find((h) => h.id === 'ranchi'),
    }[firstDigit] ?? defaultHub);

  const isLocalCity =
    (matchedHub.id === 'ranchi' && prefix2 === '83') ||
    (matchedHub.id === 'delhi-ncr' && ['11', '12', '20'].includes(prefix2)) ||
    (matchedHub.id === 'mumbai' && ['40', '41'].includes(prefix2)) ||
    (matchedHub.id === 'bengaluru' && prefix2 === '56') ||
    (matchedHub.id === 'hyderabad' && prefix2 === '50') ||
    (matchedHub.id === 'kolkata' && prefix2 === '70');

  const isMetro = isLocalCity || METRO_PREFIXES.has(prefix2);
  const distanceTier = isLocalCity
    ? 'Same-City (< 35 km)'
    : isMetro
      ? 'Metro Express (< 250 km)'
      : 'Regional Line-Haul (250–650 km)';

  const transitWindow = isLocalCity
    ? 'Same-day / Next-day'
    : isMetro
      ? '1–2 business days'
      : '2–4 business days';

  const metroTier: PinReachResult['metroTier'] = isLocalCity
    ? 'Metro Express'
    : isMetro
      ? 'Tier-1 Hub'
      : 'Regional Corridor';

  return {
    valid: true,
    pin,
    zoneLabel: ZONE_LABELS[firstDigit] ?? 'Pan-India Service Network',
    metroTier,
    nearestHub: matchedHub,
    distanceTier,
    transitWindow,
    sameDayDispatch: true,
    storageAvailable: true,
    bookingHref: matchedHub.bookingHref,
  };
}

export type SavingsInput = {
  platforms: PlatformId[];
  monthlyOrders: number;
  cartons: number;
  returnRatePct: number;
};

export type SavingsResult = {
  platformsCount: number;
  monthlyOrders: number;
  cartons: number;
  returnRatePct: number;
  hoursSavedPerWeek: number;
  selfManagedMonthlyInr: number;
  zyntekMonthlyInr: number;
  monthlySavingsInr: number;
  annualSavingsInr: number;
  savingsPct: number;
  breakdown: {
    selfGodownRent: number;
    selfStaffAndSecurity: number;
    selfPackagingAndRtoWaste: number;
    zyntekStorageSlots: number;
    zyntekOrderAndReturns: number;
  };
};

export type SavingsModelOverrides = {
  selfSqFtRateInr?: number;
  selfFixedOverheadInr?: number;
  selfStaffWageInr?: number;
  selfSecurityInr?: number;
  selfPackPerOrderInr?: number;
  selfRtoWastePerOrderInr?: number;
  selfPerPlatformOverheadInr?: number;
  zyntekBayMonthlyInr?: number;
  zyntekPickPackTierLowInr?: number;
  zyntekPickPackTierMidInr?: number;
  zyntekPickPackTierHighInr?: number;
  zyntekReturnQcInr?: number;
};

export function calculate3plSavings(input: SavingsInput, overrides?: SavingsModelOverrides): SavingsResult {
  const monthlyOrders = Math.max(100, Math.min(50000, Math.round(input.monthlyOrders || 100)));
  const cartons = Math.max(10, Math.min(5000, Math.round(input.cartons || 10)));
  const returnRatePct = Math.max(2, Math.min(30, Number(input.returnRatePct || 2)));
  const platformsCount = Math.max(1, input.platforms.length);

  const sqFtRate = overrides?.selfSqFtRateInr ?? 38;
  const fixedOverhead = overrides?.selfFixedOverheadInr ?? 4500;
  const staffWage = overrides?.selfStaffWageInr ?? 18500;
  const securityCost = overrides?.selfSecurityInr ?? 3500;
  const packPerOrder = overrides?.selfPackPerOrderInr ?? 22;
  const rtoWaste = overrides?.selfRtoWastePerOrderInr ?? 34;
  const perPlatformOverhead = overrides?.selfPerPlatformOverheadInr ?? 1200;
  const bayMonthly = overrides?.zyntekBayMonthlyInr ?? 3400;
  const pickHigh = overrides?.zyntekPickPackTierHighInr ?? 15;
  const pickMid = overrides?.zyntekPickPackTierMidInr ?? 18;
  const pickLow = overrides?.zyntekPickPackTierLowInr ?? 21;
  const returnQc = overrides?.zyntekReturnQcInr ?? 16;

  // Private godown rent + minimum 2-shift staff + electricity + higher RTO damage/ops waste
  const sqFtEquivalent = Math.max(250, cartons * 6.5);
  const selfGodownRent = Math.round(sqFtEquivalent * sqFtRate + fixedOverhead);
  const staffCount = Math.max(1, Math.ceil(monthlyOrders / 950));
  const selfStaffAndSecurity = Math.round(staffCount * staffWage + securityCost);
  const returnedOrders = Math.round(monthlyOrders * (returnRatePct / 100));
  const selfPackagingAndRtoWaste = Math.round(monthlyOrders * packPerOrder + returnedOrders * rtoWaste + platformsCount * perPlatformOverhead);
  const selfManagedMonthlyInr = selfGodownRent + selfStaffAndSecurity + selfPackagingAndRtoWaste;

  // ZYNTEK pay-per-slot storage + volume-tiered fulfillment & structured QC returns
  const estimatedBays = Math.max(1, Math.ceil(cartons / 20));
  const zyntekStorageSlots = Math.round(estimatedBays * bayMonthly);
  const unitPickPackFee = monthlyOrders >= 5000 ? pickHigh : monthlyOrders >= 1500 ? pickMid : pickLow;
  const zyntekOrderAndReturns = Math.round(monthlyOrders * unitPickPackFee + returnedOrders * returnQc);
  const zyntekMonthlyInr = zyntekStorageSlots + zyntekOrderAndReturns;

  const monthlySavingsInr = Math.max(2500, selfManagedMonthlyInr - zyntekMonthlyInr);
  const annualSavingsInr = monthlySavingsInr * 12;
  const savingsPct = Math.min(68, Math.max(12, Math.round((monthlySavingsInr / Math.max(1, selfManagedMonthlyInr)) * 100)));

  const manualMinsPerOrder = 4.4 + (returnRatePct * 0.14) + (platformsCount * 0.25);
  const hoursSavedPerWeek = Math.max(6, Math.round(((monthlyOrders * manualMinsPerOrder) / 60 / 4.3) * 0.78));

  return {
    platformsCount,
    monthlyOrders,
    cartons,
    returnRatePct,
    hoursSavedPerWeek,
    selfManagedMonthlyInr,
    zyntekMonthlyInr,
    monthlySavingsInr,
    annualSavingsInr,
    savingsPct,
    breakdown: {
      selfGodownRent,
      selfStaffAndSecurity,
      selfPackagingAndRtoWaste,
      zyntekStorageSlots,
      zyntekOrderAndReturns,
    },
  };
}

export function buildSavingsQuoteHref(input: SavingsInput, result: SavingsResult): string {
  const platforms = input.platforms.length ? input.platforms.join(',') : 'Amazon';
  const params = new URLSearchParams({
    service: 'Complete Order Fulfillment',
    orders: String(result.monthlyOrders),
    cartons: String(result.cartons),
    returns: String(result.returnRatePct),
    platforms,
    savings: String(result.monthlySavingsInr),
  });
  return `/contact?${params.toString()}`;
}

export type FulfillmentModuleId =
  | 'inbound-qc'
  | 'barcode-fnsku'
  | 'marketplace-prep'
  | 'branded-packaging'
  | 'fragile-protection'
  | 'returns-qc';

export type FulfillmentModule = {
  id: FulfillmentModuleId;
  title: string;
  description: string;
  ratePerUnitInr: number;
  unitLabel: string;
  weightInOrderFee: number;
  defaultSelected?: boolean;
};

export const FULFILLMENT_MODULES: readonly FulfillmentModule[] = [
  {
    id: 'inbound-qc',
    title: 'Inbound Receiving & Quality Check',
    description: 'Unload cartons at bay doors, count SKUs against ASN, and flag transit damages.',
    ratePerUnitInr: 4,
    unitLabel: 'per unit received',
    weightInOrderFee: 0.4,
    defaultSelected: true,
  },
  {
    id: 'barcode-fnsku',
    title: 'Barcode / FNSKU Labeling',
    description: 'Thermal-print and apply compliant FNSKU, EAN, or batch stickers before shelf putaway.',
    ratePerUnitInr: 5,
    unitLabel: 'per labeled unit',
    weightInOrderFee: 0.65,
    defaultSelected: true,
  },
  {
    id: 'marketplace-prep',
    title: 'Amazon FBA / Flipkart FBF Prep',
    description: 'Carton compliance checks, suffocation polybagging, and portal appointment booking.',
    ratePerUnitInr: 14,
    unitLabel: 'per order dispatched',
    weightInOrderFee: 1.0,
    defaultSelected: true,
  },
  {
    id: 'branded-packaging',
    title: 'Custom Branded Packaging & Inserts',
    description: 'Pack into custom D2C mailers with thank-you cards, warranty slips, or sample flyers.',
    ratePerUnitInr: 9,
    unitLabel: 'per order',
    weightInOrderFee: 1.0,
  },
  {
    id: 'fragile-protection',
    title: 'Fragile Bubble Wrap & Double-Wall Protection',
    description: 'Multi-layer honeycomb/bubble cushioning and heavy-duty corrugated box reinforcement.',
    ratePerUnitInr: 12,
    unitLabel: 'per parcel',
    weightInOrderFee: 1.0,
  },
  {
    id: 'returns-qc',
    title: 'Returns QC & Restocking',
    description: 'Video-logged RTO/customer return grading, outer-box swap, and instant stock re-listing.',
    ratePerUnitInr: 16,
    unitLabel: 'per returned unit',
    weightInOrderFee: 0.14,
  },
];

export type BundleEstimate = {
  selectedModules: FulfillmentModule[];
  monthlyOrders: number;
  perOrderHandlingInr: number;
  estimatedMonthlyFeeInr: number;
  gstRatePct: number;
  gstAmountInr: number;
  totalWithGstInr: number;
  recommendedStorageTier: string;
  bookHref: string;
  lockBundleHref: string;
};

export type FulfillmentBundleOverrides = {
  basePickFeeInr?: number;
  gstRatePct?: number | null;
  modules?: readonly FulfillmentModule[];
};

export function calculateFulfillmentBundle(
  selectedIds: readonly FulfillmentModuleId[],
  monthlyOrders = 1000,
  overrides?: FulfillmentBundleOverrides
): BundleEstimate {
  const safeOrders = Math.max(50, Math.min(50000, Math.round(monthlyOrders || 1000)));
  const selectedSet = new Set(selectedIds);
  const catalog = overrides?.modules && overrides.modules.length > 0 ? overrides.modules : FULFILLMENT_MODULES;
  const selectedModules = catalog.filter((m) => selectedSet.has(m.id));

  // Base pick & pack starts once at least 1 fulfillment module is selected
  const basePickFee = selectedModules.length > 0 ? (overrides?.basePickFeeInr ?? 8) : 0;
  const modulePerOrder = selectedModules.reduce(
    (sum, mod) => sum + mod.ratePerUnitInr * mod.weightInOrderFee,
    0
  );
  const perOrderHandlingInr = Math.round((basePickFee + modulePerOrder) * 100) / 100;
  const estimatedMonthlyFeeInr = Math.round(perOrderHandlingInr * safeOrders);
  const gstRatePct = overrides?.gstRatePct !== null && overrides?.gstRatePct !== undefined
    ? Math.max(0, Math.min(100, Number(overrides.gstRatePct)))
    : 18;
  const gstAmountInr = Math.round((estimatedMonthlyFeeInr * gstRatePct) / 100);
  const totalWithGstInr = estimatedMonthlyFeeInr + gstAmountInr;

  const recommendedStorageTier =
    safeOrders >= 4000
      ? 'Dedicated Zone + 12–20 Pallet Bays'
      : safeOrders >= 1200
        ? 'Growth Tier · 4–10 Rack Bays'
        : 'Starter Pod · 1–3 Storage Bays';

  const bundleSlugList = selectedModules.map((m) => m.title).join(', ');
  const lockParams = new URLSearchParams({
    service: 'Complete Order Fulfillment',
    orders: String(safeOrders),
    bundle: bundleSlugList || 'Custom Fulfillment Bundle',
  });

  return {
    selectedModules,
    monthlyOrders: safeOrders,
    perOrderHandlingInr,
    estimatedMonthlyFeeInr,
    gstRatePct,
    gstAmountInr,
    totalWithGstInr,
    recommendedStorageTier,
    bookHref: `/warehouse-booking?quantity=${Math.max(1, Math.ceil(safeOrders / 450))}`,
    lockBundleHref: `/contact?${lockParams.toString()}`,
  };
}

export type CompareVariant = {
  key: string;
  title: string;
  stock: number;
  sku: string;
  price?: number;
};

export type StorefrontCompareItem = {
  id: string;
  kind: 'product' | 'service';
  title: string;
  href: string;
  category: string;
  priceLabel: string;
  unitPriceInr?: number | null;
  availabilityLabel: string;
  inStock?: boolean;
  imageSrc: string;
  imageAlt: string;
  gallery?: { src: string; alt: string; caption?: string }[];
  specs: string;
  highlights: string[];
  checkout?: boolean;
  minimum?: number;
  variants?: CompareVariant[];
};

export const COMPARE_STORAGE_KEY = 'zyntekStorefrontCompare';
export const COMPARE_EVENT_NAME = 'zyntek:compare-updated';
export const QUICK_VIEW_EVENT_NAME = 'zyntek:product-quick-view';
export const ASK_ZENI_EVENT_NAME = 'zyntek:ask-zeni';

export function dispatchAskZeni(prompt: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(ASK_ZENI_EVENT_NAME, { detail: { prompt: prompt.trim() } }));
}

export function openProductQuickView(item: StorefrontCompareItem) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(QUICK_VIEW_EVENT_NAME, { detail: { item } }));
}

export function readCompareItems(): StorefrontCompareItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(COMPARE_STORAGE_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.slice(0, 3) : [];
  } catch {
    return [];
  }
}

export function toggleCompareSelection(
  current: readonly StorefrontCompareItem[],
  candidate: StorefrontCompareItem
): { items: StorefrontCompareItem[]; added: boolean; limitReached: boolean } {
  const exists = current.some((i) => i.id === candidate.id && i.kind === candidate.kind);
  if (exists) {
    return {
      items: current.filter((i) => !(i.id === candidate.id && i.kind === candidate.kind)),
      added: false,
      limitReached: false,
    };
  }
  if (current.length >= 3) {
    return { items: [...current], added: false, limitReached: true };
  }
  return { items: [...current, candidate], added: true, limitReached: false };
}

export type CaseStudyPlatform = 'All' | 'Amazon' | 'Flipkart' | 'Meesho' | 'Myntra & D2C' | 'Warehousing';

export const CASE_STUDY_FILTERS: readonly CaseStudyPlatform[] = [
  'All',
  'Amazon',
  'Flipkart',
  'Meesho',
  'Myntra & D2C',
  'Warehousing',
] as const;

export type BrandCaseStudy = {
  id: string;
  platform: Exclude<CaseStudyPlatform, 'All'>;
  brandSector: string;
  title: string;
  summary: string;
  imageSrc: string;
  imageAlt: string;
  stats: { value: string; label: string }[];
  href: string;
};

export const BRAND_CASE_STUDIES: readonly BrandCaseStudy[] = [
  {
    id: 'amazon-electronics',
    platform: 'Amazon',
    brandSector: 'Consumer Electronics & Audio',
    title: 'Multi-hub FBA prep & listing recovery in 14 days',
    summary: 'Eliminated late-dispatch penalties and consolidated FNSKU labeling across 420 active SKUs.',
    imageSrc: CASE_STUDY_MEDIA['amazon-electronics'].src,
    imageAlt: CASE_STUDY_MEDIA['amazon-electronics'].alt,
    stats: [
      { value: '99.8%', label: 'On-time dispatch' },
      { value: '3.2×', label: 'Sale day capacity' },
      { value: '0%', label: 'Late-dispatch defect' },
    ],
    href: '/marketplace-management',
  },
  {
    id: 'flipkart-home',
    platform: 'Flipkart',
    brandSector: 'Home, Kitchen & Cookware',
    title: 'Zero-breakage double-wall packing for Flipkart Assured',
    summary: 'Switched from ad-hoc local packing to barcode-verified fragile prep and regional slot cuts.',
    imageSrc: CASE_STUDY_MEDIA['flipkart-home'].src,
    imageAlt: CASE_STUDY_MEDIA['flipkart-home'].alt,
    stats: [
      { value: '-36%', label: 'Logistics cost' },
      { value: '<0.4%', label: 'Transit breakage' },
      { value: '24 hr', label: 'Dispatch turnaround' },
    ],
    href: '/fulfillment',
  },
  {
    id: 'meesho-value',
    platform: 'Meesho',
    brandSector: 'Everyday Essentials & Accessories',
    title: 'High-volume low-RTO pickup synchronization',
    summary: 'Standardized manifest scanning and daily carrier handoffs to slash missed pickups.',
    imageSrc: CASE_STUDY_MEDIA['meesho-value'].src,
    imageAlt: CASE_STUDY_MEDIA['meesho-value'].alt,
    stats: [
      { value: '4,800+', label: 'Weekly parcels' },
      { value: '-28%', label: 'Operational leaks' },
      { value: '18 hrs', label: 'Saved weekly' },
    ],
    href: '/marketplace-management',
  },
  {
    id: 'myntra-fashion',
    platform: 'Myntra & D2C',
    brandSector: 'Apparel & Boutique Footwear',
    title: 'Branded D2C unboxing with rapid return QC',
    summary: 'Combined custom polybag inserts for D2C orders with same-day size-exchange restocking.',
    imageSrc: CASE_STUDY_MEDIA['myntra-fashion'].src,
    imageAlt: CASE_STUDY_MEDIA['myntra-fashion'].alt,
    stats: [
      { value: '4 hr', label: 'Return QC cycle' },
      { value: '99.5%', label: 'Inventory accuracy' },
      { value: '+41%', label: 'Repeat D2C rate' },
    ],
    href: '/growth-services',
  },
  {
    id: 'warehouse-peak',
    platform: 'Warehousing',
    brandSector: 'Multi-Channel FMCG Distributors',
    title: 'Modular rack expansion ahead of festive peaks',
    summary: 'Reserved adjacent Rack B and C slots on the live map for a 60-day peak surge without long leases.',
    imageSrc: CASE_STUDY_MEDIA['warehouse-peak'].src,
    imageAlt: CASE_STUDY_MEDIA['warehouse-peak'].alt,
    stats: [
      { value: '10 min', label: 'Checkout hold lock' },
      { value: '100%', label: 'Transparent GST' },
      { value: '14 bays', label: 'Scaled overnight' },
    ],
    href: '/warehouse-booking',
  },
  {
    id: 'warehouse-qc',
    platform: 'Warehousing',
    brandSector: 'Personal Care & Wellness Brands',
    title: 'Batch-tracked FEFO storage and QR gate verification',
    summary: 'Enforced batch expiry tracking at ASN intake and automated reorder velocity alerts.',
    imageSrc: CASE_STUDY_MEDIA['warehouse-qc'].src,
    imageAlt: CASE_STUDY_MEDIA['warehouse-qc'].alt,
    stats: [
      { value: '0', label: 'Missed expiry batches' },
      { value: '2 min', label: 'Dock gate check-in' },
      { value: '99.9%', label: 'Scan match rate' },
    ],
    href: '/warehouses',
  },
];

export type WorkflowComparisonRow = {
  dimension: string;
  selfLabel: string;
  selfMetric: string;
  selfDetail: string;
  zyntekLabel: string;
  zyntekMetric: string;
  zyntekDetail: string;
};

export const WORKFLOW_COMPARISON_ROWS: readonly WorkflowComparisonRow[] = [
  {
    dimension: 'Space Cost',
    selfLabel: 'Fixed 11-month lease & idle corners',
    selfMetric: '₹28k–₹65k / mo fixed',
    selfDetail: 'Pay full monthly rent and utility deposits even when stock levels drop off-season.',
    zyntekLabel: 'Book only the rack & pallet bays you use',
    zyntekMetric: 'Pay-per-slot · 0 waste',
    zyntekDetail: 'Reserve adjacent bays on the live floor map with transparent rates and clean GST billing.',
  },
  {
    dimension: 'Inventory Accuracy',
    selfLabel: 'Manual spreadsheets & delayed counts',
    selfMetric: '~91% typical match',
    selfDetail: 'Missing cartons and untracked returns cause sudden marketplace out-of-stock penalties.',
    zyntekLabel: 'Barcode ASN intake & bin-level logs',
    zyntekMetric: '99.8% verified scan rate',
    zyntekDetail: 'Every inbound delivery produces a digital receipt synced directly to your Seller Hub stock view.',
  },
  {
    dimension: 'Marketplace SLA',
    selfLabel: 'Rushed evening packing & missed pickups',
    selfMetric: 'High late-dispatch risk',
    selfDetail: 'Festive order spikes strain staff, hurting Amazon Seller Health & Flipkart Assured ratings.',
    zyntekLabel: 'Cutoff-locked pick, pack & carrier dock',
    zyntekMetric: 'Same-day 5 PM dispatch',
    zyntekDetail: 'Dedicated dock windows keep Amazon, Flipkart, and Meesho carriers moving on schedule.',
  },
  {
    dimension: 'Returns & QC',
    selfLabel: 'Unchecked RTO piles losing resale value',
    selfMetric: '5–10 days backlog',
    selfDetail: 'Returned parcels sit unopened in corners instead of returning cleanly to sellable inventory.',
    zyntekLabel: 'Logged returns grading within hours',
    zyntekMetric: 'Same-day restock QC',
    zyntekDetail: 'Items are inspected, repacked if needed, and returned to active SKU balance with audit trail.',
  },
  {
    dimension: 'Festive Scaling',
    selfLabel: 'Emergency temporary labour & overflow',
    selfMetric: 'High error spikes',
    selfDetail: 'Hiring temporary packers during Diwali or Prime Day causes mis-picks and wrong labels.',
    zyntekLabel: 'Instant bay expansion & trained crew',
    zyntekMetric: 'Scale 3×+ seamlessly',
    zyntekDetail: 'Add adjacent floor-map slots in 2 clicks and lean on standardized SOPs from day one.',
  },
];

export type FaqTopic = 'All' | 'Warehouse Booking' | 'Marketplace Management' | 'Pricing & GST' | 'Payments & Refunds';

export const FAQ_TOPICS: readonly FaqTopic[] = [
  'All',
  'Warehouse Booking',
  'Marketplace Management',
  'Pricing & GST',
  'Payments & Refunds',
] as const;

export type SmartFaqItem = {
  key: string;
  title: string;
  answer: string;
  topic: Exclude<FaqTopic, 'All'>;
};

export function classifyFaqTopic(question: string, answer = ''): Exclude<FaqTopic, 'All'> {
  const q = question.toLowerCase();
  const hay = `${question} ${answer}`.toLowerCase();
  if (/\b(refunds?|payment methods?|payments?|razorpay|upi|checkout|cancel|cancellation)\b/.test(q) || /\b(refunds?|razorpay|upi|checkout)\b/.test(hay)) {
    return 'Payments & Refunds';
  }
  if (/\b(price|pricing|gst|rates?|deposit|invoice|quote|minimum|cost)\b/.test(hay)) {
    return 'Pricing & GST';
  }
  if (/\b(marketplace|amazon|flipkart|meesho|myntra|jiomart|listing|catalog|catalogue|account|ppc|brand)\b/.test(hay)) {
    return 'Marketplace Management';
  }
  return 'Warehouse Booking';
}

export function normalizeSmartFaqs(
  rows: readonly { key?: string; title: string; answer: string }[]
): SmartFaqItem[] {
  return rows.map((row, idx) => ({
    key: row.key || `faq-${idx}`,
    title: row.title,
    answer: row.answer,
    topic: classifyFaqTopic(row.title, row.answer),
  }));
}

export function filterSmartFaqs(
  rows: readonly SmartFaqItem[],
  query: string,
  topic: FaqTopic
): SmartFaqItem[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (topic !== 'All' && row.topic !== topic) return false;
    if (!tokens.length) return true;
    const text = `${row.title} ${row.answer} ${row.topic}`.toLowerCase();
    return tokens.every((tok) => text.includes(tok));
  });
}
