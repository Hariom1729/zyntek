import type {Metadata} from 'next';
import {createElement} from 'react';
import {active,get,list,type Row} from './db';
import {user} from './auth';
import {groups,settings} from './seed-data';
import {currentRate} from './commerce';
import {publicMedia,resolvedVisual} from './media';
import {SITE_SLOT_DEFAULT_MEDIA_KEYS} from './media-manifest';
import {cataloguePhotos,decorateCatalogue} from './catalogue-media';
import {siteImageSlots,visuals} from './visuals';
import type {CrossSellProduct} from '@/components/pallet-previewer';
import {
  buildBaseCompanyGraph,
  isPrivateNoindexPath,
  resolveAbsoluteUrl,
  serializeJsonLd,
} from './seo-helpers';

export const routeTitles:Record<string,string>={
  warehouses:'Warehouse Directory',
  services:'Ecommerce Services',
  products:'Product Catalogue',
  'warehouse-booking':'Warehouse Slot Booking',
  contact:'Contact',
  about:'About',
  seller:'Seller Hub',
  track:'Track Order & Booking',
  'how-it-works':'How It Works',
  faq:'Frequently Asked Questions',
  blog:'Resources',
  cart:'Your Cart',
  checkout:'Checkout',
  login:'Sign In',
  register:'Create an Account',
  'forgot-password':'Forgot Password',
  'reset-password':'Reset Password',
  'privacy-policy':'Privacy Policy',
  terms:'Terms and Conditions',
  'refund-policy':'Refund Policy',
  'shipping-policy':'Shipping Policy',
  'cookie-policy':'Cookie Policy',
  'ecommerce-services-india':'Ecommerce Services in India',
  'warehouse-services-ranchi':'Warehouse Services in Ranchi',
};

const entryKindBySection:Record<string,string>={products:'product',services:'service',blog:'blog'};

export const getWebsiteSettings=async():Promise<Row>=>
  (await get('settings','website'))??({...settings,kind:'settings',key:'website',ownerId:null,updatedAt:'',createdAt:''});

export function attachSiteVisuals(site:Row,assets:Awaited<ReturnType<typeof publicMedia>>,assistant:Row|null) {
  if(assistant)assistant.visual=resolvedVisual(assets,assistant.avatarMedia);
  site.visuals=Object.fromEntries(siteImageSlots.map(([field])=>{
    const name=field.replace(/Media$/,'');
    const defaultKey=SITE_SLOT_DEFAULT_MEDIA_KEYS[name];
    return [name,resolvedVisual(assets,site[field],defaultKey?assets.get(defaultKey):undefined)];
  }));
  site.visuals.warehouseBooking=assets.get(SITE_SLOT_DEFAULT_MEDIA_KEYS.warehouseBooking);
}

/** Single-roundtrip parallel loader for shared public & auth route data. */
export async function getRouteShellData(pathname?:string) {
  const [site,current,assistant,assets,seo]=await Promise.all([
    getWebsiteSettings(),
    user(),
    get('chatbot','settings'),
    publicMedia(),
    pathname?get('seo',pathname):Promise.resolve(null),
  ]);
  attachSiteVisuals(site,assets,assistant);
  return {site,current,assistant,assets,seo};
}

export async function getCrossSellProducts(
  assets:Awaited<ReturnType<typeof publicMedia>>,
  excludeSlug?:string,
  preloadedProducts?:Row[],
):Promise<CrossSellProduct[]> {
  const items=preloadedProducts??(await list('product')).filter(active).map(row=>decorateCatalogue(row,assets));
  return items.filter(p=>p.key!==excludeSlug).slice(0,4).map(p=>({
    key:p.key,
    title:p.title,
    category:p.category,
    priceInr:p.priceType!=='quote'&&p.price!=null?Number(currentRate(p)):null,
    imageSrc:p.thumbnail?.src,
    imageAlt:p.thumbnail?.alt,
  }));
}

export function JsonLdScript({items}:{items:unknown[]}) {
  return createElement('script',{
    type:'application/ld+json',
    dangerouslySetInnerHTML:{__html:serializeJsonLd(items)},
  });
}

export function buildCompanySchema(site:Row) {
  return buildBaseCompanyGraph({
    brand:site.brand||'ZYNTEK',
    email:site.email,
    phone:site.phone,
    address:site.address,
  });
}

export async function buildRouteMetadata(
  path:string[],
  overrides?:{
    title?:string;
    description?:string;
    noindex?:boolean;
  },
):Promise<Metadata> {
  const [section='',slug]=path;
  const pathname=path.length?'/'+path.join('/'):'/';
  const [site,seo,detail,assets]=await Promise.all([
    getWebsiteSettings(),
    get('seo',pathname),
    slug&&entryKindBySection[section]?get(entryKindBySection[section],slug):null,
    publicMedia(),
  ]);
  const group=groups.find(g=>g.key===section);
  const warehouseDetail=section==='warehouses'&&slug?await get('warehouse',slug):null;
  const resolvedTitle=overrides?.title||seo?.seoTitle||detail?.seoTitle||detail?.title||warehouseDetail?.title||group?.title||routeTitles[section]||(section?'Account':site.brand);
  const isHome=!section&&!seo?.seoTitle&&!overrides?.title;
  const fullTitle=isHome?(site.brand||'ZYNTEK'):`${resolvedTitle} | ${site.brand||'ZYNTEK'}`;
  const description=overrides?.description||seo?.seoDescription||detail?.seoDescription||detail?.description||warehouseDetail?.description||group?.description||site.description;
  const noindex=Boolean(
    overrides?.noindex
    ||isPrivateNoindexPath(pathname)
    ||seo?.noindex===true
    ||(detail&&!active(detail)),
  );
  const catalogueImage=detail&&['product','service'].includes(detail.kind)?cataloguePhotos(detail,assets)[0]:undefined;
  const warehouseImg=warehouseDetail?.galleryMedia?.[0]?assets.get(warehouseDetail.galleryMedia[0]):undefined;
  const image=seo?.socialImage||catalogueImage?.src||warehouseImg?.src||detail?.gallery?.[0]||(site.hero&&site.hero!=='/warehouse.jpg'?site.hero:visuals.hero.src);
  const canonical=resolveAbsoluteUrl(pathname);
  const ogImgUrl=image?resolveAbsoluteUrl(image):undefined;

  return {
    title:{absolute:fullTitle},
    description,
    alternates:{canonical},
    keywords:seo?.keywords,
    robots:noindex?{index:false,follow:false}:undefined,
    openGraph:{
      title:fullTitle,
      description,
      url:canonical,
      images:ogImgUrl?[{url:ogImgUrl,alt:catalogueImage?.alt??warehouseImg?.alt??detail?.title??site.heroAlt}]:[],
    },
    twitter:{
      card:'summary_large_image',
      title:fullTitle,
      description,
      images:ogImgUrl?[ogImgUrl]:[],
    },
  };
}
