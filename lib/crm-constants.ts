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

export type PopupSettings={
  enabled:boolean;
  delaySeconds:number;
  title:string;
  description:string;
  successMessage:string;
  enabledFields:PopupField[];
  requiredFields:PopupField[];
  displayPages:string[];
  adminNotificationEmail:string;
  whatsappNotificationNumber:string;
  followUpReminderDays:number;
  followUpReminderEnabled:boolean;
};

export function isIndianMobile(raw:string) {
  return /^(?:(?:\+91|91|0)[ -]?)?[6-9][0-9](?:[ -]?[0-9]){8}$/.test(raw.trim());
}

export function validatePopupQuickField(field:'name'|'phone'|'email',raw:string):string|null {
  const value=raw.trim();
  if(field==='name') {
    if(value.length<2||value.length>150)return 'Enter your full name.';
    return null;
  }
  if(field==='phone') {
    if(value.length>40||!isIndianMobile(value))return 'Enter a valid 10-digit Indian mobile number.';
    return null;
  }
  if(value.length>180||!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
    return 'Enter a valid email address.';
  }
  return null;
}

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
