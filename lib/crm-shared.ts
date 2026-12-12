import {z} from 'zod';

export const crmServices=[
  'Warehouse storage',
  'Inventory management',
  'Pick and pack',
  'Order fulfillment',
  'Product listing',
  'Marketplace account management',
  'Dispatch management',
  'Return management',
  'Other',
] as const;

export const leadStatuses=[
  'new',
  'contacted',
  'follow_up_required',
  'qualified',
  'quote_sent',
  'booking_started',
  'converted',
  'not_interested',
  'closed',
] as const;
export type LeadStatus=typeof leadStatuses[number];

export const leadStatusLabel:Record<LeadStatus,string>={
  new:'New',
  contacted:'Contacted',
  follow_up_required:'Follow-up required',
  qualified:'Qualified',
  quote_sent:'Quote sent',
  booking_started:'Booking started',
  converted:'Converted',
  not_interested:'Not interested',
  closed:'Closed',
};

export const crmActivityEvents=[
  'popup_opened',
  'form_started',
  'form_submitted',
  'service_viewed',
  'product_viewed',
  'warehouse_map_opened',
  'booking_started',
  'payment_started',
  'payment_completed',
  'chatbot_opened',
  'whatsapp_clicked',
  'site_visit_requested',
  'grader_submitted',
  'free_audit_submitted',
  'customer_contacted',
  'lead_status_changed',
  'note_added',
] as const;
export type CrmActivityEvent=typeof crmActivityEvents[number];

export const popupFieldList=[
  'name',
  'email',
  'phone',
  'whatsapp',
  'company',
  'address',
  'city',
  'state',
  'pincode',
  'gst',
  'service',
  'productCategory',
  'skuCount',
  'warehouseCapacity',
  'warehouseLocation',
  'language',
  'monthlyOrders',
  'message',
] as const;
export type PopupField=typeof popupFieldList[number];

export const popupFieldLabels:Record<PopupField,string>={
  name:'Full name',
  email:'Email address',
  phone:'Phone number',
  whatsapp:'WhatsApp number',
  company:'Company name',
  address:'Complete address',
  city:'City',
  state:'State',
  pincode:'Pincode',
  gst:'GST number',
  service:'Required service',
  productCategory:'Product category',
  skuCount:'Number of products / SKUs',
  warehouseCapacity:'Required warehouse capacity',
  warehouseLocation:'Preferred warehouse location',
  language:'Preferred language',
  monthlyOrders:'Monthly order volume',
  message:'Additional requirements',
};

export const requiredPopupFields:PopupField[]=['name','phone','email','city','state','service'];
export const popupLanguages=['English','Hindi','Bengali','Tamil','Telugu','Kannada','Other'] as const;
export const popupTitle='Get Your Free Warehouse Consultation';
export const popupDescription='Tell us about your business and our team will help you choose the right storage and fulfillment solution.';
export const popupSuccess='Thank you. Our warehouse team will contact you shortly.';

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

export function isIndianMobile(raw:string) {
  return /^(?:(?:\+91|91|0)[ -]?)?[6-9][0-9](?:[ -]?[0-9]){8}$/.test(raw.trim());
}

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
export type PopupSettings=z.infer<typeof popupSettingsSchema>;

export const defaultPopupSettings:PopupSettings=popupSettingsSchema.parse({});

export function normalizePhone(raw:string) {
  const digits=raw.replace(/\D/g,'');
  return digits.length>10?digits.slice(-10):digits;
}

export function isPopupExcludedPath(pathname:string) {
  if(!pathname)return true;
  if(/^\/(?:login|register|cart|admin|account|seller)(?:\/|$)/.test(pathname))return true;
  if(/(?:^|\/)(?:checkout|payment|confirmation)(?:\/|$)/.test(pathname))return true;
  if(/^\/(?:warehouse-booking|warehouses)\/[^/]+\/map(?:\/|$)/.test(pathname))return true;
  return false;
}

export function isPopupAllowedOnPath(pathname:string,displayPages:string[]) {
  if(isPopupExcludedPath(pathname))return false;
  if(!displayPages.length)return false;
  return displayPages.some(rule=>{
    const clean=rule.trim();
    if(!clean)return false;
    if(clean==='/')return pathname==='/';
    return pathname===clean||pathname.startsWith(clean+'/');
  });
}
