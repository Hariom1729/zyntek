import {randomUUID} from 'node:crypto';
import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {db,get,list,save,transaction,type RecordData,type Store} from '@backend/db/db';
import {writeAuditLog} from '@backend/commerce/normalized-commerce';
import {revalidateStorefront} from '@backend/api/revalidate';
import {getSiteConfig,saveSiteConfig} from './site-config';
import {resolveEffectiveGstPct} from '@shared/site-config-shared';
import {layoutSchema,type Layout} from '@shared/space-shared';

const toJson=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const batchRef=()=>'BLK-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
const auditRef=()=>'ZA-'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase();

export const bulkPricingRequestSchema=z.object({
  scope:z.enum(['products','services','warehouses','warehouse_addons']),
  categoryFilter:z.string().trim().max(120).optional().default(''),
  operation:z.enum(['percent_price','flat_price','set_gst','reset_gst_inherit']),
  value:z.number().min(-95).max(1_000_000).optional(),
  rounding:z.enum(['none','nearest_1','nearest_10','end_99']).default('nearest_1'),
  includeSalePrice:z.boolean().default(true),
}).superRefine((input,ctx)=>{
  if(input.operation==='percent_price') {
    if(input.value===undefined||!Number.isFinite(input.value)||input.value===0) {
      ctx.addIssue({code:'custom',message:'Enter a non-zero percentage adjustment (e.g. 10 or -5).',path:['value']});
    } else if(input.value<=-95||input.value>500) {
      ctx.addIssue({code:'custom',message:'Percentage change must be between -94% and +500%.',path:['value']});
    }
  } else if(input.operation==='flat_price') {
    if(input.value===undefined||!Number.isFinite(input.value)||input.value===0) {
      ctx.addIssue({code:'custom',message:'Enter a non-zero rupee adjustment.',path:['value']});
    }
  } else if(input.operation==='set_gst') {
    if(input.value===undefined||!Number.isFinite(input.value)||input.value<0||input.value>100) {
      ctx.addIssue({code:'custom',message:'GST rate must be between 0% and 100%.',path:['value']});
    }
  }
  if(input.scope==='warehouse_addons'&&(input.operation==='set_gst'||input.operation==='reset_gst_inherit')) {
    ctx.addIssue({code:'custom',message:'Standard add-ons inherit warehouse GST; use price operations for add-ons.',path:['operation']});
  }
});

export type BulkPricingRequest=z.infer<typeof bulkPricingRequestSchema>;

export type BulkPreviewRow={
  kind:'product'|'service'|'warehouse'|'warehouse_addon';
  key:string;
  title:string;
  group:string;
  beforePrice:number|null;
  afterPrice:number|null;
  beforeSalePrice:number|null;
  afterSalePrice:number|null;
  beforeGst:number|null;
  afterGst:number|null;
  effectiveBeforeGst:number|null;
  effectiveAfterGst:number|null;
  deltaPrice:number;
  unitCount?:number;
  note?:string;
};

export type BulkPricingPreview={
  scope:BulkPricingRequest['scope'];
  operation:BulkPricingRequest['operation'];
  value:number|null;
  rounding:BulkPricingRequest['rounding'];
  affectedCount:number;
  skippedCount:number;
  summary:string;
  warnings:string[];
  rows:BulkPreviewRow[];
};

export type BulkPricingBatchSummary={
  batchId:string;
  actorEmail:string;
  scope:string;
  operation:string;
  summary:string;
  affectedCount:number;
  createdAt:string;
  rolledBack:boolean;
  rolledBackAt:string|null;
  rolledBackBy:string|null;
};

function roundPrice(raw:number,mode:BulkPricingRequest['rounding']):number {
  const positive=Math.max(1,raw);
  if(mode==='nearest_1')return Math.max(1,Math.round(positive));
  if(mode==='nearest_10')return Math.max(10,Math.round(positive/10)*10);
  if(mode==='end_99') {
    const base=Math.floor(positive/100)*100+99;
    return Math.max(99,base);
  }
  return Math.max(1,Math.round(positive*100)/100);
}

function adjustAmount(current:number,op:BulkPricingRequest['operation'],value:number,rounding:BulkPricingRequest['rounding']):number {
  const next=op==='percent_price'?current*(1+value/100):current+value;
  return roundPrice(next,rounding);
}

function stripEntryMeta(row:RecordData):RecordData {
  const copy={...row};
  delete copy.kind;
  delete copy.key;
  delete copy.ownerId;
  delete copy.createdAt;
  delete copy.updatedAt;
  return copy;
}

export function requiredPermissionForBulkScope(scope:BulkPricingRequest['scope']):'product'|'service'|'warehouse'|'settings' {
  switch(scope) {
    case 'products':return 'product';
    case 'services':return 'service';
    case 'warehouses':return 'warehouse';
    case 'warehouse_addons':return 'settings';
  }
}

export async function previewBulkPricingUpdate(raw:unknown,client:Store=db):Promise<BulkPricingPreview> {
  const input=bulkPricingRequestSchema.parse(raw);
  const siteConfig=await getSiteConfig(client);
  const filter=input.categoryFilter.trim().toLowerCase();
  const rows:BulkPreviewRow[]=[];
  const warnings:string[]=[];
  let skippedCount=0;
  const val=input.value??0;

  if(input.scope==='products') {
    const products=(await list('product',client)).filter(p=>!p.archived);
    for(const p of products) {
      if(filter&&String(p.category??'').toLowerCase()!==filter)continue;
      const isPriceOp=input.operation==='percent_price'||input.operation==='flat_price';
      if(isPriceOp&&(p.priceType==='quote'||p.price==null||Number(p.price)<=0)) {
        skippedCount++;
        continue;
      }
      const beforePrice=p.price!=null?Number(p.price):null;
      const beforeSalePrice=p.salePrice!=null?Number(p.salePrice):null;
      let afterPrice=beforePrice;
      let afterSalePrice=beforeSalePrice;
      if(isPriceOp&&beforePrice!=null) {
        afterPrice=adjustAmount(beforePrice,input.operation,val,input.rounding);
        if(beforeSalePrice!=null&&input.includeSalePrice) {
          const scaledSale=adjustAmount(beforeSalePrice,input.operation,val,input.rounding);
          afterSalePrice=scaledSale<afterPrice?scaledSale:Math.max(1,afterPrice-1);
        } else if(beforeSalePrice!=null&&beforeSalePrice>=afterPrice) {
          afterSalePrice=Math.max(1,afterPrice-1);
        }
      }
      const beforeGst=p.tax!==undefined&&p.tax!==null?Number(p.tax):null;
      const afterGst=input.operation==='set_gst'?val:input.operation==='reset_gst_inherit'?null:beforeGst;
      rows.push({
        kind:'product',
        key:p.key,
        title:String(p.title??p.key),
        group:String(p.category||'General'),
        beforePrice,
        afterPrice,
        beforeSalePrice,
        afterSalePrice,
        beforeGst,
        afterGst,
        effectiveBeforeGst:resolveEffectiveGstPct(beforeGst,'product',siteConfig),
        effectiveAfterGst:resolveEffectiveGstPct(afterGst,'product',siteConfig),
        deltaPrice:(afterPrice??0)-(beforePrice??0),
      });
    }
    if(skippedCount>0)warnings.push(`Skipped ${skippedCount} quote-only product(s) without a fixed base price.`);
  } else if(input.scope==='services') {
    const services=(await list('service',client)).filter(s=>!s.archived);
    for(const s of services) {
      if(filter&&String(s.group??'').toLowerCase()!==filter)continue;
      const isPriceOp=input.operation==='percent_price'||input.operation==='flat_price';
      if(isPriceOp&&(s.priceType==='quote'||s.price==null||Number(s.price)<=0)) {
        skippedCount++;
        continue;
      }
      const beforePrice=s.price!=null?Number(s.price):null;
      const afterPrice=isPriceOp&&beforePrice!=null?adjustAmount(beforePrice,input.operation,val,input.rounding):beforePrice;
      const beforeGst=s.tax!==undefined&&s.tax!==null?Number(s.tax):null;
      const afterGst=input.operation==='set_gst'?val:input.operation==='reset_gst_inherit'?null:beforeGst;
      rows.push({
        kind:'service',
        key:s.key,
        title:String(s.title??s.key),
        group:String(s.group||'General'),
        beforePrice,
        afterPrice,
        beforeSalePrice:null,
        afterSalePrice:null,
        beforeGst,
        afterGst,
        effectiveBeforeGst:resolveEffectiveGstPct(beforeGst,'service',siteConfig),
        effectiveAfterGst:resolveEffectiveGstPct(afterGst,'service',siteConfig),
        deltaPrice:(afterPrice??0)-(beforePrice??0),
      });
    }
    if(skippedCount>0)warnings.push(`Skipped ${skippedCount} custom-quote service(s) without a numeric price.`);
  } else if(input.scope==='warehouses') {
    const [warehouses,layouts]=await Promise.all([
      list('warehouse',client),
      client.warehouseLayout.findMany(),
    ]);
    const layoutMap=new Map(layouts.map(l=>[l.warehouse,l]));
    for(const w of warehouses.filter(r=>!r.archived)) {
      if(filter&&w.key.toLowerCase()!==filter&&!String(w.title??'').toLowerCase().includes(filter))continue;
      const layoutRow=layoutMap.get(w.key);
      let unitCount=0;
      let avgBefore=0;
      let avgAfter=0;
      const isPriceOp=input.operation==='percent_price'||input.operation==='flat_price';
      if(layoutRow?.draft) {
        try {
          const parsed=layoutSchema.parse(layoutRow.draft);
          unitCount=parsed.units.length;
          if(unitCount>0) {
            const sumBefore=parsed.units.reduce((s,u)=>s+u.monthly,0);
            avgBefore=Math.round(sumBefore/unitCount);
            const sumAfter=parsed.units.reduce((s,u)=>s+(isPriceOp&&u.monthly>0?adjustAmount(u.monthly,input.operation,val,input.rounding):u.monthly),0);
            avgAfter=Math.round(sumAfter/unitCount);
          }
        } catch {
          unitCount=0;
        }
      } else if(Array.isArray(w.units)&&w.units.length) {
        unitCount=w.units.length;
        const sumBefore=w.units.reduce((s:number,u:RecordData)=>s+Number(u.rate??0),0);
        avgBefore=Math.round(sumBefore/unitCount);
        const sumAfter=w.units.reduce((s:number,u:RecordData)=>s+(isPriceOp&&Number(u.rate??0)>0?adjustAmount(Number(u.rate),input.operation,val,input.rounding):Number(u.rate??0)),0);
        avgAfter=Math.round(sumAfter/unitCount);
      }
      const beforeGst=w.tax!==undefined&&w.tax!==null?Number(w.tax):null;
      const afterGst=input.operation==='set_gst'?val:input.operation==='reset_gst_inherit'?null:beforeGst;
      rows.push({
        kind:'warehouse',
        key:w.key,
        title:String(w.title??w.key),
        group:`${unitCount} bay${unitCount===1?'':'s'}`,
        beforePrice:avgBefore||null,
        afterPrice:avgAfter||null,
        beforeSalePrice:null,
        afterSalePrice:null,
        beforeGst,
        afterGst,
        effectiveBeforeGst:resolveEffectiveGstPct(beforeGst,'warehouse',siteConfig),
        effectiveAfterGst:resolveEffectiveGstPct(afterGst,'warehouse',siteConfig),
        deltaPrice:avgAfter-avgBefore,
        unitCount,
        note:isPriceOp&&unitCount>0?`Scales all ${unitCount} bay monthly & daily rates`:undefined,
      });
    }
  } else if(input.scope==='warehouse_addons') {
    for(const addon of siteConfig.calculators.standardWarehouseAddons) {
      if(filter&&!addon.title.toLowerCase().includes(filter)&&!addon.key.toLowerCase().includes(filter))continue;
      const beforePrice=addon.price;
      const afterPrice=adjustAmount(beforePrice,input.operation,val,input.rounding);
      rows.push({
        kind:'warehouse_addon',
        key:addon.key,
        title:addon.title,
        group:'Standard Add-On',
        beforePrice,
        afterPrice,
        beforeSalePrice:null,
        afterSalePrice:null,
        beforeGst:null,
        afterGst:null,
        effectiveBeforeGst:siteConfig.tax.defaultWarehouseGstPct,
        effectiveAfterGst:siteConfig.tax.defaultWarehouseGstPct,
        deltaPrice:afterPrice-beforePrice,
      });
    }
  }

  const opLabel=input.operation==='percent_price'
    ?`${val>0?'+':''}${val}% price`
    :input.operation==='flat_price'
      ?`${val>0?'+':''}₹${val} price`
      :input.operation==='set_gst'
        ?`set GST to ${val}%`
        :'reset GST to inherit global';

  return {
    scope:input.scope,
    operation:input.operation,
    value:input.value??null,
    rounding:input.rounding,
    affectedCount:rows.length,
    skippedCount,
    summary:`${opLabel} across ${rows.length} ${input.scope.replace('_',' ')} record(s)`,
    warnings,
    rows,
  };
}

export async function applyBulkPricingUpdate(
  actor:{id:string;email:string;role?:string},
  raw:unknown,
  meta?:{ipAddress?:string;requestId?:string},
) {
  const input=bulkPricingRequestSchema.parse(raw);
  const batchId=batchRef();
  const val=input.value??0;
  const isPriceOp=input.operation==='percent_price'||input.operation==='flat_price';

  const result=await transaction(async client=>{
    const preview=await previewBulkPricingUpdate(input,client);
    if(preview.affectedCount===0) {
      throw new Problem('No matching records would be updated by this bulk operation.',400);
    }

    const beforeItems:Record<string,unknown>[]=[];
    const afterItems:Record<string,unknown>[]=[];

    if(input.scope==='products'||input.scope==='services') {
      const entryKind=input.scope==='products'?'product':'service';
      for(const row of preview.rows) {
        const current=await get(entryKind,row.key,client);
        if(!current)continue;
        const cleanBefore=stripEntryMeta(current);
        beforeItems.push({kind:entryKind,key:row.key,ownerId:current.ownerId,data:cleanBefore});
        const nextData:RecordData={...cleanBefore};
        if(isPriceOp&&row.afterPrice!=null) {
          nextData.price=row.afterPrice;
          if(entryKind==='product') {
            if(row.afterSalePrice!==null)nextData.salePrice=row.afterSalePrice;
            if(Array.isArray(nextData.variants)&&nextData.variants.length) {
              nextData.variants=(nextData.variants as RecordData[]).map(v=>
                v.price!=null?{...v,price:adjustAmount(Number(v.price),input.operation,val,input.rounding)}:v
              );
            }
          }
        }
        if(input.operation==='set_gst') {
          nextData.tax=val;
        } else if(input.operation==='reset_gst_inherit') {
          nextData.tax=null;
        }
        await save(client,entryKind,row.key,nextData,current.ownerId);
        afterItems.push({kind:entryKind,key:row.key,price:nextData.price??null,salePrice:nextData.salePrice??null,tax:nextData.tax??null});
      }
    } else if(input.scope==='warehouses') {
      for(const row of preview.rows) {
        const current=await get('warehouse',row.key,client);
        if(!current)continue;
        const layoutRow=await client.warehouseLayout.findUnique({where:{warehouse:row.key}});
        const cleanBefore=stripEntryMeta(current);
        beforeItems.push({
          kind:'warehouse',
          key:row.key,
          ownerId:current.ownerId,
          data:cleanBefore,
          layout:layoutRow?{
            draft:layoutRow.draft,
            published:layoutRow.published,
            revision:layoutRow.revision,
            version:layoutRow.version,
          }:null,
        });

        const nextData:RecordData={...cleanBefore};
        if(input.operation==='set_gst')nextData.tax=val;
        else if(input.operation==='reset_gst_inherit')nextData.tax=null;

        if(isPriceOp&&Array.isArray(nextData.units)) {
          nextData.units=(nextData.units as RecordData[]).map(u=>({
            ...u,
            rate:Number(u.rate??0)>0?adjustAmount(Number(u.rate),input.operation,val,input.rounding):u.rate,
          }));
        }
        await save(client,'warehouse',row.key,nextData,current.ownerId);

        if(layoutRow?.draft&&(isPriceOp||input.operation==='set_gst'||input.operation==='reset_gst_inherit')) {
          const parsedDraft=layoutSchema.parse(layoutRow.draft);
          const scaleLayout=(layout:Layout):Layout=>({
            ...layout,
            units:layout.units.map(u=>({
              ...u,
              monthly:isPriceOp&&u.monthly>0?adjustAmount(u.monthly,input.operation,val,input.rounding):u.monthly,
              daily:isPriceOp&&u.daily!=null&&u.daily>0?adjustAmount(u.daily,input.operation,val,input.rounding):u.daily,
              tax:input.operation==='reset_gst_inherit'?null:u.tax,
            })),
          });
          const nextDraft=scaleLayout(parsedDraft);
          const nextPublished=layoutRow.published?scaleLayout(layoutSchema.parse(layoutRow.published)):null;
          const nextRevision=layoutRow.revision+1;
          const nextVersion=nextPublished?layoutRow.version+1:layoutRow.version;

          await client.warehouseLayout.update({
            where:{warehouse:row.key},
            data:{
              draft:toJson(nextDraft),
              ...(nextPublished?{published:toJson(nextPublished),version:nextVersion}:{}),
              revision:nextRevision,
            },
          });
          if(nextPublished) {
            await client.warehouseLayoutVersion.create({
              data:{warehouse:row.key,version:nextVersion,design:toJson(nextPublished),actorId:actor.id},
            });
            for(const unit of nextPublished.units) {
              await client.storagePosition.updateMany({
                where:{warehouse:row.key,code:unit.code},
                data:{details:toJson(unit)},
              });
            }
          }
        }
        afterItems.push({kind:'warehouse',key:row.key,tax:nextData.tax??null,avgMonthly:row.afterPrice});
      }
    } else if(input.scope==='warehouse_addons') {
      const cfgBefore=await getSiteConfig(client);
      const selectedKeys=new Set(preview.rows.map(r=>r.key));
      beforeItems.push({kind:'site_config_addons',addons:cfgBefore.calculators.standardWarehouseAddons});
      const updatedAddons=cfgBefore.calculators.standardWarehouseAddons.map(a=>
        selectedKeys.has(a.key)?{...a,price:adjustAmount(a.price,input.operation,val,input.rounding)}:a
      );
      const nextCfg={
        ...cfgBefore,
        version:(cfgBefore.version||1)+1,
        calculators:{
          ...cfgBefore.calculators,
          standardWarehouseAddons:updatedAddons,
        },
      };
      await save(client,'settings','site_config',nextCfg as unknown as RecordData);
      afterItems.push({kind:'site_config_addons',addons:updatedAddons});
    }

    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:'BULK_PRICE_GST_UPDATE',
      entityType:'bulk_pricing_batch',
      entityId:batchId,
      beforeJson:{
        scope:input.scope,
        operation:input.operation,
        value:input.value??null,
        rounding:input.rounding,
        affectedCount:preview.affectedCount,
        summary:preview.summary,
        items:beforeItems,
      },
      afterJson:{
        scope:input.scope,
        operation:input.operation,
        value:input.value??null,
        rounding:input.rounding,
        affectedCount:preview.affectedCount,
        summary:preview.summary,
        items:afterItems,
      },
      ipAddress:meta?.ipAddress,
      requestId:meta?.requestId,
    });

    await save(client,'audit',auditRef(),{
      actor:actor.email,
      actorId:actor.id,
      action:'bulk_pricing_update',
      target:'bulk_pricing_batch',
      reference:batchId,
      summary:preview.summary,
      changes:[{field:'affectedCount',before:0,after:preview.affectedCount}],
    },actor.id);

    return {batchId,updatedCount:preview.affectedCount,summary:preview.summary,preview};
  });

  revalidateStorefront('bulk_pricing');
  return result;
}

export async function listBulkPricingBatches(limit=20,client:Store=db):Promise<BulkPricingBatchSummary[]> {
  const [updates,rollbacks]=await Promise.all([
    client.auditLog.findMany({
      where:{entityType:'bulk_pricing_batch',action:'BULK_PRICE_GST_UPDATE'},
      orderBy:{createdAt:'desc'},
      take:Math.min(50,Math.max(1,limit)),
    }),
    client.auditLog.findMany({
      where:{entityType:'bulk_pricing_batch',action:'BULK_PRICE_GST_ROLLBACK'},
      orderBy:{createdAt:'desc'},
      take:100,
    }),
  ]);
  const rollbackMap=new Map(rollbacks.map(r=>[r.entityId,r]));
  return updates.map(u=>{
    const meta=(u.afterJson&&typeof u.afterJson==='object'?u.afterJson:{}) as Record<string,any>;
    const rb=rollbackMap.get(u.entityId);
    return {
      batchId:u.entityId,
      actorEmail:u.actorEmail??'admin',
      scope:String(meta.scope??'products'),
      operation:String(meta.operation??'percent_price'),
      summary:String(meta.summary??'Bulk price/GST update'),
      affectedCount:Number(meta.affectedCount??0),
      createdAt:u.createdAt.toISOString(),
      rolledBack:Boolean(rb),
      rolledBackAt:rb?rb.createdAt.toISOString():null,
      rolledBackBy:rb?.actorEmail??null,
    };
  });
}

export async function rollbackBulkPricingBatch(
  actor:{id:string;email:string;role?:string},
  batchId:string,
  meta?:{ipAddress?:string;requestId?:string},
) {
  const cleanBatchId=z.string().trim().min(4).max(60).parse(batchId);
  const outcome=await transaction(async client=>{
    const [batchLog,existingRollback]=await Promise.all([
      client.auditLog.findFirst({
        where:{entityType:'bulk_pricing_batch',entityId:cleanBatchId,action:'BULK_PRICE_GST_UPDATE'},
        orderBy:{createdAt:'desc'},
      }),
      client.auditLog.findFirst({
        where:{entityType:'bulk_pricing_batch',entityId:cleanBatchId,action:'BULK_PRICE_GST_ROLLBACK'},
      }),
    ]);
    if(!batchLog)throw new Problem('Bulk pricing batch not found.',404);
    if(existingRollback)throw new Problem('This bulk pricing batch has already been rolled back.',409);

    const snapshot=(batchLog.beforeJson&&typeof batchLog.beforeJson==='object'?batchLog.beforeJson:{}) as Record<string,any>;
    const items=Array.isArray(snapshot.items)?(snapshot.items as Record<string,any>[]):[];
    if(items.length===0)throw new Problem('No restorable snapshot items found for this batch.',400);

    let restoredCount=0;
    for(const item of items) {
      if(item.kind==='product'||item.kind==='service') {
        await save(client,item.kind,String(item.key),item.data as RecordData,item.ownerId??undefined);
        restoredCount++;
      } else if(item.kind==='warehouse') {
        await save(client,'warehouse',String(item.key),item.data as RecordData,item.ownerId??undefined);
        if(item.layout) {
          const prevDraft=item.layout.draft;
          const prevPublished=item.layout.published;
          const curLayout=await client.warehouseLayout.findUnique({where:{warehouse:String(item.key)}});
          const nextRevision=(curLayout?.revision??0)+1;
          const nextVersion=prevPublished?(curLayout?.version??0)+1:(curLayout?.version??0);
          await client.warehouseLayout.update({
            where:{warehouse:String(item.key)},
            data:{
              draft:toJson(prevDraft),
              ...(prevPublished?{published:toJson(prevPublished),version:nextVersion}:{}),
              revision:nextRevision,
            },
          });
          if(prevPublished) {
            const parsedPub=layoutSchema.parse(prevPublished);
            await client.warehouseLayoutVersion.create({
              data:{warehouse:String(item.key),version:nextVersion,design:toJson(parsedPub),actorId:actor.id},
            });
            for(const unit of parsedPub.units) {
              await client.storagePosition.updateMany({
                where:{warehouse:String(item.key),code:unit.code},
                data:{details:toJson(unit)},
              });
            }
          }
        }
        restoredCount++;
      } else if(item.kind==='site_config_addons'&&Array.isArray(item.addons)) {
        const currentCfg=await getSiteConfig(client);
        const restoredCfg={
          ...currentCfg,
          version:(currentCfg.version||1)+1,
          calculators:{
            ...currentCfg.calculators,
            standardWarehouseAddons:item.addons,
          },
        };
        await save(client,'settings','site_config',restoredCfg as unknown as RecordData);
        restoredCount+=item.addons.length;
      }
    }

    await writeAuditLog(client,{
      actorUserId:actor.id,
      actorEmail:actor.email,
      actorRole:actor.role,
      action:'BULK_PRICE_GST_ROLLBACK',
      entityType:'bulk_pricing_batch',
      entityId:cleanBatchId,
      beforeJson:batchLog.afterJson??undefined,
      afterJson:{restoredCount,rolledBackBatchId:cleanBatchId,scope:snapshot.scope},
      ipAddress:meta?.ipAddress,
      requestId:meta?.requestId,
    });

    await save(client,'audit',auditRef(),{
      actor:actor.email,
      actorId:actor.id,
      action:'bulk_pricing_rollback',
      target:'bulk_pricing_batch',
      reference:cleanBatchId,
      summary:`Rolled back ${cleanBatchId} (${restoredCount} record(s) restored)`,
      changes:[{field:'restoredCount',before:0,after:restoredCount}],
    },actor.id);

    return {ok:true,batchId:cleanBatchId,restoredCount};
  });

  revalidateStorefront('bulk_pricing');
  return outcome;
}

// Keep unused import guard clean
export {saveSiteConfig};
