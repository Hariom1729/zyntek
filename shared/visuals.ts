export type Visual = {src:string;mobile?:string;alt:string;caption?:string;managed?:boolean;fallback?:Visual};
export const visuals = {
  hero:{src:'/editorial/warehouse.webp',mobile:'/editorial/warehouse-mobile.webp',alt:'Illustrative warehouse with tall blue shelving and a brightly lit central aisle'},
  marketplace:{src:'/editorial/marketplace.webp',alt:'Marketplace operations professional working beside sample cartons'},
  catalogue:{src:'/editorial/catalogue.webp',alt:'Kraft shipping cartons with white tissue and a cobalt blue ribbon'},
  fulfillment:{src:'/editorial/fulfillment.webp',alt:'Warehouse team member scanning a parcel at a packing station'},
  assistant:{src:'/editorial/assistant.webp',alt:'Illustrated ZYNTEK Assistant wearing a blue headset'},
} satisfies Record<string,Visual>;
export const siteImageSlots = [
  ['heroMedia','Homepage hero'],['marketplaceMedia','Marketplace story'],['growthMedia','Growth services story'],['catalogueMedia','Catalogue story'],
  ['warehouseMedia','Warehouse story and gallery'],['quickCommerceMedia','Quick commerce story'],['fulfillmentMedia','Fulfillment story'],['benefitsMedia','Business benefits'],
  ['dashboardMedia','Dashboard occupancy'],['dashboardFulfillmentMedia','Dashboard fulfillment'],['dashboardAssistantMedia','Dashboard assistant'],['emptyMedia','Empty states and onboarding'],['resourcesMedia','Resources cover'],
] as const;
export const mediaKeyPattern=/^[a-z0-9-]{8,100}$/i;
