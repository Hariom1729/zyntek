import type {Visual} from './visuals';

export type HomepageSlide={
  id:string;
  src:string;
  alt:string;
  eyebrow:string;
  title:string;
  subtitle:string;
  cta?:{label:string;href:string};
  objectPosition?:string;
  mobileSrc?:string;
  fallback?:Pick<Visual,'src'|'alt'>;
};

const photo=(asset:string)=>'/photography/home-showcase/'+asset+'.webp';
const render3d=(asset:string)=>'/photography/hero-3d/'+asset+'.webp';

export const HERO_3D_SLIDES:readonly HomepageSlide[]=[
  {
    id:'warehouse-aisle-3d',src:render3d('warehouse-aisle-3d'),alt:'3D architectural render of high-bay warehouse racking aisles with warm overhead lighting',
    eyebrow:'3D Facility View',title:'High-bay automated racking.',subtitle:'Multi-tier pallet storage engineered for high-throughput e-commerce.',
  },
  {
    id:'robotics-sorting-3d',src:render3d('robotics-sorting-3d'),alt:'3D render of autonomous fulfillment robots transporting stacked sorting totes along conveyor lines',
    eyebrow:'3D Automation',title:'Autonomous tote routing.',subtitle:'Coordinated robotics and conveyor zones for rapid order consolidation.',
  },
  {
    id:'smart-mezzanine-3d',src:render3d('smart-mezzanine-3d'),alt:'3D isometric cutaway render of a three-level smart mezzanine warehouse with spiral conveyor chute and dock bays',
    eyebrow:'3D Floor Plan',title:'Multi-level mezzanine fulfillment.',subtitle:'Vertical pick tiers, spiral chutes, and direct loading dock connectivity.',
  },
  {
    id:'packing-station-3d',src:render3d('packing-station-3d'),alt:'3D studio render of a steel e-commerce packing station with cartons, tape dispenser, scanner, and label printer',
    eyebrow:'3D Pack Station',title:'Precision pack & dispatch desks.',subtitle:'Dedicated scan-verify-seal stations for damage-free parcel handoff.',
  },
  {
    id:'loading-dock-3d',src:render3d('loading-dock-3d'),alt:'3D architectural render of cargo vans and box trucks docked at glass-and-concrete fulfillment bays at golden hour',
    eyebrow:'3D Dispatch Hub',title:'Multi-bay carrier loading docks.',subtitle:'Direct bay staging for regional line-haul and same-day dispatch fleets.',
  },
  {
    id:'supply-network-3d',src:render3d('supply-network-3d'),alt:'3D isometric diorama of an interconnected e-commerce fulfillment hub with storage domes and fleet lanes',
    eyebrow:'3D Network Architecture',title:'Unified fulfillment network.',subtitle:'Synchronized storage, ambient zones, and outbound fleet routing.',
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

export const HERO_SLIDES:readonly HomepageSlide[]=[...LEAD_SLIDES,...OPERATIONS_SLIDES];

export function homepageHeroSlides(override?:Visual,usedPhotos:readonly (string|undefined)[]=[]) {
  if(!override||[override.src,override.mobile].some(src=>src&&(usedPhotos.includes(src)||HERO_SLIDES.some(slide=>slide.src===src))))return HERO_SLIDES;
  const first=HERO_SLIDES[0];
  return [{
    ...first,id:'configured-hero',src:override.src,alt:override.alt||first.alt,title:override.alt||first.title,
    mobileSrc:override.mobile,fallback:{src:first.src,alt:first.alt},
  },...HERO_SLIDES];
}
