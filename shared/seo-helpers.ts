/** Pure, client-safe SEO helpers for metadata, robots/noindex rules, and JSON-LD generation. */
import {CALCULATOR_PLATFORM_SLUGS} from './marketplace-catalog';
import {PDF_TOOL_SLUGS} from './pdf-tools-catalog';

export const PUBLIC_STATIC_SITEMAP_PATHS=[
  '/',
  '/services',
  '/marketplace-management',
  '/growth-services',
  '/fulfillment',
  '/quick-commerce',
  '/reconciliation',
  '/warehouse-booking',
  '/warehouses',
  '/products',
  '/calculators',
  ...CALCULATOR_PLATFORM_SLUGS.map(slug=>`/calculators/${slug}` as const),
  '/tools',
  ...PDF_TOOL_SLUGS.map(slug=>`/tools/${slug}` as const),
  '/about',
  '/how-it-works',
  '/faq',
  '/contact',
  '/blog',
  '/track',
  '/ecommerce-services-india',
  '/warehouse-services-ranchi',
] as const;

export const PRIVATE_NOINDEX_PREFIXES=[
  '/account',
  '/seller',
  '/admin',
  '/login',
  '/register',
  '/cart',
  '/checkout',
  '/warehouse-booking/checkout',
  '/warehouse-booking/confirmation',
] as const;

export const ROBOTS_DISALLOW_PATHS=[
  '/api/',
  '/admin/',
  '/account/',
  '/seller/',
  '/checkout',
  '/cart',
  '/login',
  '/register',
  '/warehouse-booking/checkout',
  '/warehouse-booking/confirmation',
] as const;

export function resolveSiteBaseUrl():string {
  return process.env.NEXT_PUBLIC_SITE_URL||process.env.APP_URL||'http://localhost:3000';
}

export function resolveAbsoluteUrl(path:string,baseUrl=resolveSiteBaseUrl()):string {
  return new URL(path,baseUrl).href;
}

export function isPrivateNoindexPath(pathname:string):boolean {
  const normalized=pathname.startsWith('/')?pathname:`/${pathname}`;
  return PRIVATE_NOINDEX_PREFIXES.some(
    prefix=>normalized===prefix||normalized.startsWith(`${prefix}/`),
  );
}

export function serializeJsonLd(items:unknown[]):string {
  return JSON.stringify({'@context':'https://schema.org','@graph':items}).replace(/</g,'\\u003c');
}

export function buildBaseCompanyGraph({
  brand,
  email,
  phone,
  address,
  baseUrl=resolveSiteBaseUrl(),
}:{
  brand:string;
  email?:string;
  phone?:string;
  address?:string;
  baseUrl?:string;
}) {
  const url=(p:string)=>resolveAbsoluteUrl(p,baseUrl);
  return [
    {
      '@type':['Organization','LocalBusiness'],
      '@id':url('/#business'),
      name:brand,
      url:url('/'),
      ...(email?{email}:{}),
      ...(phone?{telephone:phone}:{}),
      ...(address?{address:{'@type':'PostalAddress',streetAddress:address,addressCountry:'IN'}}:{}),
    },
    {
      '@type':'WebSite',
      name:brand,
      url:url('/'),
    },
  ];
}

export function buildBreadcrumbNode(
  items:Array<{name:string;path:string}>,
  baseUrl=resolveSiteBaseUrl(),
) {
  return {
    '@type':'BreadcrumbList',
    itemListElement:items.map((item,index)=>({
      '@type':'ListItem',
      position:index+1,
      name:item.name,
      item:resolveAbsoluteUrl(item.path,baseUrl),
    })),
  };
}

export function buildServiceJsonLd({
  name,
  description,
  path,
  baseUrl=resolveSiteBaseUrl(),
}:{
  name:string;
  description?:string;
  path:string;
  baseUrl?:string;
}) {
  return {
    '@type':'Service',
    name,
    ...(description?{description}:{}),
    url:resolveAbsoluteUrl(path,baseUrl),
    provider:{'@id':resolveAbsoluteUrl('/#business',baseUrl)},
    areaServed:'India',
  };
}

export function buildProductJsonLd({
  name,
  description,
  sku,
  path,
  images=[],
  price,
  inStock=true,
  baseUrl=resolveSiteBaseUrl(),
}:{
  name:string;
  description?:string;
  sku?:string;
  path:string;
  images?:string[];
  price?:number|null;
  inStock?:boolean;
  baseUrl?:string;
}) {
  return {
    '@type':'Product',
    name,
    ...(description?{description}:{}),
    ...(sku?{sku}:{}),
    ...(images.length?{image:images.map(src=>resolveAbsoluteUrl(src,baseUrl))}:{}),
    ...(price!=null?{
      offers:{
        '@type':'Offer',
        price,
        priceCurrency:'INR',
        availability:'https://schema.org/'+(inStock?'InStock':'OutOfStock'),
        url:resolveAbsoluteUrl(path,baseUrl),
      },
    }:{}),
  };
}

export function buildWarehouseJsonLd({
  name,
  description,
  path,
  address,
  telephone,
  openingHours,
  baseUrl=resolveSiteBaseUrl(),
}:{
  name:string;
  description?:string;
  path:string;
  address?:string;
  telephone?:string;
  openingHours?:string;
  baseUrl?:string;
}) {
  return {
    '@type':['LocalBusiness','Place'],
    name,
    ...(description?{description}:{}),
    url:resolveAbsoluteUrl(path,baseUrl),
    ...(telephone?{telephone}:{}),
    ...(openingHours?{openingHours}:{}),
    ...(address?{address:{'@type':'PostalAddress',streetAddress:address,addressCountry:'IN'}}:{}),
  };
}
