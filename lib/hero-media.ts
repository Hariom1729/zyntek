import type {Visual} from './visuals';

export type HomepageSlide={
  id:string;
  src:string;
  alt:string;
  eyebrow:string;
  title:string;
  subtitle:string;
  icon:'warehouse'|'inbound'|'packing'|'marketplace'|'storage'|'dispatch';
  metricBadge?:string;
  cta?:{label:string;href:string};
  objectPosition?:string;
  mobileSrc?:string;
  fallback?:Pick<Visual,'src'|'alt'>;
};

const photo=(asset:string)=>'/photography/home-showcase/'+asset+'.webp';

export const HERO_SLIDES:readonly HomepageSlide[]=[
  {
    id:'fulfillment',src:photo('high-bay-fulfillment'),alt:'A wide aisle between tall racks of boxed inventory and pallets',
    eyebrow:'Warehouse & fulfillment',title:'From inbound to dispatch.',subtitle:'Storage, order preparation, and dispatch in one workflow.',icon:'warehouse',
  },
  {
    id:'inbound',src:photo('inbound-scan'),alt:'A warehouse worker holding a handheld scanner beside storage drums',
    eyebrow:'Inbound & quality control',title:'Check each delivery on arrival.',subtitle:'Verify incoming stock before assigning it to storage.',icon:'inbound',objectPosition:'62% center',
  },
  {
    id:'pick-pack',src:photo('order-packing'),alt:'Hands sealing a cardboard shipping box at a packing station',
    eyebrow:'Pick, pack & dispatch',title:'Ready for the next order.',subtitle:'Pick the right items and pack them for safe transit.',icon:'packing',
  },
  {
    id:'marketplace',src:photo('seller-dashboard'),alt:'An online seller reviewing charts on a laptop next to shipping cartons',
    eyebrow:'Marketplace account management',title:'Manage selling across channels.',subtitle:'Bring listings, orders, and account operations together.',icon:'marketplace',
  },
  {
    id:'storage',src:photo('dedicated-racks'),alt:'Open aisle between blue and yellow racks filled with organized inventory',
    eyebrow:'Dedicated storage units',title:'Choose space for your stock.',subtitle:'Check live availability and book positions on the floor plan.',icon:'storage',
  },
  {
    id:'delivery',src:photo('delivery-dispatch'),alt:'A delivery worker loading cartons into a van beside a warehouse',
    eyebrow:'Pan-India logistics & delivery',title:'Move orders across India.',subtitle:'Prepare parcels for carrier handoff and onwards delivery.',icon:'dispatch',objectPosition:'42% center',
  },
];

export const OPERATIONS_SLIDES:readonly HomepageSlide[]=[
  {
    id:'warehouse-floor',src:photo('warehouse-floor'),alt:'Warehouse workers beside a forklift in a tall, stocked aisle',
    eyebrow:'Warehouse operations',title:'Space to grow into.',subtitle:'Store inventory in organized zones with a clear view of available positions.',icon:'warehouse',
    cta:{label:'Explore warehouses',href:'/warehouses'},
  },
  {
    id:'receiving',src:photo('intake-checks'),alt:'Two workers reviewing a clipboard in front of warehouse racks',
    eyebrow:'Receiving',title:'Verify stock as it comes in.',subtitle:'Match quantities and check condition at intake, before goods reach the shelves.',icon:'inbound',
    cta:{label:'Explore fulfillment',href:'/fulfillment'},
  },
  {
    id:'inventory',src:photo('inventory-bins'),alt:'A worker sorting inventory in an aisle of blue storage bins',
    eyebrow:'Stock visibility',title:'Know where each item lives.',subtitle:'Organize stock by zone and keep inventory records current.',icon:'storage',
    cta:{label:'View inventory services',href:'/services/inventory-management'},
  },
  {
    id:'picking',src:photo('order-picking'),alt:'Two workers and a pallet jack viewed from above between storage racks',
    eyebrow:'Order picking',title:'Find and prepare the right items.',subtitle:'Pick from assigned storage positions and check items before packing.',icon:'packing',
    cta:{label:'View pick and pack',href:'/services/pick-and-pack-service'},
  },
  {
    id:'packing',src:photo('parcel-prep'),alt:'A person sealing a barcoded parcel with packing tape',
    eyebrow:'Parcel preparation',title:'Pack for the journey.',subtitle:'Secure items, apply labels, and prepare each parcel for handoff.',icon:'packing',
    cta:{label:'Explore fulfillment',href:'/fulfillment'},
  },
  {
    id:'seller-desk',src:photo('seller-workspace'),alt:'An online seller working at a laptop and label printer beside cartons',
    eyebrow:'Seller operations',title:'Connect your catalogue to fulfillment.',subtitle:'Coordinate marketplace activity with the team handling your stock.',icon:'marketplace',
    cta:{label:'View marketplace services',href:'/marketplace-management'},
  },
  {
    id:'handoff',src:photo('carrier-handoff'),alt:'Warehouse workers loading cardboard boxes into a delivery van',
    eyebrow:'Carrier handoff',title:'Make dispatch easy to track.',subtitle:'Keep shipments organized as parcels move from storage to the carrier.',icon:'dispatch',
    cta:{label:'View dispatch services',href:'/services/dispatch-management'},
  },
  {
    id:'freight',src:photo('freight-dock'),alt:'A freight truck with a red trailer parked at an open loading dock',
    eyebrow:'Logistics',title:'Plan the next shipment.',subtitle:'Choose storage and receiving dates around your dispatch schedule.',icon:'dispatch',
    cta:{label:'Book a slot',href:'/warehouse-booking'},
  },
];

export function homepageHeroSlides(override?:Visual,usedPhotos:readonly (string|undefined)[]=[]) {
  if(!override||[override.src,override.mobile].some(src=>src&&usedPhotos.includes(src))||[...HERO_SLIDES,...OPERATIONS_SLIDES].some(slide=>slide.src===override.src))return HERO_SLIDES;
  const [first,...rest]=HERO_SLIDES;
  return [{...first,src:override.src,alt:override.alt||first.alt,mobileSrc:override.mobile,fallback:{src:first.src,alt:first.alt}},...rest];
}
