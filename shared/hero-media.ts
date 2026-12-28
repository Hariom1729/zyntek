import type {Visual} from './visuals';

export type HomepageSlide={
  id:string;
  src:string;
  alt:string;
  eyebrow:string;
  title:string;
  titleAccent?:string;
  subtitle:string;
  highlights?:readonly string[];
  cta?:{label:string;href:string};
  secondaryCta?:{label:string;href:string};
  objectPosition?:string;
  mobileSrc?:string;
  fallback?:Pick<Visual,'src'|'alt'>;
};

const photo=(asset:string)=>'/photography/home-showcase/'+asset+'.webp';
const render3d=(asset:string)=>'/photography/hero-3d/'+asset+'.webp';

export const HERO_3D_SLIDES:readonly HomepageSlide[]=[
  {
    id:'warehouse-aisle-3d',src:render3d('warehouse-aisle-3d'),alt:'3D architectural render of high-bay warehouse racking aisles with warm overhead lighting',
    eyebrow:'3D Facility View',title:'High-Bay Automated Racking & Live Stock Control.',titleAccent:'Live Stock Control.',
    subtitle:'Multi-tier pallet storage engineered for high-throughput marketplace & quick-commerce brands.',
    highlights:['Dedicated high-bay & mezzanine slotting','Modular aisle & bay coordinate tracking','Real-time warehouse occupancy sync'],
    cta:{label:'Book a Warehouse Slot',href:'/warehouse-booking'},
    secondaryCta:{label:'Explore Warehouses',href:'/warehouses'},
  },
  {
    id:'robotics-sorting-3d',src:render3d('robotics-sorting-3d'),alt:'3D render of autonomous fulfillment robots transporting stacked sorting totes along conveyor lines',
    eyebrow:'3D Automation',title:'Autonomous Tote Routing & Fast Order Sorting.',titleAccent:'Fast Order Sorting.',
    subtitle:'Coordinated sorting zones and scan-verified conveyors built for same-day courier cutoffs.',
    highlights:['Wave picking & tote consolidation','Barcode scan-verify at pack stations','Lower mis-ship & cancellation rates'],
    cta:{label:'Explore Fulfillment Services',href:'/fulfillment'},
    secondaryCta:{label:'View Operations',href:'/services/order-processing'},
  },
  {
    id:'smart-mezzanine-3d',src:render3d('smart-mezzanine-3d'),alt:'3D isometric cutaway render of a multi-tier smart mezzanine warehouse with spiral conveyor chute and dock bays',
    eyebrow:'3D Floor Plan',title:'Multi-Level Mezzanine & Dock Bay Fulfillment.',titleAccent:'Dock Bay Fulfillment.',
    subtitle:'Vertical pick tiers, rapid chute sorting, and direct scheduled loading dock connectivity.',
    highlights:['QR-gated dock appointment scheduling','Fast-moving SKU mezzanine slotting','Seamless Amazon FBA & Flipkart FBF prep'],
    cta:{label:'Book a Warehouse Slot',href:'/warehouse-booking'},
    secondaryCta:{label:'How It Works',href:'/how-it-works'},
  },
  {
    id:'packing-station-3d',src:render3d('packing-station-3d'),alt:'3D studio render of a steel e-commerce packing station with cartons, tape dispenser, scanner, and label printer',
    eyebrow:'3D Pack Station',title:'Precision Scan-Verify & Dispatch Workstations.',titleAccent:'Dispatch Workstations.',
    subtitle:'Dedicated packing benches equipped for damage-free wrapping, GST labeling, and courier handoff.',
    highlights:['Direct thermal shipping label rolls','Double-wall kraft carton packing SOPs','Photo & weigh-scale audit trail'],
    cta:{label:'Explore Packing Services',href:'/services/pick-and-pack-service'},
    secondaryCta:{label:'Shop Packing Supplies',href:'/products'},
  },
  {
    id:'loading-dock-3d',src:render3d('loading-dock-3d'),alt:'3D architectural render of cargo vans and box trucks docked at glass-and-concrete fulfillment bays at golden hour',
    eyebrow:'3D Dispatch Hub',title:'Multi-Bay Carrier Docks & Regional Line-Haul.',titleAccent:'Regional Line-Haul.',
    subtitle:'Direct bay staging for regional line-haul, dark-store replenishment, and national D2C dispatch.',
    highlights:['Regional SLA & dispatch cutoff discipline','Instant dock check-in with signed QR','Daily pickup across major carriers'],
    cta:{label:'View Carrier Dispatch',href:'/services/dispatch-management'},
    secondaryCta:{label:'Contact Logistics Team',href:'/contact'},
  },
  {
    id:'supply-network-3d',src:render3d('supply-network-3d'),alt:'3D isometric diorama of an interconnected e-commerce fulfillment hub with storage domes and fleet lanes',
    eyebrow:'3D Network Architecture',title:'Unified Marketplace & Storage Command Network.',titleAccent:'Command Network.',
    subtitle:'Synchronized bay storage, quick-commerce replenishment, reconciliation, and outbound dispatch in one hub.',
    highlights:['Single dashboard for bays & payouts','Dedicated operations & growth pods','Transparent GST billing & clear terms'],
    cta:{label:'Get a Free Seller Audit',href:'/marketplace-management'},
    secondaryCta:{label:'Explore Products',href:'/products'},
  },
];

export const LEAD_SLIDES:readonly HomepageSlide[]=[
  {
    id:'fulfillment',src:photo('high-bay-fulfillment'),alt:'A wide aisle between tall racks of boxed inventory and pallets',
    eyebrow:'Warehouse & fulfillment',title:'From inbound to dispatch.',subtitle:'Storage, order preparation, and dispatch in one workflow.',
  },
  {
    id:'inbound',src:photo('inbound-scan'),alt:'A warehouse worker holding a handheld scanner beside storage drums',
    eyebrow:'Inbound & quality control',title:'Check each delivery on arrival.',subtitle:'Verify incoming stock before assigning it to storage.',objectPosition:'62% center',
  },
  {
    id:'pick-pack',src:photo('order-packing'),alt:'Hands sealing a cardboard shipping box at a packing station',
    eyebrow:'Pick, pack & dispatch',title:'Ready for the next order.',subtitle:'Pick the right items and pack them for safe transit.',
  },
  {
    id:'marketplace',src:photo('seller-dashboard'),alt:'An online seller reviewing charts on a laptop next to shipping cartons',
    eyebrow:'Marketplace account management',title:'Manage selling across channels.',subtitle:'Bring listings, orders, and account operations together.',
  },
  {
    id:'storage',src:photo('dedicated-racks'),alt:'Open aisle between blue and yellow racks filled with organized inventory',
    eyebrow:'Dedicated storage units',title:'Choose space for your stock.',subtitle:'Check live availability and book positions on the floor plan.',
  },
  {
    id:'delivery',src:photo('delivery-dispatch'),alt:'A delivery worker loading cartons into a van beside a warehouse',
    eyebrow:'Pan-India logistics & delivery',title:'Move orders across India.',subtitle:'Prepare parcels for carrier handoff and onwards delivery.',objectPosition:'42% center',
  },
];

export const OPERATIONS_SLIDES:readonly HomepageSlide[]=[
  {
    id:'warehouse-floor',src:photo('warehouse-floor'),alt:'Warehouse workers beside a forklift in a tall, stocked aisle',
    eyebrow:'Warehouse operations',title:'Space to grow into.',subtitle:'Store inventory in organized zones with a clear view of available positions.',
    cta:{label:'Explore warehouses',href:'/warehouses'},
  },
  {
    id:'receiving',src:photo('intake-checks'),alt:'Two workers reviewing a clipboard in front of warehouse racks',
    eyebrow:'Receiving',title:'Verify stock as it comes in.',subtitle:'Match quantities and check condition at intake, before goods reach the shelves.',
    cta:{label:'Explore fulfillment',href:'/fulfillment'},
  },
  {
    id:'inventory',src:photo('inventory-bins'),alt:'A worker sorting inventory in an aisle of blue storage bins',
    eyebrow:'Stock visibility',title:'Know where each item lives.',subtitle:'Organize stock by zone and keep inventory records current.',
    cta:{label:'View inventory services',href:'/services/inventory-management'},
  },
  {
    id:'picking',src:photo('order-picking'),alt:'Two workers and a pallet jack viewed from above between storage racks',
    eyebrow:'Order picking',title:'Find and prepare the right items.',subtitle:'Pick from assigned storage positions and check items before packing.',
    cta:{label:'View pick and pack',href:'/services/pick-and-pack-service'},
  },
  {
    id:'packing',src:photo('parcel-prep'),alt:'A person sealing a barcoded parcel with packing tape',
    eyebrow:'Parcel preparation',title:'Pack for the journey.',subtitle:'Secure items, apply labels, and prepare each parcel for handoff.',
    cta:{label:'Explore fulfillment',href:'/fulfillment'},
  },
  {
    id:'seller-desk',src:photo('seller-workspace'),alt:'An online seller working at a laptop and label printer beside cartons',
    eyebrow:'Seller operations',title:'Connect your catalogue to fulfillment.',subtitle:'Coordinate marketplace activity with the team handling your stock.',
    cta:{label:'View marketplace services',href:'/marketplace-management'},
  },
  {
    id:'handoff',src:photo('carrier-handoff'),alt:'Warehouse workers loading cardboard boxes into a delivery van',
    eyebrow:'Carrier handoff',title:'Make dispatch easy to track.',subtitle:'Keep shipments organized as parcels move from storage to the carrier.',
    cta:{label:'View dispatch services',href:'/services/dispatch-management'},
  },
  {
    id:'freight',src:photo('freight-dock'),alt:'A freight truck with a red trailer parked at an open loading dock',
    eyebrow:'Logistics',title:'Plan the next shipment.',subtitle:'Choose storage and receiving dates around your dispatch schedule.',
    cta:{label:'Book a slot',href:'/warehouse-booking'},
  },
];

const banner=(asset:string)=>'/photography/hero-banner/'+asset+'.webp';

export const HERO_BANNER_SLIDES:readonly HomepageSlide[]=[
  {
    id:'hero-marketplace',
    src:banner('fulfillment-operations-hub'),
    alt:'Twilight fulfillment operations floor with warm-lit charcoal shelving holding neat kraft cartons beside glass office bays',
    eyebrow:'Marketplace Execution Desk',
    title:'Scale Multi-Channel Sales Without Ops Bottlenecks.',
    titleAccent:'Without Ops Bottlenecks.',
    subtitle:'Dedicated catalog optimization, ad spend governance, and daily compliance tracking built for growing Indian D2C brands.',
    highlights:[
      'Daily catalog health & buy-box monitoring',
      'Structured A+ visuals & keyword discipline',
      'Dedicated channel specialists across pods',
    ],
    cta:{label:'Explore Marketplace Ops',href:'/marketplace-management'},
    secondaryCta:{label:'Book Strategy Call',href:'/contact'},
  },
  {
    id:'hero-quick-commerce',
    src:banner('dark-store-dispatch'),
    alt:'Urban quick-commerce micro-fulfillment dark store hub with steel pick-bins and electric cargo pods at glass loading bays',
    eyebrow:'Quick Commerce Network',
    title:'Launch Dark-Store Fulfillment Across Rapid Zones.',
    titleAccent:'Across Rapid Zones.',
    subtitle:'Move inventory smoothly from regional mother hubs into quick-delivery lanes with FEFO batch tracking and dock precision.',
    highlights:[
      'Mother-hub staging & rapid replenishment',
      'Batch-coded expiry & FEFO barcode discipline',
      'Channel margin calculators across rapid apps',
    ],
    cta:{label:'Explore Quick Commerce',href:'/quick-commerce'},
    secondaryCta:{label:'Open Margin Calculators',href:'/calculators'},
  },
  {
    id:'hero-warehouse-booking',
    src:banner('bay-corridor-hero'),
    alt:'Architectural high-bay warehouse corridor with charcoal pallet racking and warm gold floor strip lighting',
    eyebrow:'Interactive Bay Storage',
    title:'Reserve Mapped Pallet & Rack Space On Demand.',
    titleAccent:'Space On Demand.',
    subtitle:'Inspect live warehouse floor plans interactively, lock conflict-free monthly storage bays, and download instant GST invoices.',
    highlights:[
      'Interactive zone, aisle & rack capacity maps',
      'Conflict-free bay holds & digital gate passes',
      'Transparent monthly slabs & GST invoicing',
    ],
    cta:{label:'Book a Warehouse Slot',href:'/warehouse-booking'},
    secondaryCta:{label:'Inspect Facilities',href:'/warehouses'},
  },
  {
    id:'hero-reconciliation',
    src:banner('reconciliation-command'),
    alt:'Operations analytics studio overlooking an active logistics fulfillment dock with handheld scanner and sealed cartons',
    eyebrow:'Settlement & Audit Desk',
    title:'Protect Unit Economics With Line-Item Reconciliation.',
    titleAccent:'Line-Item Reconciliation.',
    subtitle:'Match every marketplace payout against order manifests, shipping weight tiers, ad deductions, and unpaid return tickets.',
    highlights:[
      'Automated settlement vs. tax invoice checks',
      'Weight-tier overcharge & claim recovery',
      'SKU-level contribution after channel fees',
    ],
    cta:{label:'Open Reconciliation Desk',href:'/reconciliation'},
    secondaryCta:{label:'Request Seller Audit',href:'/contact'},
  },
  {
    id:'hero-packaging',
    src:banner('commercial-packaging-hero'),
    alt:'Brushed stainless packing bench arranged with kraft corrugated cartons, thermal label rolls, black mailers, and tape dispenser',
    eyebrow:'Commercial Supply Store',
    title:'Equip Dispatch Floors With Spec-Grade Packaging.',
    titleAccent:'Spec-Grade Packaging.',
    subtitle:'Stock crush-tested corrugated boxes, smudge-proof thermal labels, and void-seal courier bags with commercial slab pricing.',
    highlights:[
      'Heavy-duty corrugated cartons & mailers',
      'Direct thermal labels & barcode gear',
      'Bulk dispatch rates & GST commercial bills',
    ],
    cta:{label:'Shop Packaging Store',href:'/products'},
    secondaryCta:{label:'Request Bulk Pricing',href:'/contact'},
  },
];

export const HERO_SLIDES:readonly HomepageSlide[]=[...LEAD_SLIDES,...OPERATIONS_SLIDES];

export function homepageHeroSlides(override?:Visual,usedPhotos:readonly (string|undefined)[]=[]) {
  if(!override||[override.src,override.mobile].some(src=>src&&(usedPhotos.includes(src)||HERO_SLIDES.some(slide=>slide.src===src))))return HERO_SLIDES;
  const first=HERO_SLIDES[0];
  return [{
    ...first,id:'configured-hero',src:override.src,alt:override.alt||first.alt,title:override.alt||first.title,
    mobileSrc:override.mobile,fallback:{src:first.src,alt:first.alt},
  },...HERO_SLIDES];
}
