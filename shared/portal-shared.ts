export const STAFF_ROLES=[
  'super-admin',
  'operations-manager',
  'warehouse-manager',
  'sales-manager',
  'content-manager',
  'support-agent',
  'finance-manager',
] as const;

export const SELLER_VERIFICATION_STATUSES=[
  'UNVERIFIED',
  'PENDING_REVIEW',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
] as const;
export type SellerVerificationStatus=(typeof SELLER_VERIFICATION_STATUSES)[number];

export const SELLER_STATUS_LABEL:Record<SellerVerificationStatus,string>={
  UNVERIFIED:'Unverified',
  PENDING_REVIEW:'Pending Review',
  VERIFIED:'Verified Seller',
  REJECTED:'Changes Requested',
  SUSPENDED:'Suspended',
};

export const BUSINESS_TYPES=[
  'Proprietorship',
  'Partnership',
  'LLP',
  'Private Limited',
  'Public Limited',
  'D2C Brand / Manufacturer',
] as const;

export const SELLER_MARKETPLACES=['Amazon','Flipkart','Meesho','Myntra','JioMart'] as const;

export const GSTIN_REGEX=/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_REGEX=/^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function isAdminRole(role?:string):boolean {
  if(!role)return false;
  return (STAFF_ROLES as readonly string[]).includes(role);
}

export function isSellerRole(role?:string):boolean {
  return (role??'').toLowerCase()==='seller';
}

export function isCustomerRole(role?:string):boolean {
  const r=(role??'').toLowerCase();
  return !r||r==='customer';
}

export function homePathForRole(role?:string):string {
  if(isAdminRole(role))return '/admin';
  if(isSellerRole(role))return '/seller';
  return '/account';
}

export function isPathAllowedForRole(path:string,role?:string):boolean {
  if(!/^\/(?!\/)[^\\\s]*$/.test(path))return false;
  if(path.startsWith('/admin'))return isAdminRole(role);
  if(path.startsWith('/seller'))return isSellerRole(role)||isAdminRole(role);
  return true;
}

export function roleLabel(role?:string):string {
  if(isAdminRole(role)){
    if(role==='super-admin')return 'Owner / Admin';
    return (role??'Staff').replaceAll('-',' ').replace(/\b\w/g,c=>c.toUpperCase());
  }
  if(isSellerRole(role))return 'Seller';
  return 'Customer';
}

export function portalHeaderInfo(role?:string):{href:string;label:string;badge:string} {
  if(isAdminRole(role))return {href:'/admin',label:'Admin Panel',badge:'Admin'};
  if(isSellerRole(role))return {href:'/seller',label:'Seller Hub',badge:'Seller'};
  return {href:'/account',label:'My Account',badge:'Customer'};
}

export type SellerDocumentMeta={
  key:string;
  name:string;
  url:string;
  uploadedAt:string;
};

export type SellerProfileDto={
  id:string;
  userId:string;
  businessName:string;
  gstin:string|null;
  panMasked:string|null;
  businessType:string;
  registeredAddress:string|null;
  marketplaces:string[];
  warehouseCity:string|null;
  verificationStatus:SellerVerificationStatus;
  verificationNotes:string|null;
  verifiedByUserId:string|null;
  verifiedAt:string|null;
  documents:SellerDocumentMeta[];
  createdAt:string;
  updatedAt:string;
};
