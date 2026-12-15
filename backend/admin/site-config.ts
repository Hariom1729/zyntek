import {db,get,save,transaction,type RecordData,type Store} from '@backend/db/db';
import {writeAuditLog} from '@backend/commerce/normalized-commerce';
import {cachedSiteConfig} from '@backend/api/public-cache';
import {revalidateStorefront} from '@backend/api/revalidate';
import {settings as seedWebsiteSettings} from '@shared/seed-data';
import {
  DEFAULT_SITE_CONFIG,
  extractStateCodeFromGstin,
  mergeSiteConfig,
  siteConfigSchema,
  type SiteConfig,
} from '@shared/site-config-shared';
import {randomUUID} from 'node:crypto';

const auditRef=()=>'ZA-'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase();

/**
 * Loads the live Zod-validated SiteConfig from PostgreSQL Entry('settings','site_config'),
 * safely merging overlapping fields from Entry('settings','website') and DEFAULT_SITE_CONFIG.
 */
export async function getSiteConfig(client:Store=db):Promise<SiteConfig> {
  if(client===db) return cachedSiteConfig();
  const rows=await client.entry.findMany({
    where:{kind:'settings',key:{in:['site_config','website']}},
  });
  const cfgRow=rows.find(r=>r.key==='site_config')?.data as Record<string,unknown>|undefined;
  const webRow=rows.find(r=>r.key==='website')?.data as Record<string,unknown>|undefined;
  return mergeSiteConfig(cfgRow??null,webRow??null);
}

export async function getPublicSiteConfig():Promise<SiteConfig> {
  return getSiteConfig(db);
}

export async function saveSiteConfig(
  actor:{id:string;email:string;role?:string},
  input:unknown,
  options?:{partial?:boolean;ipAddress?:string;requestId?:string},
):Promise<SiteConfig> {
  if(!input||typeof input!=='object'||Array.isArray(input)) {
    throw new Error('Invalid site_config payload.');
  }
  const saved=await transaction(async client=>{
    const [existingSiteCfgRow,existingWebsiteRow]=await Promise.all([
      get('settings','site_config',client),
      get('settings','website',client),
    ]);
    const before=mergeSiteConfig(existingSiteCfgRow,existingWebsiteRow);
    const patch=input as Record<string,any>;
    const candidate=options?.partial
      ?mergeSiteConfig({
        ...before,
        ...patch,
        tax:{...before.tax,...(patch.tax??{})},
        commerce:{...before.commerce,...(patch.commerce??{})},
        calculators:{
          ...before.calculators,
          ...(patch.calculators??{}),
          savingsModel:{...before.calculators.savingsModel,...(patch.calculators?.savingsModel??{})},
          fulfillmentBundle:{...before.calculators.fulfillmentBundle,...(patch.calculators?.fulfillmentBundle??{})},
          sellerCalculators:{
            ...before.calculators.sellerCalculators,
            ...(patch.calculators?.sellerCalculators??{}),
            shippingSlabs:{
              ...before.calculators.sellerCalculators.shippingSlabs,
              ...(patch.calculators?.sellerCalculators?.shippingSlabs??{}),
            },
          },
        },
        storefront:{...before.storefront,...(patch.storefront??{})},
        marketplace:{
          ...before.marketplace,
          ...(patch.marketplace??{}),
          categoryCommissionOverrides:patch.marketplace?.categoryCommissionOverrides
            ?patch.marketplace.categoryCommissionOverrides
            :before.marketplace.categoryCommissionOverrides,
        },
      },existingWebsiteRow)
      :mergeSiteConfig(patch,existingWebsiteRow);

    const validated=siteConfigSchema.parse({
      ...candidate,
      version:(before.version||1)+1,
      tax:{
        ...candidate.tax,
        merchantStateCode:candidate.tax.merchantGstin
          ?extractStateCodeFromGstin(candidate.tax.merchantGstin,candidate.tax.merchantStateCode)
          :candidate.tax.merchantStateCode,
      },
    });

    await save(client,'settings','site_config',validated as unknown as RecordData);

    // Mirror overlapping GSTIN/address/announcement fields into Entry('settings','website')
    const baseWebsite=existingWebsiteRow
      ?(()=>{const {kind:_k,key:_key,ownerId:_o,createdAt:_c,updatedAt:_u,...rest}=existingWebsiteRow;return rest as RecordData;})()
      :{...seedWebsiteSettings};
    await save(client,'settings','website',{
      ...baseWebsite,
      gst:validated.tax.merchantGstin,
      address:validated.tax.merchantAddress||baseWebsite.address,
      announcement:validated.storefront.announcementText||baseWebsite.announcement,
    });

    const summaryParts:string[]=[];
    if(before.tax.defaultProductGstPct!==validated.tax.defaultProductGstPct)summaryParts.push(`Product GST ${before.tax.defaultProductGstPct}% -> ${validated.tax.defaultProductGstPct}%`);
    if(before.tax.defaultServiceGstPct!==validated.tax.defaultServiceGstPct)summaryParts.push(`Service GST ${before.tax.defaultServiceGstPct}% -> ${validated.tax.defaultServiceGstPct}%`);
    if(before.tax.defaultWarehouseGstPct!==validated.tax.defaultWarehouseGstPct)summaryParts.push(`Warehouse GST ${before.tax.defaultWarehouseGstPct}% -> ${validated.tax.defaultWarehouseGstPct}%`);
    if(before.tax.defaultSaasGstPct!==validated.tax.defaultSaasGstPct)summaryParts.push(`SaaS GST ${before.tax.defaultSaasGstPct}% -> ${validated.tax.defaultSaasGstPct}%`);
    if(before.commerce.defaultShippingFeeInr!==validated.commerce.defaultShippingFeeInr)summaryParts.push(`Shipping ₹${before.commerce.defaultShippingFeeInr} -> ₹${validated.commerce.defaultShippingFeeInr}`);
    if(before.commerce.freeShippingThresholdInr!==validated.commerce.freeShippingThresholdInr)summaryParts.push(`Free shipping >= ₹${validated.commerce.freeShippingThresholdInr}`);
    if(before.commerce.defaultDepositPercent!==validated.commerce.defaultDepositPercent)summaryParts.push(`Deposit ${before.commerce.defaultDepositPercent}% -> ${validated.commerce.defaultDepositPercent}%`);
    if(before.storefront.announcementEnabled!==validated.storefront.announcementEnabled||before.storefront.announcementText!==validated.storefront.announcementText)summaryParts.push('Announcement bar updated');
    if(before.marketplace.defaultCommissionPct!==validated.marketplace.defaultCommissionPct)summaryParts.push(`Marketplace commission ${before.marketplace.defaultCommissionPct}% -> ${validated.marketplace.defaultCommissionPct}%`);
    if(before.marketplace.returnHoldDays!==validated.marketplace.returnHoldDays)summaryParts.push(`Return hold ${before.marketplace.returnHoldDays}d -> ${validated.marketplace.returnHoldDays}d`);
    if(before.marketplace.payoutRailMode!==validated.marketplace.payoutRailMode)summaryParts.push(`Payout rail ${before.marketplace.payoutRailMode} -> ${validated.marketplace.payoutRailMode}`);
    const summary=summaryParts.length?summaryParts.slice(0,4).join(' · '):'Updated global site_config settings';

    await save(client,'audit',auditRef(),{
      actor:actor.email,
      actorId:actor.id,
      action:'update',
      target:'site_config',
      reference:'site_config',
      summary,
      changes:[{field:'version',before:before.version,after:validated.version}],
    },actor.id);

    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:'SITE_CONFIG_UPDATED',
      entityType:'site_config',
      entityId:'site_config',
      beforeJson:before,
      afterJson:validated,
      ipAddress:options?.ipAddress,
      requestId:options?.requestId,
    });

    return validated;
  });

  revalidateStorefront('site_config');
  return saved;
}

export {DEFAULT_SITE_CONFIG};
