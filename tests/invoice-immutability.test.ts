import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { db, get, save } from '@backend/db/db';
import { confirmPayment, quoteCart } from '@backend/commerce/commerce';
import { syncOrderRecord, syncWarehouseBookingRecord } from '@backend/commerce/normalized-commerce';
import { receiptPdf, resolveFrozenGstBreakdown } from '@backend/commerce/receipt-pdf';
import { getSiteConfig, saveSiteConfig } from '@backend/admin/site-config';
import { type SiteConfig } from '@shared/site-config-shared';
import { priceSpaces } from '@backend/warehouse/warehouse-spaces';
import { asDate, emptyLayout, indiaDate, iso, newPosition, type Layout } from '@shared/space-shared';

const runId = randomBytes(4).toString('hex');
const prdKey = `imm-prd-${runId}`;
const whKey = `imm-wh-${runId}`;
const orderRef = `ZO-IMM-${runId.toUpperCase()}`;
const bookingRef = `ZB-IMM-${runId.toUpperCase()}`;
const orderPayId = `pay_imm_ord_${runId}`;
const orderRzpId = `order_imm_ord_${runId}`;
const bookingPayId = `pay_imm_bkg_${runId}`;
const bookingRzpId = `order_imm_bkg_${runId}`;
const actor = { id: `imm-admin-${runId}`, email: `imm-admin-${runId}@zyntek.invalid`, role: 'super-admin' };
const buyerEmail = `imm-buyer-${runId}@example.invalid`;
const start = iso(new Date(asDate(indiaDate()).getTime() + 12 * 86400_000));
const end = iso(new Date(asDate(indiaDate()).getTime() + 14 * 86400_000)); // 2 days

let originalSiteConfig: SiteConfig;
let buyerUserId = '';
let holdId = '';

before(async () => {
  originalSiteConfig = await getSiteConfig();

  const buyer = await db.user.create({
    data: {
      email: buyerEmail,
      name: 'Immutability Test Seller',
      passwordHash: 'test-hash-not-used-for-login',
      role: 'seller',
    },
  });
  buyerUserId = buyer.id;

  // Set global GST to 18% and shipping to 0
  await saveSiteConfig(
    actor,
    {
      tax: {
        defaultProductGstPct: 18,
        defaultWarehouseGstPct: 18,
        defaultServiceGstPct: 18,
        merchantGstin: '20AAICZ9412K1Z5',
        merchantStateCode: '20',
      },
      commerce: {
        defaultShippingFeeInr: 0,
        freeShippingThresholdInr: 0,
        defaultDepositPercent: 100,
      },
    },
    { partial: true },
  );

  // Seed product inheriting global GST (tax: null) at Rs 2,000
  await save(db, 'product', prdKey, {
    title: 'Immutability Master Carton',
    sku: `SKU-IMM-${runId}`,
    category: 'ImmutabilityTest',
    priceType: 'fixed',
    price: 2000,
    tax: null,
    shipping: 0,
    stock: 20,
    minimum: 1,
    checkout: true,
    quotes: true,
    published: true,
  });

  // Seed mapped warehouse inheriting global GST (tax: null) with bay A1 @ Rs 1,000/day
  await save(db, 'warehouse', whKey, {
    title: 'Immutability Hub',
    address: 'Plot 99, Ranchi Industrial Estate',
    open: true,
    published: true,
    terms: 'Standard storage terms',
    restrictions: 'None',
    arrival: 'Report at Gate B',
    tax: null,
    depositPercent: null,
    handling: 0,
    minDays: 1,
    maxDays: 90,
    units: [{ key: 'pallet', title: 'Pallet', capacity: 10, minimum: 1, rate: 1000, period: 'day' }],
    addons: [],
  });
  const unitA1 = { ...newPosition('A1', 20, 20, 'pallet'), daily: 1000, monthly: 24000, tax: null };
  const layout: Layout = { ...emptyLayout, units: [unitA1] };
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
      code: 'A1',
      published: true,
      details: JSON.parse(JSON.stringify(unitA1)),
    },
  });
});

after(async () => {
  if (originalSiteConfig) {
    await saveSiteConfig(actor, originalSiteConfig, { partial: false });
  }
  await db.bookingQrRef.deleteMany({ where: { bookingKey: bookingRef } });
  await db.storageAllocation.deleteMany({ where: { warehouse: whKey } });
  await db.warehouseSpaceHold.deleteMany({ where: { warehouse: whKey } });
  await db.storagePosition.deleteMany({ where: { warehouse: whKey } });
  await db.warehouseLayoutVersion.deleteMany({ where: { warehouse: whKey } });
  await db.warehouseLayout.deleteMany({ where: { warehouse: whKey } });
  await db.paymentTransaction.deleteMany({
    where: { razorpayPaymentId: { in: [orderPayId, bookingPayId] } },
  });
  await db.order.deleteMany({ where: { orderNumber: orderRef } });
  await db.warehouseBooking.deleteMany({ where: { bookingKey: bookingRef } });
  await db.auditLog.deleteMany({
    where: {
      OR: [
        { actorEmail: actor.email },
        { entityId: { in: [orderRef, bookingRef] } },
      ],
    },
  });
  await db.entry.deleteMany({
    where: {
      OR: [
        { kind: 'product', key: prdKey },
        { kind: 'warehouse', key: whKey },
        { kind: 'order', key: orderRef },
        { kind: 'booking', key: bookingRef },
        { kind: 'payment', key: { in: [orderPayId, bookingPayId] } },
        { kind: 'provider-order', key: { in: [orderRzpId, bookingRzpId] } },
        { kind: 'notification', data: { path: ['reference'], equals: orderRef } },
        { kind: 'notification', data: { path: ['reference'], equals: bookingRef } },
        { kind: 'audit', data: { path: ['actor'], equals: actor.email } },
      ],
    },
  });
  if (buyerUserId) {
    await db.user.deleteMany({ where: { id: buyerUserId } });
  }
});

test('historical paid orders & warehouse bookings remain 100% immutable after global GST changes to 12% and prices jump +25%', async () => {
  // === 1. Capture Product Order at 18% GST & Rs 2,000 ===
  const initialOrderQuote = await quoteCart(db, { items: [{ product: prdKey, quantity: 1 }] });
  assert.equal(initialOrderQuote.subtotal, 200_000);
  assert.equal(initialOrderQuote.tax, 36_000); // 18% of 2,000
  assert.equal(initialOrderQuote.total, 236_000);
  assert.equal(initialOrderQuote.effectiveTaxRatePct, 18);

  await save(
    db,
    'order',
    orderRef,
    {
      ...initialOrderQuote,
      items: initialOrderQuote.items,
      address: '21 MG Road, Ranchi',
      company: 'Old Rate Pvt Ltd',
      gst: '20BBBCZ1234A1Z1', // Intra-state Jharkhand -> CGST 9% + SGST 9%
      status: 'pending',
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      providerOrder: orderRzpId,
    },
    buyerUserId,
  );
  await save(db, 'provider-order', orderRzpId, { targetKind: 'order', reference: orderRef }, buyerUserId);

  const capturedOrderPayment = await confirmPayment(
    {
      id: orderPayId,
      order_id: orderRzpId,
      amount: initialOrderQuote.total,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    },
    `evt-imm-ord-${runId}`,
  );

  // Verify frozen snapshot & normalized Order lock
  assert.equal(capturedOrderPayment.invoice.schemaVersion, 1);
  assert.equal(capturedOrderPayment.invoice.effectiveTaxRatePct, 18);
  assert.equal(capturedOrderPayment.invoice.taxSummary.mode, 'CGST_SGST');
  assert.equal(capturedOrderPayment.invoice.taxSummary.effectiveRatePct, 18);
  assert.equal(capturedOrderPayment.invoice.taxSummary.halfRatePct, 9);
  assert.equal(capturedOrderPayment.invoice.taxSummary.cgstPaise, 18_000);
  assert.equal(capturedOrderPayment.invoice.taxSummary.sgstPaise, 18_000);

  const lockedOrderRow = await db.order.findUnique({ where: { orderNumber: orderRef } });
  assert.ok(lockedOrderRow?.pricingLockedAt, 'Order.pricingLockedAt must be set upon capture');
  assert.equal(lockedOrderRow?.effectiveGstRateBps, 1800);
  assert.equal(lockedOrderRow?.gstPaise, 36_000);
  assert.equal(lockedOrderRow?.totalPaise, 236_000);

  // === 2. Capture Mapped Warehouse Booking at 18% GST & Rs 1,000/day × 2 days = Rs 2,000 ===
  const facilityBefore = (await get('warehouse', whKey))!;
  const layoutRowBefore = (await db.warehouseLayout.findUnique({ where: { warehouse: whKey } }))!;
  const initialSpaceQuote = await priceSpaces(
    db,
    facilityBefore,
    layoutRowBefore.published as unknown as Layout,
    { start, end, billing: 'daily', codes: ['A1'], count: 1, weight: 0, category: '' },
    { addons: [], deposit: false },
  );
  assert.equal(initialSpaceQuote.subtotal, 200_000);
  assert.equal(initialSpaceQuote.tax, 36_000);
  assert.equal(initialSpaceQuote.total, 236_000);

  const hold = await db.warehouseSpaceHold.create({
    data: {
      warehouse: whKey,
      ownerId: buyerUserId,
      start: asDate(start),
      end: asDate(end),
      expiresAt: new Date(Date.now() + 15 * 60_000),
      state: 'payment_started',
      bookingKey: bookingRef,
      selection: { start, end, billing: 'daily', codes: ['A1'], count: 1, weight: 0, category: '' },
    },
  });
  holdId = hold.id;
  await db.storageAllocation.create({
    data: {
      warehouse: whKey,
      position: 'A1',
      start: asDate(start),
      end: asDate(end),
      kind: 'hold',
      holdId: hold.id,
      bookingKey: bookingRef,
      ownerId: buyerUserId,
    },
  });
  const { token: _t, units: _u, ...pricingOnly } = initialSpaceQuote;
  await save(
    db,
    'booking',
    bookingRef,
    {
      ...pricingOnly,
      mapped: true,
      spaceHold: holdId,
      facility: whKey,
      facilityName: facilityBefore.title,
      unit: 'mapped',
      unitTitle: 'pallet',
      positionCodes: ['A1'],
      start,
      end,
      quantity: 1,
      company: 'Interstate Seller LLP',
      gst: '27CCCDZ9876B1Z2', // Maharashtra -> Inter-state IGST 18%
      name: 'Immutability Seller',
      email: buyerEmail,
      phone: '+919999999999',
      billingAddress: 'Andheri East, Mumbai',
      status: 'payment_started',
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      providerOrder: bookingRzpId,
    },
    buyerUserId,
  );
  await save(db, 'provider-order', bookingRzpId, { targetKind: 'booking', reference: bookingRef }, buyerUserId);

  const capturedBookingPayment = await confirmPayment(
    {
      id: bookingPayId,
      order_id: bookingRzpId,
      amount: initialSpaceQuote.total,
      currency: 'INR',
      status: 'captured',
      method: 'netbanking',
    },
    `evt-imm-bkg-${runId}`,
  );
  assert.equal(capturedBookingPayment.invoice.taxSummary.mode, 'IGST');
  assert.equal(capturedBookingPayment.invoice.taxSummary.effectiveRatePct, 18);
  assert.equal(capturedBookingPayment.invoice.taxSummary.igstPaise, 36_000);

  const pdfOrderBefore = await receiptPdf(capturedOrderPayment, 'payment');
  const pdfBookingBefore = await receiptPdf(capturedBookingPayment, 'invoice');
  assert.ok(pdfOrderBefore.byteLength > 500);
  assert.ok(pdfBookingBefore.byteLength > 500);

  // === 3. NOW MUTATE GLOBAL GST TO 12% AND INCREASE PRICES BY +25% ===
  await saveSiteConfig(
    actor,
    {
      tax: {
        defaultProductGstPct: 12,
        defaultWarehouseGstPct: 12,
        merchantGstin: '29NEWGST9999Z1Z5',
        merchantStateCode: '29',
        defaultWarehouseSacCode: '996799',
      },
    },
    { partial: true },
  );

  const curPrd = (await get('product', prdKey))!;
  await save(db, 'product', prdKey, { ...curPrd, price: 2500 }); // +25%

  const newUnitA1 = { ...newPosition('A1', 20, 20, 'pallet'), daily: 1250, monthly: 30000, tax: null }; // +25%
  const newLayout: Layout = { ...emptyLayout, units: [newUnitA1] };
  await db.warehouseLayout.update({
    where: { warehouse: whKey },
    data: {
      draft: JSON.parse(JSON.stringify(newLayout)),
      published: JSON.parse(JSON.stringify(newLayout)),
      revision: 2,
      version: 2,
    },
  });

  // === 4. Verify NEW quotes IMMEDIATELY reflect 12% GST and +25% price ===
  const newOrderQuote = await quoteCart(db, { items: [{ product: prdKey, quantity: 1 }] });
  assert.equal(newOrderQuote.subtotal, 250_000); // Rs 2,500
  assert.equal(newOrderQuote.effectiveTaxRatePct, 12);
  assert.equal(newOrderQuote.tax, 30_000); // 12% of 2,500
  assert.equal(newOrderQuote.total, 280_000);

  const newSpaceQuote = await priceSpaces(
    db,
    (await get('warehouse', whKey))!,
    newLayout,
    { start, end, billing: 'daily', codes: ['A1'], count: 1, weight: 0, category: '' },
    { addons: [], deposit: false },
  );
  assert.equal(newSpaceQuote.subtotal, 250_000); // Rs 1,250 × 2
  assert.equal(newSpaceQuote.effectiveTaxRatePct, 12);
  assert.equal(newSpaceQuote.tax, 30_000);
  assert.equal(newSpaceQuote.total, 280_000);

  // === 5. Verify HISTORICAL paid records & regenerated receiptPdf() stayed 100% IMMUTABLE ===
  // Even if syncOrderRecord / syncWarehouseBookingRecord runs later with tampered numbers on status update!
  const storedOrderEntry = (await get('order', orderRef))!;
  await syncOrderRecord(db, { ...storedOrderEntry, status: 'shipped', tax: 30_000, total: 280_000 });
  const orderAfterSync = (await db.order.findUnique({ where: { orderNumber: orderRef } }))!;
  assert.equal(orderAfterSync.status, 'SHIPPED');
  assert.equal(orderAfterSync.gstPaise, 36_000, 'Locked order GST must NOT change');
  assert.equal(orderAfterSync.totalPaise, 236_000, 'Locked order total must NOT change');
  assert.equal(orderAfterSync.effectiveGstRateBps, 1800, 'Locked order effectiveGstRateBps must remain 1800');

  const storedBookingEntry = (await get('booking', bookingRef))!;
  await syncWarehouseBookingRecord(db, { ...storedBookingEntry, status: 'active', tax: 30_000, total: 280_000 });
  const bookingAfterSync = (await db.warehouseBooking.findUnique({ where: { bookingKey: bookingRef } }))!;
  assert.equal(bookingAfterSync.status, 'ACTIVE');
  assert.equal(bookingAfterSync.gstPaise, 36_000, 'Locked booking GST must NOT change');
  assert.equal(bookingAfterSync.totalPaise, 236_000, 'Locked booking total must NOT change');
  assert.equal(bookingAfterSync.effectiveGstRateBps, 1800);

  // Verify regenerated PDFs read strictly from frozen snapshots (still 18% / CGST 9% + SGST 9% / IGST 18%, NOT 12%!)
  const reloadedOrderPay = (await get('payment', orderPayId))!;
  const reloadedBookingPay = (await get('payment', bookingPayId))!;
  const orderGstAfter = resolveFrozenGstBreakdown(reloadedOrderPay.invoice);
  const bookingGstAfter = resolveFrozenGstBreakdown(reloadedBookingPay.invoice);

  assert.equal(orderGstAfter.mode, 'CGST_SGST');
  assert.equal(orderGstAfter.rate, 18);
  assert.equal(orderGstAfter.halfRate, 9);
  assert.equal(orderGstAfter.cgst, 18_000);
  assert.equal(orderGstAfter.sgst, 18_000);
  assert.equal(reloadedOrderPay.invoice.merchantGST, '20AAICZ9412K1Z5');

  assert.equal(bookingGstAfter.mode, 'IGST');
  assert.equal(bookingGstAfter.rate, 18);
  assert.equal(bookingGstAfter.igst, 36_000);
  assert.equal(bookingGstAfter.sacCode, '996729');

  function extractPdfText(pdfBytes: Uint8Array): string {
    const buf = Buffer.from(pdfBytes);
    const chunks: string[] = [buf.toString('latin1')];
    let pos = 0;
    const startMarker = Buffer.from('stream');
    const endMarker = Buffer.from('endstream');
    while (pos < buf.length) {
      const s = buf.indexOf(startMarker, pos);
      if (s === -1) break;
      let dataStart = s + startMarker.length;
      if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
      else if (buf[dataStart] === 0x0a) dataStart += 1;
      const e = buf.indexOf(endMarker, dataStart);
      if (e === -1) break;
      try {
        const inflated = inflateSync(buf.subarray(dataStart, e)).toString('latin1');
        chunks.push(inflated);
        for (const m of inflated.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
          chunks.push(Buffer.from(m[1], 'hex').toString('latin1'));
        }
      } catch {
        // Non-flate stream; ignore
      }
      pos = e + endMarker.length;
    }
    return chunks.join('\n');
  }

  const pdfOrderAfter = await receiptPdf(reloadedOrderPay, 'payment');
  const pdfBookingAfter = await receiptPdf(reloadedBookingPay, 'invoice');
  const orderPdfStr = extractPdfText(pdfOrderAfter);
  const bookingPdfStr = extractPdfText(pdfBookingAfter);
  assert.match(orderPdfStr, /CGST \(9%\)/);
  assert.match(orderPdfStr, /SGST \(9%\)/);
  assert.match(orderPdfStr, /2,360\.00/);
  assert.doesNotMatch(orderPdfStr, /CGST \(6%\)/);
  assert.match(bookingPdfStr, /IGST \(18%\)/);
  assert.match(bookingPdfStr, /2,360\.00/);
  assert.doesNotMatch(bookingPdfStr, /IGST \(12%\)/);
});
