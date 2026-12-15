import type {MetadataRoute} from 'next';
import {active} from '@backend/db/db';
import {cachedEntryList,cachedMappedFacilities} from '@backend/api/public-cache';
import {PUBLIC_STATIC_SITEMAP_PATHS,resolveAbsoluteUrl} from '@shared/seo-helpers';

export const dynamic='force-dynamic';

export default async function sitemap():Promise<MetadataRoute.Sitemap> {
  let dynamicPaths:string[]=[];
  let blocked=new Set<string>();
  try {
    const [services,products,posts,seo,facilities]=await Promise.all([
      cachedEntryList('service'),
      cachedEntryList('product'),
      cachedEntryList('blog'),
      cachedEntryList('seo'),
      cachedMappedFacilities(),
    ]);
    blocked=new Set(seo.filter(row=>row.noindex||row.redirect).map(row=>row.key));
    dynamicPaths=[
      ...services.filter(active).map(row=>`/services/${row.key}`),
      ...products.filter(active).map(row=>`/products/${row.key}`),
      ...posts.filter(active).map(row=>`/blog/${row.key}`),
      ...facilities.filter(w=>!w.preview).flatMap(w=>[`/warehouses/${w.key}`,`/warehouse-booking/${w.key}/map`]),
    ];
  } catch {
    // Fall back gracefully to static public routes if PostgreSQL is unreachable during build
  }

  return [...new Set([...PUBLIC_STATIC_SITEMAP_PATHS,...dynamicPaths])]
    .filter(path=>!blocked.has(path))
    .map(path=>({url:resolveAbsoluteUrl(path)}));
}
