export const ASN_STATUSES=['SCHEDULED','IN_TRANSIT','AT_DOCK','RECEIVED','DISCREPANCY'] as const;
export type AsnStatus=(typeof ASN_STATUSES)[number];

export const DISPATCH_DESTINATIONS=['Amazon FBA','Flipkart FBF','Direct B2C','B2B'] as const;
export type DispatchDestination=(typeof DISPATCH_DESTINATIONS)[number];

export const DOCK_DOORS=['Dock 1','Dock 2','Dock 3','Dock 4'] as const;
export type DockDoor=(typeof DOCK_DOORS)[number];

export const DOCK_TIME_SLOTS=[
  '08:00','08:30','09:00','09:30','10:00','10:30','11:00','11:30',
  '12:00','12:30','13:00','13:30','14:00','14:30','15:00','15:30',
  '16:00','16:30','17:00','17:30','18:00','18:30','19:00','19:30',
] as const;

export const MARKETPLACE_CHANNELS=['Amazon','Flipkart','Meesho','Myntra','JioMart'] as const;
export type MarketplaceChannel=(typeof MARKETPLACE_CHANNELS)[number];

export type GatePassClientData={
  id:string;
  type:'booking'|'asn'|'dock';
  ref:string;
  warehouse:string;
  warehouseName:string;
  holder:string;
  bays:string[];
  dockWindow?:string;
  vehicle?:string;
  validFrom:string;
  validUntil:string;
  token:string;
};

export type AsnItem={
  sku:string;
  title:string;
  expectedQty:number;
  receivedQty?:number;
  cartons:number;
  position:string;
  batchCode?:string;
  expiryDate?:string;
};

export type AsnRecord={
  key:string;
  warehouse:string;
  warehouseName:string;
  bookingKey:string;
  ownerId:string;
  company:string;
  status:AsnStatus;
  cartonCount:number;
  vehicleNumber?:string;
  awbNumber?:string;
  expectedArrival:string;
  dockKey?:string;
  dockWindow?:string;
  bays:string[];
  items:AsnItem[];
  gatePass?:GatePassClientData;
  receivedAt?:string;
  receivedBy?:string;
  note?:string;
  createdAt?:string;
};

export type DispatchRecord={
  key:string;
  warehouse:string;
  warehouseName:string;
  bookingKey:string;
  ownerId:string;
  company:string;
  destinationType:DispatchDestination;
  courier:string;
  destinationAddress?:string;
  status:'REQUESTED'|'PACKED'|'DISPATCHED';
  dockKey?:string;
  dockWindow?:string;
  items:Array<{sku:string;title:string;position:string;quantity:number}>;
  gatePass?:GatePassClientData;
  createdAt?:string;
};

export type DockAppointmentRecord={
  key:string;
  warehouse:string;
  warehouseName:string;
  dock:string;
  date:string;
  startTime:string;
  endTime:string;
  durationMinutes:number;
  direction:'inbound'|'outbound';
  vehicleNumber:string;
  driverName?:string;
  reference?:string;
  company:string;
  ownerId?:string;
  status:'SCHEDULED'|'CHECKED_IN'|'CHECKED_OUT'|'CANCELLED';
  checkedInAt?:string;
  checkedOutAt?:string;
  gatePass?:GatePassClientData;
};

export type SellerInventoryRow={
  id:string;
  warehouse:string;
  warehouseName:string;
  bookingKey:string;
  position:string;
  zone:string;
  rack:string;
  bayPath:string;
  capacityUnits:number;
  sku:string;
  title:string;
  category?:string;
  received:number;
  returned:number;
  dispatched:number;
  damaged:number;
  available:number;
  reorder:number;
  lowStock:boolean;
  batchCode?:string;
  expiryDate?:string;
  updatedAt:string;
};

export type RestockAlert={
  id:string;
  warehouse:string;
  warehouseName:string;
  sku:string;
  title:string;
  available:number;
  reorder:number;
  dailyVelocity:number;
  daysOfCover:number;
  topChannel:string;
  recommendedRestockQty:number;
  severity:'critical'|'warning';
  message:string;
};

export type CapacityAlert={
  id:string;
  warehouse:string;
  warehouseName:string;
  zone:string;
  storedUnits:number;
  capacityUnits:number;
  utilizationPct:number;
  recommendedExtraBays:number;
  deepLink:string;
  message:string;
};
