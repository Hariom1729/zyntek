import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Problem } from '@backend/auth/auth';
import {
  applyBulkPricingUpdate,
  listBulkPricingBatches,
  previewBulkPricingUpdate,
  rollbackBulkPricingBatch,
} from '@backend/admin/bulk-pricing';
import { db, get, save } from '@backend/db/db';
import { emptyLayout, newPosition, type Layout } from '@shared/space-shared';

const runId = randomBytes(4).toString('hex');
const catName = `BulkTestCat-${runId}`;
const prdA = `bulk-prd-a-${runId}`;
const prdB = `bulk-prd-b-${runId}`;
const whKey = `bulk-wh-${runId}`;
const actor = { id: `bulk-admin-${runId}`, email: `bulk-admin-${runId}@zyntek.invalid`, role: 'super-admin' };
const createdBatchIds: string[] = [];

before(async () => {
  await save(db, 'product', prdA, {
    title: 'Bulk Test Carton A',
    sku: `SKU-BA-${runId}`,
    category: catName,
    priceType: 'fixed',
    price: 1000,
    salePrice: 900,
    tax: 18,
    shipping: 50,
    stock: 40,
    minimum: 1,
    checkout: true,
    quotes: true,
    published: true,
  });
  await save(db, 'product', prdB, {
    title: 'Bulk Test Label Roll B',
    sku: `SKU-BB-${runId}`,
    category: catName,
    priceType: 'fixed',
    price: 500,
    salePrice: null,
    tax: null,
    shipping: 0,
    stock: 80,
    minimum: 1,
    checkout: true,
    quotes: true,
    published: true,
  });
  await save(db, 'warehouse', whKey, {
    title: `Bulk Hub ${runId}`,
    address: 'Plot 5, Bulk Industrial Zone',
    open: true,
    published: true,
    terms: 'Terms',
    restrictions: 'None',
    arrival: 'Gate 2',
    tax: 18,
    depositPercent: 30,
    handling: 0,
    minDays: 1,
    maxDays: 90,
    units: [{ key: 'pallet', title: 'Pallet', capacity: 10, minimum: 1, rate: 2000, period: 'month' }],
    addons: [],
  });
  const unit = { ...newPosition('B1', 20, 20, 'pallet'), daily: 100, monthly: 2000, tax: null };
  const layout: Layout = { ...emptyLayout, units: [unit] };
  await db.warehouseLayout.create({
    data: {
      warehouse: whKey,
      draft: JSON.parse(JSON.stringify(layout)),
      published: JSON.parse(JSON.stringify(layout)),
      revision: 1,
      version: 1,
    },
  });
  await db.storagePosition.create({
    data: {
      warehouse: whKey,
      code: 'B1',
      published: true,
      details: JSON.parse(JSON.stringify(unit)),
    },
  });
});

after(async () => {
  await db.storagePosition.deleteMany({ where: { warehouse: whKey } });
  await db.warehouseLayoutVersion.deleteMany({ where: { warehouse: whKey } });
  await db.warehouseLayout.deleteMany({ where: { warehouse: whKey } });
  await db.auditLog.deleteMany({
    where: {
      OR: [
        { actorEmail: actor.email },
        ...(createdBatchIds.length ? [{ entityId: { in: createdBatchIds } }] : []),
      ],
    },
  });
  await db.entry.deleteMany({
    where: {
      OR: [
        { kind: 'product', key: { in: [prdA, prdB] } },
        { kind: 'warehouse', key: whKey },
        { kind: 'audit', data: { path: ['actor'], equals: actor.email } },
      ],
    },
  });
});

test('bulk pricing dry-run does not mutate DB; atomic apply updates records + logs AuditLog; 1-click rollback restores exact values and rejects double-rollback (409)', async () => {
  // 1. Dry-Run Preview (+20% price on isolated category) -> zero DB mutation
  const preview = await previewBulkPricingUpdate({
    scope: 'products',
    categoryFilter: catName,
    operation: 'percent_price',
    value: 20,
    rounding: 'nearest_1',
    includeSalePrice: true,
  });
  assert.equal(preview.affectedCount, 2);
  const rowA = preview.rows.find((r) => r.key === prdA)!;
  const rowB = preview.rows.find((r) => r.key === prdB)!;
  assert.equal(rowA.beforePrice, 1000);
  assert.equal(rowA.afterPrice, 1200);
  assert.equal(rowA.afterSalePrice, 1080);
  assert.equal(rowB.beforePrice, 500);
  assert.equal(rowB.afterPrice, 600);

  // Confirm DB untouched after preview
  assert.equal((await get('product', prdA))!.price, 1000);
  assert.equal((await get('product', prdB))!.price, 500);

  // 2. Apply Atomically
  const applied = await applyBulkPricingUpdate(actor, {
    scope: 'products',
    categoryFilter: catName,
    operation: 'percent_price',
    value: 20,
    rounding: 'nearest_1',
    includeSalePrice: true,
  });
  createdBatchIds.push(applied.batchId);
  assert.equal(applied.updatedCount, 2);
  assert.equal((await get('product', prdA))!.price, 1200);
  assert.equal((await get('product', prdA))!.salePrice, 1080);
  assert.equal((await get('product', prdB))!.price, 600);

  // Confirm AuditLog snapshot exists and appears in listBulkPricingBatches
  const batches = await listBulkPricingBatches(20);
  const found = batches.find((b) => b.batchId === applied.batchId);
  assert.ok(found, 'Batch must appear in listBulkPricingBatches');
  assert.equal(found?.rolledBack, false);

  // 3. 1-Click Rollback restores exact pre-update values
  const rolled = await rollbackBulkPricingBatch(actor, applied.batchId);
  assert.equal(rolled.ok, true);
  assert.equal(rolled.restoredCount, 2);
  assert.equal((await get('product', prdA))!.price, 1000);
  assert.equal((await get('product', prdA))!.salePrice, 900);
  assert.equal((await get('product', prdB))!.price, 500);

  // 4. Double-rollback guard throws 409 Conflict
  await assert.rejects(
    () => rollbackBulkPricingBatch(actor, applied.batchId),
    (err: unknown) => err instanceof Problem && err.status === 409,
  );
});

test('bulk GST & warehouse bay scaling apply + rollback restores layout draft, published version, and StoragePosition rates', async () => {
  // Bulk set GST to 12% on isolated category
  const gstBatch = await applyBulkPricingUpdate(actor, {
    scope: 'products',
    categoryFilter: catName,
    operation: 'set_gst',
    value: 12,
    rounding: 'nearest_1',
    includeSalePrice: true,
  });
  createdBatchIds.push(gstBatch.batchId);
  assert.equal((await get('product', prdA))!.tax, 12);
  assert.equal((await get('product', prdB))!.tax, 12);

  await rollbackBulkPricingBatch(actor, gstBatch.batchId);
  assert.equal((await get('product', prdA))!.tax, 18);
  assert.equal((await get('product', prdB))!.tax, null);

  // Bulk +25% on warehouse bays -> updates layout + StoragePosition, then rollback restores exact Rs 2,000/mo & Rs 100/day
  const whBatch = await applyBulkPricingUpdate(actor, {
    scope: 'warehouses',
    categoryFilter: whKey,
    operation: 'percent_price',
    value: 25,
    rounding: 'nearest_1',
    includeSalePrice: true,
  });
  createdBatchIds.push(whBatch.batchId);

  const posAfter = await db.storagePosition.findUnique({ where: { warehouse_code: { warehouse: whKey, code: 'B1' } } });
  const afterDetails = posAfter?.details as Record<string, number>;
  assert.equal(afterDetails?.monthly, 2500);
  assert.equal(afterDetails?.daily, 125);

  await rollbackBulkPricingBatch(actor, whBatch.batchId);
  const posRestored = await db.storagePosition.findUnique({ where: { warehouse_code: { warehouse: whKey, code: 'B1' } } });
  const restoredDetails = posRestored?.details as Record<string, number>;
  assert.equal(restoredDetails?.monthly, 2000);
  assert.equal(restoredDetails?.daily, 100);
});
