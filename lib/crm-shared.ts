import {z} from 'zod';
import {
  crmServices,
  isIndianMobile,
  popupFieldList,
  popupLanguages,
  popupDescription,
  popupSuccess,
  popupTitle,
  requiredPopupFields,
  type PopupSettings,
} from './crm-constants';

export * from './crm-constants';

export const popupFieldsSchema=z.object({
  name:z.string().trim().min(2,'Enter your full name.').max(150),
  phone:z.string().trim().max(40).refine(isIndianMobile,'Enter a valid 10-digit Indian mobile number.'),
  email:z.string().trim().max(180).pipe(z.email('Enter a valid email address.')),
  city:z.string().trim().min(1,'Enter your city.').max(120),
  state:z.string().trim().min(1,'Enter your state.').max(120),
  service:z.enum(crmServices,{error:'Select a service.'}),
  whatsapp:z.string().trim().max(40).refine(value=>!value||isIndianMobile(value),'Enter a valid Indian mobile number.').default(''),
  company:z.string().trim().max(160).default(''),
  gst:z.string().trim().max(24).default(''),
  address:z.string().trim().max(500).default(''),
  pincode:z.string().trim().refine(value=>!value||/^[1-9][0-9]{5}$/.test(value),'Enter a valid 6-digit PIN code.').default(''),
  productCategory:z.string().trim().max(160).default(''),
  skuCount:z.union([z.literal(''),z.coerce.number().int().min(0).max(10_000_000)]).optional(),
  monthlyOrders:z.union([z.literal(''),z.coerce.number().int().min(0).max(100_000_000)]).optional(),
  warehouseCapacity:z.string().trim().max(160).default(''),
  warehouseLocation:z.string().trim().max(160).default(''),
  language:z.enum(popupLanguages).or(z.literal('')).default(''),
  message:z.string().trim().max(3000).default(''),
});

export const popupSettingsSchema=z.object({
  enabled:z.boolean().default(true),
  delaySeconds:z.coerce.number().int().min(0).max(120).default(6).transform(value=>Math.max(5,Math.min(8,value))),
  title:z.string().trim().min(2).max(160).default(popupTitle),
  description:z.string().trim().min(4).max(400).default(popupDescription),
  successMessage:z.string().trim().min(4).max(400).default(popupSuccess),
  enabledFields:z.array(z.enum(popupFieldList)).min(3).default([...popupFieldList]),
  requiredFields:z.array(z.enum(popupFieldList)).default(requiredPopupFields),
  displayPages:z.array(z.string().trim().min(1).max(120)).default(['/','/services','/products','/warehouses','/warehouse-booking','/quick-commerce','/reconciliation','/calculators','/track','/about','/contact','/how-it-works','/faq','/blog','/marketplace-management','/growth-services','/fulfillment']),
  adminNotificationEmail:z.string().trim().max(180).refine(v=>!v||z.email().safeParse(v).success,'Enter a valid admin notification email.').default(''),
  whatsappNotificationNumber:z.string().trim().max(24).default(''),
  followUpReminderDays:z.coerce.number().int().min(1).max(90).default(2),
  followUpReminderEnabled:z.boolean().default(true),
});

export const defaultPopupSettings:PopupSettings=popupSettingsSchema.parse({});
