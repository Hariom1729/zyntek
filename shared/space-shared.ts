import {z} from 'zod';
import {
  areaTypes,
  emptyLayout,
  newPosition,
  standardAddons,
  statusLabel,
  storageTypes,
  typeLabel,
  unitStates,
  type Area,
  type Layout,
  type Position,
  type Selection,
  type StorageRequirements,
  type UnitState,
} from './space-utils';

export * from './space-utils';

const id=z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/);
const short=z.string().trim().max(150);
const geometry={
  x:z.number().int().min(0).max(3900),y:z.number().int().min(0).max(2900),
  w:z.number().int().min(28).max(3600),h:z.number().int().min(28).max(2700),
  rotation:z.number().int().min(0).max(359).default(0),
};
const rate=z.number().nonnegative().max(2_000_000).multipleOf(.01);
export const positionSchema=z.object({
  code:id,type:z.enum(storageTypes),zone:short,rack:short.optional(),aisle:short.optional(),level:short.optional(),unitLabel:short.optional(),
  features:z.array(short).max(12).default([]),
  width:z.number().positive().max(500),length:z.number().positive().max(500),height:z.number().positive().max(100),
  capacity:z.number().int().positive().max(100000),weight:z.number().positive().max(1_000_000),
  daily:rate.nullable().default(null),monthly:rate, tax:z.number().min(0).max(100).nullable().default(null),
  state:z.enum(['open','unavailable','maintenance','reserved']).default('open'),media:z.string().uuid().optional(),...geometry,
});
export const areaSchema=z.object({
  id,kind:z.enum(areaTypes),label:short.min(1),color:z.string().regex(/^#[0-9a-f]{6}$/i).default('#e6e8f8'),...geometry,
});
export const layoutSchema=z.object({
  width:z.number().int().min(480).max(4000),height:z.number().int().min(360).max(3000),
  background:z.string().uuid().nullable().default(null),
  units:z.array(positionSchema).max(800),areas:z.array(areaSchema).max(120),
  seasonal:z.array(z.object({label:short.min(1),start:z.iso.date(),end:z.iso.date(),multiplier:z.number().min(.1).max(5)}).refine(row=>row.end>row.start)).max(20).default([]),
  peakPeriods:z.array(z.object({label:short.min(1),start:z.iso.date(),end:z.iso.date(),multiplier:z.number().min(.1).max(5)}).refine(row=>row.end>row.start)).max(20).default([]),
  zoneRules:z.array(z.object({zone:short.min(1),multiplier:z.number().min(.1).max(5).default(1),surcharge:rate.default(0)})).max(40).default([]),
  typeRules:z.array(z.object({type:z.enum(storageTypes),daily:rate.nullable().default(null),monthly:rate.nullable().default(null),multiplier:z.number().min(.1).max(5).default(1)})).max(16).default([]),
  sizePricing:z.object({perSqFt:rate.default(0),perCuFt:rate.default(0)}).default({perSqFt:0,perCuFt:0}),
  categoryFees:z.array(z.object({category:short.min(1),fee:rate})).max(30).default([]),
  weightFee:rate.default(0),discount:z.number().min(0).max(100).default(0),
}).superRefine((layout,ctx)=>{
  const seen=new Set<string>();
  for(const unit of layout.units) {
    if(seen.has(unit.code.toUpperCase()))ctx.addIssue({code:'custom',message:'Position IDs must be unique.',path:['units',unit.code]});
    seen.add(unit.code.toUpperCase());
  }
  for(const element of [...layout.areas,...layout.units])if(element.x+element.w>layout.width||element.y+element.h>layout.height)
    ctx.addIssue({code:'custom',message:'All positions and labels must fit inside the floor plan.',path:['units']});
});
export const rangeSchema=z.object({start:z.iso.date(),end:z.iso.date()}).refine(range=>range.end>range.start,'Choose an end date after the start date.');
export const requirementsSchema=z.object({
  pallets:z.number().int().min(0).max(10000).default(0),
  bins:z.number().int().min(0).max(10000).default(0),
  shelves:z.number().int().min(0).max(10000).default(0),
  lockers:z.number().int().min(0).max(10000).default(0),
  racks:z.number().int().min(0).max(10000).default(0),
  sqft:z.number().min(0).max(1_000_000).default(0),
  cuft:z.number().min(0).max(10_000_000).default(0),
});
export const selectionSchema=z.object({
  start:z.iso.date(),end:z.iso.date(),billing:z.enum(['daily','monthly','custom']),
  codes:z.array(id).max(40).refine(codes=>new Set(codes).size===codes.length,'Select unique positions.'),
  requirement:z.enum(storageTypes).optional(),requested:z.number().positive().max(100000).optional(),
  requirements:requirementsSchema.optional(),
  count:z.number().int().min(0).max(100000).default(0),weight:z.number().min(0).max(1000000).default(0),
  category:short.default(''),
}).refine(range=>range.end>range.start,'Choose an end date after the start date.');
export const reviewSchema=z.object({slot:id.optional(),addons:z.array(id).max(20).default([]),coupon:short.optional(),deposit:z.boolean().default(false)});
export type Review=z.infer<typeof reviewSchema>;
export const bookerSchema=z.object({
  name:short.min(2),company:short.min(1),email:z.email().max(180),phone:short.min(7),gst:short.max(20).default(''),billingAddress:z.string().trim().min(5).max(500),
  category:short.optional(),emergency:short.default(''),instructions:z.string().max(1000).default(''),documentKey:z.string().max(100).optional(),
  whatsappConsent:z.boolean().default(false),
});
export const unitOverrideSchema=z.object({
  code:id,
  daily:rate.nullable().optional(),
  monthly:rate.optional(),
  capacity:z.number().int().positive().max(100000).optional(),
  state:z.enum(['open','unavailable','maintenance','reserved']).optional(),
  tax:z.number().min(0).max(100).nullable().optional(),
});
export type UnitOverrideInput=z.infer<typeof unitOverrideSchema>;
export type {Layout,Position,Area,Selection,StorageRequirements,UnitState};
export {emptyLayout,newPosition,standardAddons,statusLabel,typeLabel,areaTypes,storageTypes,unitStates};
