import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {db,get,save,transaction} from '@backend/db/db';
import {active} from '@backend/db/db';
import {sanitizeCsvCell} from '@shared/csv-safe';

const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
const ref=(prefix:string)=>prefix+'-'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();

export const ALLOWED_INVENTORY_UNITS=['carton','cartons','pallet','pallets','unit','units','box','boxes','bin','bins','crate','crates'] as const;

export const CSV_TEMPLATE_TEXT=
  'warehouse,sku,title,unit,expected_qty\n'+
  'ranchi-layout-preview,SKU-DEMO-01,Cotton Kurta Set (M),cartons,10\n'+
  'ranchi-layout-preview,SKU-DEMO-02,Canvas Tote Pack,units,40\n';

export type CsvPreviewRow={
  rowNumber:number;
  warehouse:string;
  sku:string;
  title:string;
  unit:string;
  expectedQty:number;
  status:'valid'|'duplicate'|'error';
  errors:string[];
};

export type CsvPreviewResult={
  fileName:string;
  fileHash:string;
  alreadyCommitted:boolean;
  totalRows:number;
  validCount:number;
  duplicateCount:number;
  errorCount:number;
  rows:CsvPreviewRow[];
};

function parseCsvLines(csvText:string):string[][] {
  const lines=csvText
    .replace(/\r\n/g,'\n')
    .replace(/\r/g,'\n')
    .split('\n')
    .map(l=>l.trim())
    .filter(Boolean);
  return lines.map(line=>{
    const out:string[]=[];
    let cur='',inQuotes=false;
    for(let i=0;i<line.length;i++) {
      const ch=line[i];
      if(ch==='"') {
        if(inQuotes&&line[i+1]==='"'){cur+='"';i++;}
        else inQuotes=!inQuotes;
      } else if(ch===','&&!inQuotes) {
        out.push(cur.trim());
        cur='';
      } else cur+=ch;
    }
    out.push(cur.trim());
    return out;
  });
}

export async function previewInventoryCsv(
  workspaceId:string,
  raw:unknown,
):Promise<CsvPreviewResult> {
  const input=z.object({
    fileName:z.string().trim().min(1).max(160).default('inventory.csv'),
    csvText:z.string().min(5).max(500_000),
    knownSkus:z.array(z.string().trim().min(1)).optional(),
  }).parse(raw);

  const fileHash=sha(input.csvText.trim());
  const existingBatch=await db.inventoryImportBatch.findUnique({
    where:{workspaceId_fileHash:{workspaceId,fileHash}},
  });

  const grid=parseCsvLines(input.csvText);
  if(grid.length<2)throw new Problem('CSV must include a header row and at least one inventory row.');
  const header=grid[0].map(h=>h.toLowerCase().replace(/[^a-z0-9_]/g,''));
  const col=(name:string)=>{
    const aliases:Record<string,string[]>={
      warehouse:['warehouse','facility','warehousekey'],
      sku:['sku','skucode','itemcode'],
      title:['title','productname','name','item'],
      unit:['unit','uom','packaging'],
      expected_qty:['expectedqty','expected_qty','quantity','qty'],
    };
    const match=aliases[name]??[name];
    return header.findIndex(h=>match.includes(h));
  };
  const iWh=col('warehouse'),iSku=col('sku'),iTitle=col('title'),iUnit=col('unit'),iQty=col('expected_qty');
  if(iSku<0||iQty<0)throw new Problem('CSV header must include sku and expected_qty columns.');

  const [existingExpected,existingInv]=await Promise.all([
    db.sellerExpectedStock.findMany({where:{workspaceId}}),
    db.warehouseInventory.findMany({where:{workspaceId},select:{warehouse:true,sku:true}}),
  ]);
  const knownSet=new Set<string>([
    ...existingExpected.map(r=>r.sku.toUpperCase()),
    ...existingInv.map(r=>r.sku.toUpperCase()),
    ...(input.knownSkus??[]).map(s=>s.toUpperCase()),
  ]);
  const enforceKnownSku=Boolean(input.knownSkus&&input.knownSkus.length>0);

  const seenInFile=new Set<string>();
  const rows:CsvPreviewRow[]=[];
  const warehouseCache=new Map<string,boolean>();

  for(let idx=1;idx<grid.length;idx++) {
    const cols=grid[idx];
    const warehouse=(iWh>=0?cols[iWh]:'ranchi-layout-preview')||'ranchi-layout-preview';
    const sku=(cols[iSku]??'').trim().toUpperCase();
    const title=(iTitle>=0?cols[iTitle]:'')||sku||'Unnamed SKU';
    const unit=((iUnit>=0?cols[iUnit]:'cartons')||'cartons').toLowerCase();
    const rawQty=cols[iQty]??'';
    const qty=Number(rawQty);

    const errors:string[]=[];
    if(!sku||sku==='UNKNOWN')errors.push('Unknown or missing SKU');
    else if(enforceKnownSku&&!knownSet.has(sku))errors.push(`Unknown SKU "${sku}"`);

    if(!warehouseCache.has(warehouse)) {
      const wh=await get('warehouse',warehouse);
      warehouseCache.set(warehouse,Boolean(wh&&active(wh)));
    }
    if(!warehouseCache.get(warehouse))errors.push(`Unknown or inactive warehouse "${warehouse}"`);

    if(!(ALLOWED_INVENTORY_UNITS as readonly string[]).includes(unit)) {
      errors.push(`Invalid unit "${unit}"`);
    }
    if(!Number.isInteger(qty)||qty<=0||qty>1_000_000) {
      errors.push(`Invalid quantity "${rawQty}" (must be a positive integer)`);
    }

    const dedupeKey=`${warehouse}::${sku}`;
    const isDuplicateInFile=seenInFile.has(dedupeKey);
    seenInFile.add(dedupeKey);

    let status:'valid'|'duplicate'|'error'='valid';
    if(errors.length)status='error';
    else if(isDuplicateInFile||existingBatch) {
      status='duplicate';
      if(isDuplicateInFile)errors.push(`Duplicate SKU "${sku}" in file`);
      if(existingBatch)errors.push(`CSV batch already imported previously (${existingBatch.id.slice(0,8)})`);
    }

    rows.push({
      rowNumber:idx+1,
      warehouse,
      sku,
      title,
      unit,
      expectedQty:Number.isFinite(qty)?Math.max(0,Math.trunc(qty)):0,
      status,
      errors,
    });
  }

  return {
    fileName:input.fileName,
    fileHash,
    alreadyCommitted:Boolean(existingBatch),
    totalRows:rows.length,
    validCount:rows.filter(r=>r.status==='valid').length,
    duplicateCount:rows.filter(r=>r.status==='duplicate').length,
    errorCount:rows.filter(r=>r.status==='error').length,
    rows,
  };
}

/**
 * Commits validated CSV rows as EXPECTED stock (`SellerExpectedStock`) only.
 * Importing the exact same CSV twice (`workspaceId_fileHash` unique constraint) returns the original
 * summary without duplicating inventory or expected quantities.
 * Expected stock NEVER becomes physical `WarehouseInventory.received` without a Goods Receipt or Admin opening balance.
 */
export async function commitInventoryCsv(
  actor:{id:string;email:string},
  workspaceId:string,
  raw:unknown,
) {
  const input=z.object({
    fileName:z.string().trim().min(1).max(160).default('inventory.csv'),
    csvText:z.string().min(5).max(500_000),
    knownSkus:z.array(z.string().trim().min(1)).optional(),
  }).parse(raw);

  const preview=await previewInventoryCsv(workspaceId,input);
  const existingBatch=await db.inventoryImportBatch.findUnique({
    where:{workspaceId_fileHash:{workspaceId,fileHash:preview.fileHash}},
  });
  if(existingBatch) {
    return {
      batch:existingBatch,
      idempotentReplay:true,
      preview,
      message:'This exact CSV file was already imported; no duplicate inventory was created.',
    };
  }

  if(preview.validCount===0) {
    throw new Problem('No valid rows to import. Resolve validation errors first.',422);
  }

  return transaction(async client=>{
    const race=await client.inventoryImportBatch.findUnique({
      where:{workspaceId_fileHash:{workspaceId,fileHash:preview.fileHash}},
    });
    if(race)return {batch:race,idempotentReplay:true,preview,message:'Duplicate CSV import ignored.'};

    const batch=await client.inventoryImportBatch.create({
      data:{
        workspaceId,
        fileHash:preview.fileHash,
        fileName:preview.fileName,
        status:'COMMITTED',
        totalRows:preview.totalRows,
        validRows:preview.validCount,
        duplicateRows:preview.duplicateCount,
        errorRows:preview.errorCount,
        summaryJson:{
          importedSkus:preview.rows.filter(r=>r.status==='valid').map(r=>({warehouse:r.warehouse,sku:r.sku,expectedQty:r.expectedQty,unit:r.unit})),
          skippedRows:preview.rows.filter(r=>r.status!=='valid'),
        },
        createdByUserId:actor.id,
      },
    });

    for(const row of preview.rows) {
      if(row.status!=='valid')continue;
      const existing=await client.sellerExpectedStock.findUnique({
        where:{workspaceId_warehouse_sku:{workspaceId,warehouse:row.warehouse,sku:row.sku}},
      });
      await client.sellerExpectedStock.upsert({
        where:{workspaceId_warehouse_sku:{workspaceId,warehouse:row.warehouse,sku:row.sku}},
        create:{
          workspaceId,
          warehouse:row.warehouse,
          sku:row.sku,
          title:row.title,
          unit:row.unit,
          expectedQty:row.expectedQty,
          sourceBatchId:batch.id,
        },
        update:{
          title:row.title,
          unit:row.unit,
          expectedQty:(existing?.expectedQty??0)+row.expectedQty,
          sourceBatchId:batch.id,
        },
      });
    }

    await save(client,'audit',ref('ZA'),{
      actor:actor.email,actorId:actor.id,action:'commit expected inventory csv',
      target:'inventory_import_batch',reference:batch.id,workspaceId,validRows:preview.validCount,
    },actor.id);

    return {
      batch,
      idempotentReplay:false,
      preview,
      message:`Imported ${preview.validCount} expected SKU row(s). Physical stock increases only upon goods receipt.`,
    };
  });
}

export async function listWorkspaceExpectedAndBatches(workspaceId:string) {
  const [expected,batches]=await Promise.all([
    db.sellerExpectedStock.findMany({where:{workspaceId},orderBy:{updatedAt:'desc'}}),
    db.inventoryImportBatch.findMany({where:{workspaceId},orderBy:{createdAt:'desc'},take:30}),
  ]);
  return {expected,batches};
}

/**
 * Audited admin-only operation to convert legacy/verified opening stock into physical WarehouseInventory.
 */
export async function adminRecordOpeningBalance(
  adminActor:{id:string;email:string},
  raw:unknown,
) {
  const input=z.object({
    workspaceId:z.string().min(1),
    warehouse:z.string().min(1),
    bookingKey:z.string().min(1),
    position:z.string().min(1),
    sku:z.string().trim().min(1).max(60),
    title:z.string().trim().min(1).max(160),
    quantity:z.number().int().positive().max(1_000_000),
    reason:z.string().trim().min(3).max(400),
  }).parse(raw);

  return transaction(async client=>{
    const ws=await client.workspace.findUnique({where:{id:input.workspaceId}});
    if(!ws)throw new Problem('Workspace not found.',404);
    const sku=input.sku.toUpperCase();
    const existing=await client.warehouseInventory.findUnique({
      where:{bookingKey_position_sku:{bookingKey:input.bookingKey,position:input.position,sku}},
    });
    const inv=existing
      ?await client.warehouseInventory.update({
        where:{id:existing.id},
        data:{received:existing.received+input.quantity,workspaceId:ws.id},
      })
      :await client.warehouseInventory.create({
        data:{
          warehouse:input.warehouse,
          bookingKey:input.bookingKey,
          position:input.position,
          ownerId:ws.createdByUserId,
          workspaceId:ws.id,
          sku,
          title:input.title,
          received:input.quantity,
        },
      });
    await save(client,'audit',ref('ZA'),{
      actor:adminActor.email,actorId:adminActor.id,action:'opening balance stock',
      target:'warehouse_inventory',reference:inv.id,workspaceId:ws.id,sku,quantity:input.quantity,reason:input.reason,
    },adminActor.id);
    return inv;
  });
}

export async function exportWorkspaceInventoryCsv(workspaceId:string):Promise<string> {
  const rows=await db.warehouseInventory.findMany({
    where:{workspaceId},
    orderBy:[{warehouse:'asc'},{position:'asc'},{sku:'asc'}],
  });
  const header='warehouse,booking_key,position,sku,title,received,damaged,dispatched,onsite_balance\n';
  const lines=rows.map(r=>{
    const onsite=Math.max(0,r.received+r.returned-r.dispatched-r.damaged);
    return [sanitizeCsvCell(r.warehouse),sanitizeCsvCell(r.bookingKey),sanitizeCsvCell(r.position),sanitizeCsvCell(r.sku),sanitizeCsvCell(r.title),r.received,r.damaged,r.dispatched,onsite].join(',');
  });
  return header+lines.join('\n')+'\n';
}
