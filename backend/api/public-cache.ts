import {cache} from 'react';
import {unstable_cache} from 'next/cache';
import {active,db,get,list,type Row} from '@backend/db/db';
import {isMediaAsset,mediaVisual} from '@backend/ops/media';
import type {Visual} from '@shared/visuals';
import {mergeSiteConfig,type SiteConfig} from '@shared/site-config-shared';
import {mergeCmsModule,type CmsModuleKey,type CmsModuleMap} from '@shared/cms-modules-shared';

if(typeof window!=='undefined') {
  throw new Error('backend/api/public-cache.ts is strictly server-only and must never be imported in client code.');
}

const maxBookingDays=366;
const localPreview=()=>/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.APP_URL??'');

function isMissingCacheRuntimeError(err:unknown):boolean {
  if(!(err instanceof Error))return false;
  return /incrementalCache|outside a request|staticGenerationAsyncStorage|Invariant/i.test(err.message);
}

/**
 * Wraps Next.js `unstable_cache` with tag invalidation and transparent fallback
 * to direct execution when invoked outside Next.js server runtime (e.g. node:test or CLI scripts).
 */
export async function withPublicCache<T>(
  keyParts:string[],
  tags:string[],
  fn:()=>Promise<T>,
  revalidate:number|false=300,
):Promise<T> {
  try {
    const cachedFn=unstable_cache(fn,keyParts,{tags,revalidate});
    return await cachedFn();
  } catch(err) {
    if(isMissingCacheRuntimeError(err)) {
      return await fn();
    }
    throw err;
  }
}

export const cachedEntryList=cache(async(kind:string):Promise<Row[]>=>{
  return withPublicCache(
    ['entry-list',kind],
    ['entry:'+kind],
    ()=>list(kind),
  );
});

export const cachedEntryGet=cache(async(kind:string,key:string):Promise<Row|null>=>{
  return withPublicCache(
    ['entry-get',kind,key],
    ['entry:'+kind,`entry:${kind}:${key}`],
    ()=>get(kind,key),
  );
});

const cachedPublicMediaEntries=cache(async():Promise<[string,Visual][]>=>{
  return withPublicCache(
    ['public-media-entries'],
    ['entry:media'],
    async()=>{
      const assets=(await list('media')).filter(row=>row.published&&!row.archived&&isMediaAsset(row));
      return assets.map(asset=>[asset.key,mediaVisual(asset)] as [string,Visual]);
    },
  );
});

export const cachedPublicMediaMap=cache(async():Promise<Map<string,Visual>>=>{
  const entries=await cachedPublicMediaEntries();
  return new Map(entries);
});

export const cachedSiteConfig=cache(async():Promise<SiteConfig>=>{
  return withPublicCache(
    ['site-config'],
    ['entry:site_config','entry:website','entry:settings'],
    async()=>{
      const rows=await db.entry.findMany({
        where:{kind:'settings',key:{in:['site_config','website']}},
      });
      const cfgRow=rows.find(r=>r.key==='site_config')?.data as Record<string,unknown>|undefined;
      const webRow=rows.find(r=>r.key==='website')?.data as Record<string,unknown>|undefined;
      return mergeSiteConfig(cfgRow??null,webRow??null);
    },
  );
});

export const cachedCmsModule=cache(async<K extends CmsModuleKey>(key:K):Promise<CmsModuleMap[K]>=>{
  return withPublicCache(
    ['cms-module',key],
    ['entry:cms_module',`cms_module:${key}`],
    async()=>{
      const row=await db.entry.findUnique({
        where:{kind_key:{kind:'cms_module',key}},
        select:{data:true},
      });
      return mergeCmsModule(key,row?.data??null);
    },
  );
});

const cachedCmsModulesBatch=cache(async(joinedKeys:string):Promise<Record<string,unknown>>=>{
  const uniqueKeys=joinedKeys?joinedKeys.split(',').filter(Boolean) as CmsModuleKey[]:[];
  if(!uniqueKeys.length)return {};
  return withPublicCache(
    ['cms-modules',joinedKeys],
    ['entry:cms_module',...uniqueKeys.map(k=>`cms_module:${k}`)],
    async()=>{
      const rows=await db.entry.findMany({
        where:{kind:'cms_module',key:{in:uniqueKeys}},
        select:{key:true,data:true},
      });
      const byKey=new Map<string,unknown>(rows.map(r=>[r.key,r.data]));
      const result:Record<string,unknown>={};
      for(const key of uniqueKeys) {
        result[key]=mergeCmsModule(key,byKey.get(key)??null);
      }
      return result;
    },
  );
});

export async function cachedCmsModules<const K extends readonly CmsModuleKey[]>(
  keys:K,
):Promise<{[P in K[number]]:CmsModuleMap[P]}> {
  const uniqueKeys=Array.from(new Set(keys)).sort();
  return await cachedCmsModulesBatch(uniqueKeys.join(',')) as {[P in K[number]]:CmsModuleMap[P]};
}

export const cachedMappedFacilities=cache(async()=>{
  const preview=localPreview();
  return withPublicCache(
    ['mapped-facilities',preview?'preview':'live'],
    ['entry:warehouse','warehouse-layouts'],
    async()=>{
      const [warehouses,layouts]=await Promise.all([
        list('warehouse'),
        db.warehouseLayout.findMany({where:{version:{gt:0}},select:{warehouse:true}}),
      ]);
      const mapped=new Set(layouts.map(row=>row.warehouse));
      return warehouses
        .filter(row=>(!row.previewOnly||preview)&&active(row)&&row.open&&row.address?.trim()&&mapped.has(row.key))
        .map(row=>({
          key:row.key,
          title:row.title,
          description:row.description,
          openingHours:row.openingHours,
          restrictions:row.restrictions,
          contact:row.contact,
          preview:row.previewOnly===true,
          terms:row.terms,
          minDays:row.minDays??1,
          maxDays:row.maxDays??maxBookingDays,
          media:row.galleryMedia?.[0],
        }));
    },
  );
});
