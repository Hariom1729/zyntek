import type {MetadataRoute} from 'next';
import {active,list} from '@/lib/db';
export const dynamic='force-dynamic';
export default async function sitemap():Promise<MetadataRoute.Sitemap> {
  const [services,products,posts,seo]=await Promise.all(['service','product','blog','seo'].map(kind=>list(kind)));
  const blocked=new Set(seo.filter(row=>row.noindex||row.redirect).map(row=>row.key));
  const path=(section:string,key:string)=>'/'+section+'/'+key;
  return ['/', '/services','/marketplace-management','/growth-services','/fulfillment','/warehouse-booking','/warehouses','/products','/about','/how-it-works','/faq','/contact','/blog',
    '/ecommerce-services-india','/warehouse-services-ranchi',
    ...services.filter(active).map(row=>path('services',row.key)),...products.filter(active).map(row=>path('products',row.key)),...posts.filter(active).map(row=>path('blog',row.key))]
    .filter(path=>!blocked.has(path)).map(path=>({url:new URL(path,process.env.APP_URL??'http://localhost:3000').href}));
}
