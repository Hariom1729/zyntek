import {randomUUID} from 'node:crypto';
import {db,get,save,transaction,type RecordData,type Store} from '@backend/db/db';
import {writeAuditLog} from '@backend/commerce/normalized-commerce';
import {cachedCmsModule,cachedCmsModules} from '@backend/api/public-cache';
import {revalidateStorefront} from '@backend/api/revalidate';
import {
  CMS_MODULE_KEYS,
  CMS_MODULE_META,
  CMS_MODULE_SCHEMAS,
  DEFAULT_CMS_MODULES,
  cloneCmsModule,
  mergeCmsModule,
  type CmsModuleAdminItem,
  type CmsModuleKey,
  type CmsModuleMap,
} from '@shared/cms-modules-shared';

const auditRef=()=>'ZA-'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase();

/**
 * Loads a single CMS module from Entry('cms_module', key),
 * falling back cleanly to DEFAULT_CMS_MODULES[key] if uncustomized or partial.
 */
export async function getCmsModule<K extends CmsModuleKey>(
  key:K,
  client:Store=db,
):Promise<CmsModuleMap[K]> {
  if(client===db) return cachedCmsModule(key);
  const row=await client.entry.findUnique({
    where:{kind_key:{kind:'cms_module',key}},
    select:{data:true},
  });
  return mergeCmsModule(key,row?.data??null);
}

/**
 * Batched single-query loader for multiple route-scoped CMS modules.
 */
export async function getCmsModules<const K extends readonly CmsModuleKey[]>(
  keys:K,
  client:Store=db,
):Promise<{[P in K[number]]:CmsModuleMap[P]}> {
  if(client===db) return cachedCmsModules(keys);
  const uniqueKeys=Array.from(new Set(keys));
  const rows=uniqueKeys.length
    ?await client.entry.findMany({
      where:{kind:'cms_module',key:{in:uniqueKeys}},
      select:{key:true,data:true},
    })
    :[];
  const byKey=new Map<string,unknown>(rows.map(r=>[r.key,r.data]));
  const result={} as {[P in K[number]]:CmsModuleMap[P]};
  for(const key of uniqueKeys) {
    (result as Record<string,unknown>)[key]=mergeCmsModule(key,byKey.get(key)??null);
  }
  return result;
}

/**
 * Returns all 8 CMS modules with metadata, customized status, defaults, and timestamps
 * for the /admin/control-center Site Modules CMS tab.
 */
export async function getAllCmsModulesAdmin(client:Store=db):Promise<CmsModuleAdminItem[]> {
  const rows=await client.entry.findMany({
    where:{kind:'cms_module',key:{in:[...CMS_MODULE_KEYS]}},
    select:{key:true,data:true,updatedAt:true},
  });
  const byKey=new Map(rows.map(r=>[r.key,r]));
  return CMS_MODULE_META.map(meta=>{
    const row=byKey.get(meta.key);
    return {
      ...meta,
      isCustomized:Boolean(row),
      updatedAt:row?.updatedAt?row.updatedAt.toISOString():null,
      data:mergeCmsModule(meta.key,row?.data??null),
      defaults:cloneCmsModule(DEFAULT_CMS_MODULES[meta.key]),
    };
  });
}

export async function getCmsModuleAdmin<K extends CmsModuleKey>(
  key:K,
  client:Store=db,
):Promise<CmsModuleAdminItem<K>> {
  const meta=CMS_MODULE_META.find(m=>m.key===key)!;
  const row=await client.entry.findUnique({
    where:{kind_key:{kind:'cms_module',key}},
    select:{data:true,updatedAt:true},
  });
  return {
    ...meta,
    key,
    isCustomized:Boolean(row),
    updatedAt:row?.updatedAt?row.updatedAt.toISOString():null,
    data:mergeCmsModule(key,row?.data??null),
    defaults:cloneCmsModule(DEFAULT_CMS_MODULES[key]),
  };
}

/**
 * Validates and persists an admin update to a CMS module with before/after AuditLog
 * and targeted route revalidation.
 */
export async function saveCmsModule<K extends CmsModuleKey>(
  actor:{id:string;email:string;role?:string},
  key:K,
  input:unknown,
  options?:{ipAddress?:string;requestId?:string},
):Promise<CmsModuleAdminItem<K>> {
  const validated=CMS_MODULE_SCHEMAS[key].parse(input);
  const saved=await transaction(async client=>{
    const existing=await get('cms_module',key,client);
    const before=mergeCmsModule(key,existing);

    await save(client,'cms_module',key,validated as unknown as RecordData,actor.id);

    const meta=CMS_MODULE_META.find(m=>m.key===key)!;
    await save(client,'audit',auditRef(),{
      actor:actor.email,
      actorId:actor.id,
      action:'update',
      target:'cms_module',
      reference:key,
      summary:`Updated CMS module: ${meta.label}`,
    },actor.id);

    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:'CMS_MODULE_UPDATED',
      entityType:'cms_module',
      entityId:key,
      beforeJson:before,
      afterJson:validated,
      ipAddress:options?.ipAddress,
      requestId:options?.requestId,
    });

    return {
      ...meta,
      key,
      isCustomized:true,
      updatedAt:new Date().toISOString(),
      data:validated,
      defaults:cloneCmsModule(DEFAULT_CMS_MODULES[key]),
    };
  });

  revalidateStorefront('cms_module',key);
  return saved;
}

/**
 * 1-click Reset Section to Default: removes the DB override so DEFAULT_CMS_MODULES[key]
 * takes effect immediately, while logging the full beforeJson snapshot for auditability.
 */
export async function resetCmsModule<K extends CmsModuleKey>(
  actor:{id:string;email:string;role?:string},
  key:K,
  options?:{ipAddress?:string;requestId?:string},
):Promise<CmsModuleAdminItem<K>> {
  const defaults=cloneCmsModule(DEFAULT_CMS_MODULES[key]);
  const result=await transaction(async client=>{
    const existing=await get('cms_module',key,client);
    const before=mergeCmsModule(key,existing);

    await client.entry.deleteMany({
      where:{kind:'cms_module',key},
    });

    const meta=CMS_MODULE_META.find(m=>m.key===key)!;
    await save(client,'audit',auditRef(),{
      actor:actor.email,
      actorId:actor.id,
      action:'reset',
      target:'cms_module',
      reference:key,
      summary:`Reset CMS module to defaults: ${meta.label}`,
    },actor.id);

    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:'CMS_MODULE_RESET',
      entityType:'cms_module',
      entityId:key,
      beforeJson:before,
      afterJson:defaults,
      ipAddress:options?.ipAddress,
      requestId:options?.requestId,
    });

    return {
      ...meta,
      key,
      isCustomized:false,
      updatedAt:null,
      data:defaults,
      defaults:cloneCmsModule(DEFAULT_CMS_MODULES[key]),
    };
  });

  revalidateStorefront('cms_module',key);
  return result;
}
