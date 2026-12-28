'use client';

import Link from 'next/link';
import {m} from 'framer-motion';

export interface HeroPlatformItem {
  id:string;
  name:string;
  href:string;
  badge?:{tone:'gold'|'charcoal'|'emerald'|'slate';icon:'map'|'shield'|'zap'|'box'|'audit';shortLabel:string};
}

export interface HeroStripMode {
  key:string;
  label:string;
  sublabel:string;
  items:readonly HeroPlatformItem[];
}

export const HERO_MANAGED_PLATFORMS:readonly HeroPlatformItem[]=[
  {id:'blinkit',name:'Blinkit',href:'/calculators/blinkit'},
  {id:'instamart',name:'Swiggy Instamart',href:'/calculators/swiggy-instamart'},
  {id:'zepto',name:'Zepto',href:'/calculators/zepto'},
  {id:'amazon',name:'Amazon',href:'/calculators/amazon-india'},
  {id:'flipkart',name:'Flipkart',href:'/calculators/flipkart'},
  {id:'meesho',name:'Meesho',href:'/calculators/meesho'},
  {id:'myntra',name:'Myntra',href:'/marketplace-management'},
  {id:'jiomart',name:'JioMart',href:'/calculators/jiomart'},
  {id:'bigbasket',name:'BigBasket',href:'/quick-commerce'},
];

const HERO_CAPABILITY_TILES:Record<string,HeroPlatformItem>={
  fefoPrep:{
    id:'cap-fefo',name:'FEFO Batch Prep',href:'/quick-commerce',
    badge:{tone:'emerald',icon:'shield',shortLabel:'FEFO Batch Prep'},
  },
  motherHub:{
    id:'cap-mother-hub',name:'Mother-Hub ASN',href:'/warehouse-booking',
    badge:{tone:'gold',icon:'zap',shortLabel:'Mother-Hub ASN'},
  },
  bayMaps:{
    id:'cap-bay-maps',name:'Interactive Bay Maps',href:'/warehouse-booking',
    badge:{tone:'gold',icon:'map',shortLabel:'Interactive Bay Maps'},
  },
  palletBays:{
    id:'cap-pallet-bays',name:'Pallet & Rack Bays',href:'/warehouses',
    badge:{tone:'charcoal',icon:'box',shortLabel:'Pallet & Rack Bays'},
  },
  gatePass:{
    id:'cap-gate-pass',name:'QR Inbound Gate Pass',href:'/track',
    badge:{tone:'emerald',icon:'shield',shortLabel:'QR Gate Pass'},
  },
  gstInvoice:{
    id:'cap-gst-invoice',name:'Instant GST Invoices',href:'/warehouse-booking',
    badge:{tone:'slate',icon:'audit',shortLabel:'GST Tax Invoices'},
  },
  fbaPrep:{
    id:'cap-fba-prep',name:'Channel Replenishment Prep',href:'/fulfillment',
    badge:{tone:'charcoal',icon:'box',shortLabel:'Replenishment Prep'},
  },
  settlementAudit:{
    id:'cap-settlement',name:'Settlement Audit',href:'/reconciliation',
    badge:{tone:'gold',icon:'audit',shortLabel:'Settlement Audit'},
  },
  weightCheck:{
    id:'cap-weight',name:'Weight Dispute Check',href:'/reconciliation',
    badge:{tone:'charcoal',icon:'shield',shortLabel:'Weight Dispute Check'},
  },
  spfClaims:{
    id:'cap-spf',name:'SPF Return Recovery',href:'/reconciliation',
    badge:{tone:'emerald',icon:'audit',shortLabel:'SPF Return Claims'},
  },
  marginEngine:{
    id:'cap-margin',name:'Net Margin Calculator',href:'/calculators',
    badge:{tone:'slate',icon:'zap',shortLabel:'Net Margin Calc'},
  },
  kraftCartons:{
    id:'cap-cartons',name:'Kraft Shipping Cartons',href:'/products',
    badge:{tone:'gold',icon:'box',shortLabel:'Kraft Cartons'},
  },
  thermalRolls:{
    id:'cap-thermal',name:'Direct Thermal Rolls',href:'/products',
    badge:{tone:'charcoal',icon:'box',shortLabel:'Thermal Rolls'},
  },
  tamperBags:{
    id:'cap-bags',name:'Tamper-Seal Bags',href:'/products',
    badge:{tone:'slate',icon:'shield',shortLabel:'Tamper-Seal Bags'},
  },
  scanDesk:{
    id:'cap-scan',name:'Barcode Scan Desk',href:'/services/pick-and-pack-service',
    badge:{tone:'emerald',icon:'zap',shortLabel:'Barcode Scan Desk'},
  },
  courierDispatch:{
    id:'cap-dispatch',name:'Scheduled Dispatch',href:'/services/dispatch-management',
    badge:{tone:'charcoal',icon:'map',shortLabel:'Scheduled Dispatch'},
  },
};

const PLATFORM_BY_ID=Object.fromEntries(HERO_MANAGED_PLATFORMS.map(item=>[item.id,item]));

const HERO_STRIP_MODES:Record<string,HeroStripMode>={
  marketplace:{
    key:'marketplace',
    label:'Platforms We Manage',
    sublabel:'Open live margin & seller operations specs per channel',
    items:[
      PLATFORM_BY_ID.amazon,PLATFORM_BY_ID.flipkart,PLATFORM_BY_ID.meesho,
      PLATFORM_BY_ID.myntra,PLATFORM_BY_ID.jiomart,PLATFORM_BY_ID.blinkit,
      PLATFORM_BY_ID.instamart,PLATFORM_BY_ID.zepto,PLATFORM_BY_ID.bigbasket,
    ],
  },
  'quick-commerce':{
    key:'quick-commerce',
    label:'Quick Commerce Dark-Store Lanes',
    sublabel:'FEFO batch tracking & rapid dark-store replenishment channels',
    items:[
      PLATFORM_BY_ID.blinkit,PLATFORM_BY_ID.zepto,HERO_CAPABILITY_TILES.fefoPrep,
      PLATFORM_BY_ID.instamart,PLATFORM_BY_ID.bigbasket,HERO_CAPABILITY_TILES.motherHub,
      PLATFORM_BY_ID.jiomart,PLATFORM_BY_ID.flipkart,PLATFORM_BY_ID.amazon,
    ],
  },
  storage:{
    key:'storage',
    label:'Mapped Storage & Fulfillment Specs',
    sublabel:'Interactive floor plans, conflict-free bay holds & GST billing',
    items:[
      HERO_CAPABILITY_TILES.bayMaps,HERO_CAPABILITY_TILES.palletBays,HERO_CAPABILITY_TILES.gatePass,
      HERO_CAPABILITY_TILES.gstInvoice,HERO_CAPABILITY_TILES.fbaPrep,
      PLATFORM_BY_ID.amazon,PLATFORM_BY_ID.flipkart,PLATFORM_BY_ID.blinkit,PLATFORM_BY_ID.zepto,
    ],
  },
  reconciliation:{
    key:'reconciliation',
    label:'Reconciliation & Claim Audit Coverage',
    sublabel:'Order-level settlement verification across fees, weight tiers & returns',
    items:[
      HERO_CAPABILITY_TILES.settlementAudit,HERO_CAPABILITY_TILES.weightCheck,HERO_CAPABILITY_TILES.spfClaims,
      HERO_CAPABILITY_TILES.marginEngine,PLATFORM_BY_ID.amazon,PLATFORM_BY_ID.flipkart,
      PLATFORM_BY_ID.meesho,PLATFORM_BY_ID.myntra,PLATFORM_BY_ID.jiomart,
    ],
  },
  packaging:{
    key:'packaging',
    label:'Packaging & Carrier Dispatch Readiness',
    sublabel:'Commercial packaging supplies, thermal barcodes & regional handoffs',
    items:[
      HERO_CAPABILITY_TILES.kraftCartons,HERO_CAPABILITY_TILES.thermalRolls,HERO_CAPABILITY_TILES.tamperBags,
      HERO_CAPABILITY_TILES.scanDesk,HERO_CAPABILITY_TILES.courierDispatch,
      PLATFORM_BY_ID.blinkit,PLATFORM_BY_ID.amazon,PLATFORM_BY_ID.flipkart,PLATFORM_BY_ID.meesho,
    ],
  },
};

const SLIDE_STRIP_MODE_BY_ID:Record<string,keyof typeof HERO_STRIP_MODES>={
  'hero-marketplace':'marketplace',
  'hero-quick-commerce':'quick-commerce',
  'hero-warehouse-booking':'storage',
  'hero-reconciliation':'reconciliation',
  'hero-packaging':'packaging',
  'warehouse-aisle-3d':'storage',
  'robotics-sorting-3d':'quick-commerce',
  'smart-mezzanine-3d':'storage',
  'packing-station-3d':'packaging',
  'loading-dock-3d':'quick-commerce',
  'supply-network-3d':'reconciliation',
};

export function heroPlatformStripForSlide(slideId?:string,slideIndex=0):HeroStripMode {
  const mappedKey=slideId?SLIDE_STRIP_MODE_BY_ID[slideId]:undefined;
  if(mappedKey)return HERO_STRIP_MODES[mappedKey];
  const order=[
    HERO_STRIP_MODES.marketplace,
    HERO_STRIP_MODES['quick-commerce'],
    HERO_STRIP_MODES.storage,
    HERO_STRIP_MODES.reconciliation,
    HERO_STRIP_MODES.packaging,
  ];
  return order[Math.abs(slideIndex)%order.length]??HERO_STRIP_MODES.marketplace;
}

/**
 * Full-color vector brand tile for Indian marketplace & quick-commerce channels.
 * Preserves authentic brand marks cleanly across both Light and Dark surfaces.
 */
export function PlatformLogoTileSvg({id}:{id:string}) {
  const key=id.toLowerCase();

  if(key.includes('blinkit')) {
    return <svg viewBox="0 0 112 36" width="112" height="36" aria-hidden="true">
      <rect width="112" height="36" rx="4" fill="#F8CB46"/>
      <text x="56" y="23.5" textAnchor="middle" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="17" fontWeight="800" letterSpacing="-0.6">
        <tspan fill="#111111">blink</tspan>
        <tspan fill="#0C831F">it</tspan>
      </text>
    </svg>;
  }

  if(key.includes('instamart')) {
    return <svg viewBox="0 0 124 36" width="124" height="36" aria-hidden="true">
      <rect x="0.5" y="0.5" width="123" height="35" rx="3.5" fill="#FFFFFF" stroke="#E5E3DD"/>
      <rect x="8" y="6.5" width="23" height="23" rx="6" fill="#FC8019"/>
      <path d="M19.5 11.5a4 4 0 0 0-4 4c0 3 4 7.5 4 7.5s4-4.5 4-7.5a4 4 0 0 0-4-4zm0 5.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z" fill="#FFFFFF"/>
      <text x="37" y="17" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="11.5" fontWeight="800" letterSpacing="-0.3" fill="#FC8019">insta</text>
      <text x="37" y="27.5" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="11.5" fontWeight="800" letterSpacing="-0.3" fill="#1C3D7A">mart</text>
    </svg>;
  }

  if(key.includes('zepto')) {
    return <svg viewBox="0 0 104 36" width="104" height="36" aria-hidden="true">
      <rect width="104" height="36" rx="4" fill="#3B0064"/>
      <text x="52" y="23.5" textAnchor="middle" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="17" fontWeight="800" letterSpacing="-0.5" fill="#FFFFFF">zepto</text>
      <circle cx="81" cy="12" r="2.2" fill="#FF3269"/>
    </svg>;
  }

  if(key.includes('amazon')) {
    return <svg viewBox="0 0 112 36" width="112" height="36" aria-hidden="true">
      <rect x="0.5" y="0.5" width="111" height="35" rx="3.5" fill="#FFFFFF" stroke="#E5E3DD"/>
      <text x="56" y="20" textAnchor="middle" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="15.5" fontWeight="800" letterSpacing="-0.5" fill="#111111">amazon</text>
      <path d="M31 24.5c12 5.2 29 5.6 43.5.4" stroke="#FF9900" strokeWidth="2.4" fill="none" strokeLinecap="round"/>
      <path d="M71.5 22.8l4.4 1.4-2.1 4.1" stroke="#FF9900" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>;
  }

  if(key.includes('flipkart')) {
    return <svg viewBox="0 0 116 36" width="116" height="36" aria-hidden="true">
      <rect width="116" height="36" rx="4" fill="#2874F0"/>
      <rect x="9" y="8" width="19" height="20" rx="3" fill="#FFE500"/>
      <path d="M15 8a3.5 3.5 0 0 1 7 0" stroke="#FFFFFF" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
      <path d="M21 13h-1.8c-.8 0-1 .4-1.2 1.2l-.1.7h2.4l-.4 2h-2.2l-.9 5.2h-2.2l.9-5.2h-1.2l.4-2h1.2l.2-.9c.3-1.8 1.3-2.9 3.3-2.9h1.9l-.3 1.9z" fill="#2874F0"/>
      <text x="72" y="23" textAnchor="middle" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="14.5" fontWeight="800" fontStyle="italic" letterSpacing="-0.3" fill="#FFFFFF">Flipkart</text>
    </svg>;
  }

  if(key.includes('meesho')) {
    return <svg viewBox="0 0 114 36" width="114" height="36" aria-hidden="true">
      <rect width="114" height="36" rx="4" fill="#570A46"/>
      <circle cx="20" cy="18" r="9.5" fill="#7B1363"/>
      <path d="M13.8 21.6v-4.2c0-1.4 1-2.4 2.3-2.4 1 0 1.8.6 2.1 1.4.4-.8 1.2-1.4 2.2-1.4 1.3 0 2.3 1 2.3 2.4v4.2h-1.8v-4c0-.6-.4-1.1-1-1.1s-1 .5-1 1.1v4h-1.7v-4c0-.6-.4-1.1-1-1.1s-1 .5-1 1.1v4h-1.4z" fill="#FF4AA8"/>
      <text x="70" y="23" textAnchor="middle" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="14.5" fontWeight="800" letterSpacing="-0.3" fill="#FFFFFF">meesho</text>
    </svg>;
  }

  if(key.includes('myntra')) {
    return <svg viewBox="0 0 112 36" width="112" height="36" aria-hidden="true">
      <rect x="0.5" y="0.5" width="111" height="35" rx="3.5" fill="#FFFFFF" stroke="#E5E3DD"/>
      <path d="M11.5 24.5c1.5-5.6 3.7-10.2 6-11.8 1.1-.7 2.5-.1 2.6 1.3.1 1.7-1 5-1.9 8.4" stroke="#FF3F6C" strokeWidth="3.1" fill="none" strokeLinecap="round"/>
      <path d="M18.2 22.5c1.3-5.1 3-8.8 4.9-10 1-.6 2.1 0 2.3 1.3.1 1.9-1.1 5.6-1.9 8.8" stroke="#E72744" strokeWidth="2.9" fill="none" strokeLinecap="round"/>
      <path d="M23.5 22.6c1.2-4.2 2.6-7.3 4.3-8.4 1-.6 2 0 2.1 1.4.1 2-.8 5.6-1.7 8.8" stroke="#FF905A" strokeWidth="2.9" fill="none" strokeLinecap="round"/>
      <text x="70" y="22.5" textAnchor="middle" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="14" fontWeight="800" letterSpacing="-0.3" fill="#282C3F">Myntra</text>
    </svg>;
  }

  if(key.includes('jiomart')||key.includes('jio')) {
    return <svg viewBox="0 0 112 36" width="112" height="36" aria-hidden="true">
      <rect x="0.5" y="0.5" width="111" height="35" rx="3.5" fill="#FFFFFF" stroke="#E5E3DD"/>
      <circle cx="20" cy="18" r="10.5" fill="#E31E24"/>
      <path d="M14.2 14.2h2l1.2 5.2h5.5l1.1-3.6H16.6" stroke="#FFFFFF" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="17.8" cy="21.6" r="1.1" fill="#FFFFFF"/>
      <circle cx="22.1" cy="21.6" r="1.1" fill="#FFFFFF"/>
      <text x="69" y="22.5" textAnchor="middle" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="14.5" fontWeight="800" letterSpacing="-0.4" fill="#171717">JioMart</text>
    </svg>;
  }

  return <svg viewBox="0 0 120 36" width="120" height="36" aria-hidden="true">
    <rect width="120" height="36" rx="4" fill="#84C225"/>
    <rect x="7" y="7" width="22" height="22" rx="4" fill="#FFFFFF"/>
    <text x="18" y="22.5" textAnchor="middle" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="12.5" fontWeight="900" letterSpacing="-0.5">
      <tspan fill="#E31E24">b</tspan>
      <tspan fill="#171717">b</tspan>
    </text>
    <text x="74" y="22.5" textAnchor="middle" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="13.5" fontWeight="800" letterSpacing="-0.3" fill="#111111">bigbasket</text>
  </svg>;
}

/**
 * Compact square brand emblem (reused in trust strips & marquee lists).
 */
export function PlatformBrandIcon({name,size=64}:{name:string;size?:number}) {
  const key=name.toLowerCase();
  if(key.includes('amazon')) return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#232F3E"/>
    <path d="M17.2 14.9c0 .9.1 1.7.5 2.3.1.2 0 .4-.2.5l-1.3.8c-.2.1-.4.1-.5-.1-.4-.5-.6-.9-.8-1.4-.9.9-1.9 1.4-3.3 1.4-1.7 0-3-1-3-2.9 0-1.9 1.4-3.1 4-3.3.6 0 1.4-.1 2.2-.1v-.4c0-1-.1-1.9-1.3-1.9-.9 0-1.5.4-1.7 1.1-.1.2-.2.3-.4.3l-1.7-.2c-.2-.1-.3-.2-.3-.4C9.1 8.4 10.9 7.6 13 7.6c2.7 0 4.2 1.2 4.2 4v3.3zm-2.3-1.1c-.9 0-1.9.1-2.5.4-.7.3-1 .8-1 1.4 0 .7.5 1.1 1.3 1.1 1.1 0 2.2-.7 2.2-2.2v-.7z" fill="#FFFFFF"/>
    <path d="M7.2 20.1c2.9 1.8 6.9 2.3 10.6 1.2 1.1-.3 2.1-.9 2.9-1.4.2-.1.4.1.2.3-.9 1.1-2.2 2-3.7 2.5-3.4 1.1-7.4.5-10.3-1.9-.3-.2 0-.9.3-.7z" fill="#FF9900"/>
    <path d="M19.8 18.9c.7-.1 2-.2 2.2.2.2.4-.5 1.7-1.1 2.4-.1.2-.3.1-.3-.1.3-.7.7-1.7.5-1.9-.2-.2-1.1-.1-1.6 0-.2 0-.2-.4.3-.6z" fill="#FF9900"/>
  </svg>;
  if(key.includes('flipkart')) return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#2874F0"/>
    <path d="M9.5 8.5h9l1 12.2a1.4 1.4 0 0 1-1.4 1.5H9.9a1.4 1.4 0 0 1-1.4-1.5L9.5 8.5z" fill="#FFE500"/>
    <path d="M11.6 8.5a2.4 2.4 0 0 1 4.8 0" stroke="#FFFFFF" strokeWidth="1.7" fill="none" strokeLinecap="round"/>
    <path d="M15.4 12.2h-1.3c-.6 0-.8.3-.9.9l-.1.6h2l-.3 1.8h-1.9l-.8 4.4h-2l.8-4.4h-1l.3-1.8h1l.1-.8c.2-1.4 1.1-2.4 2.7-2.4h1.6l-.2 1.7z" fill="#2874F0"/>
  </svg>;
  if(key.includes('meesho')) return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#570A46"/>
    <path d="M6.8 18.6v-6c0-1.9 1.4-3.3 3.2-3.3 1.4 0 2.5.8 3 1.9.5-1.1 1.6-1.9 3-1.9 1.8 0 3.2 1.4 3.2 3.3v6h-2.5v-5.7c0-.9-.6-1.5-1.4-1.5s-1.4.6-1.4 1.5v5.7h-2.4v-5.7c0-.9-.6-1.5-1.4-1.5s-1.4.6-1.4 1.5v5.7H6.8z" fill="#F43397"/>
    <path d="M14 10.6c.7-.9 1.8-1.4 2.9-1.4 1.9 0 3.4 1.4 3.4 3.4v6" stroke="#FF87C7" strokeWidth="1.6" fill="none" strokeLinecap="round"/>
  </svg>;
  if(key.includes('myntra')) return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#FFFFFF" stroke="#E5E7EB"/>
    <path d="M6.5 19.2c1.2-4.6 3.1-8.5 5-9.8.9-.6 2.1-.1 2.2 1.1.1 1.4-.8 4.2-1.6 7" stroke="#FF3F6C" strokeWidth="2.8" fill="none" strokeLinecap="round"/>
    <path d="M12.1 17.5c1.1-4.3 2.5-7.4 4.1-8.4.8-.5 1.8 0 1.9 1.1.1 1.6-.9 4.7-1.6 7.4" stroke="#E72744" strokeWidth="2.6" fill="none" strokeLinecap="round"/>
    <path d="M16.5 17.6c1-3.5 2.2-6.1 3.6-7 .8-.5 1.7 0 1.8 1.2.1 1.7-.7 4.7-1.4 7.4" stroke="#FF905A" strokeWidth="2.6" fill="none" strokeLinecap="round"/>
  </svg>;
  if(key.includes('jiomart')||key.includes('jio')) return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#E31E24"/>
    <path d="M7.5 10.2h2.2l1.6 6.8h7.2l1.4-4.8H10.5" stroke="#FFFFFF" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="12.1" cy="20.1" r="1.4" fill="#FFFFFF"/>
    <circle cx="17.8" cy="20.1" r="1.4" fill="#FFFFFF"/>
  </svg>;
  if(key.includes('blinkit')) return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#F8CB46"/>
    <text x="14" y="18" textAnchor="middle" fontFamily="system-ui,sans-serif" fontSize="11" fontWeight="900" fill="#111111">b<tspan fill="#0C831F">k</tspan></text>
  </svg>;
  if(key.includes('zepto')) return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#3B0064"/>
    <text x="14" y="19" textAnchor="middle" fontFamily="system-ui,sans-serif" fontSize="14" fontWeight="900" fill="#FFFFFF">z</text>
  </svg>;
  if(key.includes('instamart')) return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#FC8019"/>
    <path d="M14 7.5a5 5 0 0 0-5 5c0 3.7 5 8.8 5 8.8s5-5.1 5-8.8a5 5 0 0 0-5-5zm0 6.8a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6z" fill="#FFFFFF"/>
  </svg>;
  return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
    <rect width="28" height="28" rx="4" fill="#262626"/>
    <path d="M14 7.5L21 11.2L14 14.9L7 11.2L14 7.5Z" fill="#FAFAF7"/>
    <path d="M7.5 14.8L14 18.4L20.5 14.8" stroke="#D6D3CB" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M7.5 18.4L14 22L20.5 18.4" stroke="#C5A059" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

function renderCapabilityTileSvg(badge:NonNullable<HeroPlatformItem['badge']>) {
  const palette={
    gold:{bg:'#C5A059',border:'#DFBE78',ink:'#171717',iconBg:'rgba(23,23,23,0.12)',iconInk:'#171717'},
    charcoal:{bg:'#1F1F1F',border:'#474747',ink:'#FAFAF7',iconBg:'rgba(197,160,89,0.2)',iconInk:'#E3BE74'},
    emerald:{bg:'#0E4F3C',border:'#288165',ink:'#F3FBF8',iconBg:'rgba(255,255,255,0.15)',iconInk:'#A7F3D0'},
    slate:{bg:'#F4F2EC',border:'#CFCBC2',ink:'#171717',iconBg:'rgba(23,23,23,0.08)',iconInk:'#262626'},
  }[badge.tone];
  const width=Math.max(124,Math.min(188,badge.shortLabel.length*7.4+46));
  const iconGlyph=badge.icon==='map'
    ?<path d="M13 13l4-1.5 3 1.5 3-1.5v10l-3 1.5-3-1.5-4 1.5v-10zm4-1.5v10m3-8.5v10" stroke={palette.iconInk} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    :badge.icon==='shield'
      ?<path d="M18 11.5l5 2v4.3c0 3.2-2.1 5.6-5 6.7-2.9-1.1-5-3.5-5-6.7v-4.3l5-2zm-2 6.5l1.4 1.4 2.8-3" stroke={palette.iconInk} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
      :badge.icon==='zap'
        ?<path d="M19 11l-5 7h4l-1 6 5-7h-4l1-6z" stroke={palette.iconInk} strokeWidth="1.55" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
        :badge.icon==='audit'
          ?<path d="M14 12.5h8m-8 4h5m-5 4h8M12 10.5h12v14H12z" stroke={palette.iconInk} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
          :<path d="M18 11.5l5.5 3.1v6.2L18 24l-5.5-3.2v-6.2L18 11.5zm0 6.2v6.3m0-6.3l5.5-3.1m-5.5 3.1l-5.5-3.1" stroke={palette.iconInk} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>;

  return <svg viewBox={`0 0 ${width} 36`} width={width} height="36" aria-hidden="true">
    <rect x="0.5" y="0.5" width={width-1} height="35" rx="3.5" fill={palette.bg} stroke={palette.border}/>
    <rect x="7" y="7" width="22" height="22" rx="4" fill={palette.iconBg}/>
    {iconGlyph}
    <text x="37" y="22.5" fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" fontSize="12" fontWeight="700" letterSpacing="-0.2" fill={palette.ink}>
      {badge.shortLabel}
    </text>
  </svg>;
}

export function HeroPlatformsStrip({
  slideId,
  slideIndex=0,
  reduceMotion=false,
  platforms,
}:{
  slideId?:string;
  slideIndex?:number;
  reduceMotion?:boolean;
  platforms?:readonly HeroPlatformItem[];
}) {
  const mode=platforms?.length
    ?{
      key:'custom',
      label:'Platforms We Manage',
      sublabel:'Click any channel to open live margin & fulfillment specs',
      items:platforms,
    }
    :heroPlatformStripForSlide(slideId,slideIndex);

  const renderTile=(item:HeroPlatformItem,isClone=false)=>(
    <Link
      key={isClone?`clone-${mode.key}-${item.id}`:`${mode.key}-${item.id}`}
      href={item.href}
      tabIndex={isClone?-1:undefined}
      aria-hidden={isClone?true:undefined}
      className={isClone?'hero-platform-tile hero-platform-tile-clone':'hero-platform-tile'}
      aria-label={isClone?undefined:`${item.name} — view marketplace solutions`}
      title={isClone?undefined:item.name}
    >
      {item.badge?renderCapabilityTileSvg(item.badge):<PlatformLogoTileSvg id={item.id}/>}
    </Link>
  );

  return <div className="hero-platform-strip" aria-label={mode.label}>
    <m.div
      key={`head-${mode.key}`}
      className="hero-platform-head"
      initial={reduceMotion?false:{opacity:0,y:8}}
      animate={{opacity:1,y:0}}
      transition={reduceMotion?{duration:0}:{duration:.34,ease:[0.22,1,0.36,1]}}
    >
      <span className="hero-platform-label">{mode.label}</span>
      <span className="hero-platform-sub">{mode.sublabel}</span>
    </m.div>
    <m.div
      key={`marquee-${mode.key}`}
      className="hero-platform-marquee"
      initial={reduceMotion?false:{opacity:.25,y:10}}
      animate={{opacity:1,y:0}}
      transition={reduceMotion?{duration:0}:{duration:.38,delay:.05,ease:[0.22,1,0.36,1]}}
    >
      <div className="hero-platform-marquee-ribbon">
        <div className="hero-platform-list">{mode.items.map(item=>renderTile(item,false))}</div>
        <div className="hero-platform-list" aria-hidden="true">{mode.items.map(item=>renderTile(item,true))}</div>
      </div>
    </m.div>
  </div>;
}
