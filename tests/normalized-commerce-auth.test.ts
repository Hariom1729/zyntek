import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { after, test } from 'node:test';
import { db, save } from '@backend/db/db';
import { confirmPayment } from '@backend/commerce/commerce';
import { asDate, emptyLayout, indiaDate, iso, newPosition, type Layout } from '@shared/space-shared';
import { runNormalizedBackfill } from '../scripts/migrate-entries-to-normalized.mjs';

const base = process.env.TEST_APP_URL ?? 'http://127.0.0.1:3000';
const runId = randomBytes(4).toString('hex');
const warehouseKey = `norm-wh-${runId}`;
const slotKey = `norm-slot-${runId}`;
const productKey = `norm-prd-${runId}`;
const start = iso(new Date(asDate(indiaDate()).getTime() + 10 * 86400_000));
const end = iso(new Date(asDate(indiaDate()).getTime() + 14 * 86400_000));

const createdEmails: string[] = [];
const createdOrderNumbers: string[] = [];
const createdBookingKeys: string[] = [];
const createdPaymentIds: string[] = [];

async function registerUser(idx: number, ua = 'ZyntekTestChrome/1.0 Macintosh Mac OS X') {
  const email = `norm-${runId}-${idx}@example.invalid`;
  const password = `ZyntekPass${idx}_${runId}`;
  createdEmails.push(email);
  const ip = `198.51.105.${20 + idx}`;
  const res = await fetch(`${base}/api/register`, {
    method: 'POST',
    headers: {
      origin: base,
      'Content-Type': 'application/json',
      'User-Agent': ua,
      'x-forwarded-for': ip,
    },
    body: JSON.stringify({ name: `Norm User ${idx}`, email, password }),
  });
  assert.equal(res.status, 200, await res.clone().text());
  const cookie = res.headers.get('set-cookie')!.split(';')[0];
  const user = await db.user.findUnique({ where: { email } });
  return { id: user!.id, email, password, cookie, ip };
}

async function loginUser(email: string, password: string, ip: string, ua: string) {
  const res = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: {
      origin: base,
      'Content-Type': 'application/json',
      'User-Agent': ua,
      'x-forwarded-for': ip,
    },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, await res.clone().text());
  return res.headers.get('set-cookie')!.split(';')[0];
}

after(async () => {
  await db.auditLog.deleteMany({
    where: {
      OR: [
        { actorEmail: { in: createdEmails } },
        { entityId: { in: [...createdOrderNumbers, ...createdBookingKeys, warehouseKey] } },
      ],
    },
  });
  await db.notificationLog.deleteMany({ where: { recipient: { in: [...createdEmails, '+919876543219'] } } });
  await db.paymentTransaction.deleteMany({
    where: { idempotencyKey: { in: createdPaymentIds.map((p) => `pay:${p}`) } },
  });
  await db.warehouseBooking.deleteMany({ where: { bookingKey: { in: createdBookingKeys } } });
  await db.order.deleteMany({ where: { orderNumber: { in: createdOrderNumbers } } });
  await db.storageAllocation.deleteMany({ where: { warehouse: warehouseKey } });
  await db.warehouseSpaceHold.deleteMany({ where: { warehouse: warehouseKey } });
  await db.storagePosition.deleteMany({ where: { warehouse: warehouseKey } });
  await db.warehouseLayout.deleteMany({ where: { warehouse: warehouseKey } });
  await db.entry.deleteMany({
    where: {
      OR: [
        { kind: 'warehouse', key: warehouseKey },
        { kind: 'slot', key: slotKey },
        { kind: 'product', key: productKey },
        { kind: 'order', key: { in: createdOrderNumbers } },
        { kind: 'booking', key: { in: createdBookingKeys } },
      ],
    },
  });
  await db.user.deleteMany({ where: { email: { in: createdEmails } } });
});

test('normalized relational integrity (Order, OrderItem, WarehouseBooking, PaymentTransaction, StorageAllocation) & strict zero-IDOR ownership', async () => {
  // Setup facility & product
  await save(db, 'warehouse', warehouseKey, {
    title: `Normalized Hub ${runId}`,
    description: 'Normalized commerce test facility.',
    open: true,
    published: true,
    previewOnly: false,
    address: 'Plot 88, Indiranagar, Bengaluru 560038',
    terms: 'Test terms.',
    restrictions: 'None.',
    arrival: 'Dock 2.',
    contact: 'ops@zyntek.in',
    openingHours: '08:00–20:00',
    minDays: 1,
    maxDays: 90,
    dailyArrivals: 30,
    depositPercent: 40,
    tax: 18,
    handling: 200,
    units: [{ key: 'pallet', title: 'Pallet', capacity: 10, minimum: 1, rate: 100, period: 'day' }],
    addons: [],
  });
  await save(db, 'slot', slotKey, {
    facility: warehouseKey,
    date: start,
    time: '11:00',
    capacity: 20,
    published: true,
  });
  const layout: Layout = {
    ...emptyLayout,
    width: 600,
    height: 360,
    areas: [{ id: 'za', kind: 'zone', label: 'Zone A', color: '#dde2fd', x: 10, y: 10, w: 560, h: 300, rotation: 0 }],
    units: [
      { ...newPosition('N-01', 40, 60, 'pallet'), zone: 'Zone A', daily: 150, monthly: 3000, capacity: 10, width: 4, length: 4, height: 5, features: [], state: 'open' },
      { ...newPosition('N-02', 180, 60, 'pallet'), zone: 'Zone A', daily: 150, monthly: 3000, capacity: 10, width: 4, length: 4, height: 5, features: [], state: 'open' },
    ],
  };
  await db.warehouseLayout.upsert({
    where: { warehouse: warehouseKey },
    create: { warehouse: warehouseKey, draft: layout, published: layout, version: 1, revision: 1 },
    update: { draft: layout, published: layout, version: 1, revision: 1 },
  });
  await db.storagePosition.deleteMany({ where: { warehouse: warehouseKey } });
  await db.storagePosition.createMany({
    data: layout.units.map((u) => ({ warehouse: warehouseKey, code: u.code, details: u })),
  });
  await save(db, 'product', productKey, {
    title: `Corrugated Carton Pack ${runId}`,
    sku: `SKU-${runId}`,
    description: 'Heavy duty boxes',
    priceType: 'fixed',
    price: 500,
    stock: 25,
    minimum: 1,
    tax: 18,
    shipping: 50,
    checkout: true,
    quotes: false,
    published: true,
  });

  const userA = await registerUser(1);
  const userB = await registerUser(2);

  // 1. User A places a Warehouse Booking through sandbox checkout
  const holdRes = await fetch(`${base}/api/warehouses/${warehouseKey}/hold`, {
    method: 'POST',
    headers: { origin: base, cookie: userA.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': userA.ip },
    body: JSON.stringify({
      selection: {
        start,
        end,
        codes: ['N-01'],
        requirement: 'pallet',
        count: 1,
        weight: 50,
        category: 'Electronics',
        billing: 'daily',
      },
    }),
  });
  assert.equal(holdRes.status, 200, await holdRes.clone().text());
  const holdData = (await holdRes.json()) as { id: string };

  const reviewPayload = { slot: slotKey, addons: [], deposit: true };
  const reviewRes = await fetch(`${base}/api/warehouses/holds/${holdData.id}/price`, {
    method: 'POST',
    headers: { origin: base, cookie: userA.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': userA.ip },
    body: JSON.stringify(reviewPayload),
  });
  assert.equal(reviewRes.status, 200, await reviewRes.clone().text());
  const reviewData = (await reviewRes.json()) as { quote: { token: string } };

  const orderRes = await fetch(`${base}/api/warehouses/bookings/razorpay-order`, {
    method: 'POST',
    headers: { origin: base, cookie: userA.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': userA.ip },
    body: JSON.stringify({
      holdId: holdData.id,
      review: reviewPayload,
      customer: {
        name: 'Norm User 1',
        company: 'Acme Retail LLP',
        email: userA.email,
        phone: '+91 9876543210',
        billingAddress: '100 Feet Road, Indiranagar, Bengaluru 560038',
        emergency: '+91 9876543211',
      },
      token: reviewData.quote.token,
    }),
  });
  assert.equal(orderRes.status, 200, await orderRes.clone().text());
  const rzpOrder = (await orderRes.json()) as { razorpayOrderId: string; bookingKey: string; sandbox?: boolean; sandboxPaymentId?: string; sandboxSignature?: string; amount: number };
  const payId = rzpOrder.sandboxPaymentId ?? `pay_norm_bk_${runId}`;
  const paySig = rzpOrder.sandboxSignature ?? createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!).update(`${rzpOrder.razorpayOrderId}|${payId}`).digest('hex');
  createdBookingKeys.push(rzpOrder.bookingKey);
  createdPaymentIds.push(payId);

  const verifyRes = await fetch(`${base}/api/warehouses/bookings/razorpay-verify`, {
    method: 'POST',
    headers: { origin: base, cookie: userA.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': userA.ip },
    body: JSON.stringify({
      bookingKey: rzpOrder.bookingKey,
      razorpay_order_id: rzpOrder.razorpayOrderId,
      razorpay_payment_id: payId,
      razorpay_signature: paySig,
    }),
  });
  assert.equal(verifyRes.status, 200, await verifyRes.clone().text());

  // Assert normalized WarehouseBooking, PaymentTransaction & linked StorageAllocation.bookingId
  const wb = await db.warehouseBooking.findUnique({
    where: { bookingKey: rzpOrder.bookingKey },
    include: { allocations: true, payments: true },
  });
  assert.ok(wb, 'Normalized WarehouseBooking must exist');
  assert.equal(wb.userId, userA.id);
  assert.equal(wb.warehouseId, warehouseKey);
  assert.equal(wb.status, 'CONFIRMED');
  assert.ok(Number.isInteger(wb.totalPaise) && wb.totalPaise > 0);
  assert.ok(wb.allocations.length === 1 && wb.allocations[0].bookingId === wb.id);
  assert.equal(wb.payments[0]?.status, 'CAPTURED');
  assert.equal(wb.payments[0]?.amountPaise, rzpOrder.amount);

  // 2. Also create a normalized Product Order for User A (quote + confirmPayment)
  const quoteRes = await fetch(`${base}/api/quote/order`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': userA.ip },
    body: JSON.stringify({ items: [{ product: productKey, quantity: 2 }], address: 'MG Road, Bengaluru' }),
  });
  const quoteJson = (await quoteRes.json()) as { amount: number; subtotal: number; tax: number; shipping: number; items: unknown[] };
  const orderKey = `ZO-NORM-${runId.toUpperCase()}`;
  createdOrderNumbers.push(orderKey);
  const provOrderId = `order_norm_${runId}`;
  const provPayId = `pay_norm_${runId}`;
  createdPaymentIds.push(provPayId);

  const savedOrder = await save(db, 'order', orderKey, {
    ...quoteJson,
    address: 'MG Road, Bengaluru',
    email: userA.email,
    status: 'pending',
    providerOrder: provOrderId,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
  }, userA.id);
  await save(db, 'provider-order', provOrderId, { targetKind: 'order', reference: orderKey }, userA.id);
  await confirmPayment({ id: provPayId, order_id: provOrderId, amount: savedOrder.amount, currency: 'INR', status: 'captured', method: 'upi' }, `evt_${runId}`);

  const normOrder = await db.order.findUnique({
    where: { orderNumber: orderKey },
    include: { items: true, payments: true },
  });
  assert.ok(normOrder, 'Normalized Order must exist');
  assert.equal(normOrder.userId, userA.id);
  assert.equal(normOrder.status, 'CONFIRMED');
  assert.equal(normOrder.totalPaise, quoteJson.amount);
  assert.equal(normOrder.items.length, 1);
  assert.equal(normOrder.items[0].quantity, 2);
  assert.equal(normOrder.items[0].unitPricePaise, 50000);
  assert.equal(normOrder.items[0].gstRateBps, 1800);
  assert.equal(normOrder.payments[0]?.status, 'CAPTURED');

  // 3. Zero-IDOR isolation: User B cannot access User A's order, booking, or PDF receipts
  const idorOrder = await fetch(`${base}/api/account/order/${orderKey}`, {
    headers: { cookie: userB.cookie, 'x-forwarded-for': userB.ip },
  });
  assert.ok([403, 404].includes(idorOrder.status), `Expected 403/404, got ${idorOrder.status}`);

  const idorBooking = await fetch(`${base}/api/account/booking/${rzpOrder.bookingKey}`, {
    headers: { cookie: userB.cookie, 'x-forwarded-for': userB.ip },
  });
  assert.ok([403, 404].includes(idorBooking.status), `Expected 403/404, got ${idorBooking.status}`);

  const idorPdf = await fetch(`${base}/api/download/booking/${rzpOrder.bookingKey}`, {
    headers: { cookie: userB.cookie, 'x-forwarded-for': userB.ip },
  });
  assert.ok([403, 404].includes(idorPdf.status), `Expected 403/404, got ${idorPdf.status}`);

  // User A CAN fetch own PDF confirmation
  const ownPdf = await fetch(`${base}/api/download/booking/${rzpOrder.bookingKey}`, {
    headers: { cookie: userA.cookie, 'x-forwarded-for': userA.ip },
  });
  assert.equal(ownPdf.status, 200);
  assert.equal(ownPdf.headers.get('content-type'), 'application/pdf');
});

test('forgot-password hides unknown emails, revokes ALL active sessions on reset, and blocks token reuse', async () => {
  const u = await registerUser(3);
  const ip = u.ip;

  // Unknown email returns generic 200 (zero account enumeration)
  const unknownRes = await fetch(`${base}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ email: `nobody-${runId}@example.invalid` }),
  });
  assert.equal(unknownRes.status, 200);
  const unknownBody = (await unknownRes.json()) as { message: string };

  // Known email returns identical generic message
  const knownRes = await fetch(`${base}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ email: u.email }),
  });
  assert.equal(knownRes.status, 200);
  const knownBody = (await knownRes.json()) as { message: string };
  assert.equal(knownBody.message, unknownBody.message);

  // Extract raw token from NotificationLog dev outbox payload
  const outbox = await db.notificationLog.findFirst({
    where: { recipient: u.email, eventType: 'password_reset' },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(outbox, 'Password reset notification must be logged');
  const resetUrl = String((outbox.payload as Record<string, unknown>).resetUrl);
  const rawToken = new URL(resetUrl).searchParams.get('token')!;
  assert.ok(rawToken && rawToken.length >= 32);

  // Confirm old session currently works
  const preSessions = await fetch(`${base}/api/auth/sessions`, {
    headers: { cookie: u.cookie, 'x-forwarded-for': ip },
  });
  assert.equal(preSessions.status, 200);

  // Perform reset
  const newPassword = `NewStrongPass99_${runId}`;
  const resetRes = await fetch(`${base}/api/auth/reset-password`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ token: rawToken, password: newPassword }),
  });
  assert.equal(resetRes.status, 200);

  // Old session cookie MUST immediately fail with 401
  const postSessions = await fetch(`${base}/api/auth/sessions`, {
    headers: { cookie: u.cookie, 'x-forwarded-for': ip },
  });
  assert.equal(postSessions.status, 401);

  // Reusing consumed token MUST fail with 400
  const reuseRes = await fetch(`${base}/api/auth/reset-password`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ token: rawToken, password: `AnotherPass99_${runId}` }),
  });
  assert.equal(reuseRes.status, 400);

  // Signing in with NEW password succeeds
  const freshCookie = await loginUser(u.email, newPassword, ip, 'Chrome Macintosh');
  assert.ok(freshCookie.includes('zyntek_session='));

  // AuditLog recorded PASSWORD_RESET
  const auditRow = await db.auditLog.findFirst({
    where: { actorUserId: u.id, action: 'PASSWORD_RESET' },
  });
  assert.ok(auditRow, 'AuditLog PASSWORD_RESET must exist');
});

test('OTP email & phone verification enforces 5-attempt lockout (429) and verifies user contacts cleanly', async () => {
  const u = await registerUser(4);
  const ip = u.ip;

  // 1. Request Email OTP
  const reqEmailOtp = await fetch(`${base}/api/auth/verify/request`, {
    method: 'POST',
    headers: { origin: base, cookie: u.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ purpose: 'EMAIL_VERIFY' }),
  });
  assert.equal(reqEmailOtp.status, 200);

  // Submit 4 wrong guesses -> 400; 5th wrong guess -> 429 lockout
  for (let i = 1; i <= 5; i++) {
    const guess = await fetch(`${base}/api/auth/verify/confirm`, {
      method: 'POST',
      headers: { origin: base, cookie: u.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ purpose: 'EMAIL_VERIFY', code: '000000' }),
    });
    assert.equal(guess.status, i < 5 ? 400 : 429, `Attempt ${i} unexpected status`);
  }

  // Request a fresh OTP and verify with real code from outbox
  const reqEmailOtp2 = await fetch(`${base}/api/auth/verify/request`, {
    method: 'POST',
    headers: { origin: base, cookie: u.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ purpose: 'EMAIL_VERIFY' }),
  });
  assert.equal(reqEmailOtp2.status, 200);

  const otpOutbox = await db.notificationLog.findFirst({
    where: { recipient: u.email, eventType: 'email_verify_otp' },
    orderBy: { createdAt: 'desc' },
  });
  const text = String((otpOutbox!.payload as Record<string, unknown>).text);
  const code = text.match(/\b(\d{6})\b/)![1];

  const confirmEmailRes = await fetch(`${base}/api/auth/verify/confirm`, {
    method: 'POST',
    headers: { origin: base, cookie: u.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ purpose: 'EMAIL_VERIFY', code }),
  });
  assert.equal(confirmEmailRes.status, 200);
  const verifiedBody = (await confirmEmailRes.json()) as { emailVerifiedAt: string | null };
  assert.ok(verifiedBody.emailVerifiedAt);

  // 2. Verify Phone OTP as well
  const reqPhoneOtp = await fetch(`${base}/api/auth/verify/request`, {
    method: 'POST',
    headers: { origin: base, cookie: u.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ purpose: 'PHONE_OTP', target: '9876543219' }),
  });
  assert.equal(reqPhoneOtp.status, 200);
  const phoneOutbox = await db.notificationLog.findFirst({
    where: { recipient: '+919876543219', eventType: 'phone_otp' },
    orderBy: { createdAt: 'desc' },
  });
  const phoneCode = String((phoneOutbox!.payload as Record<string, unknown>).text).match(/\b(\d{6})\b/)![1];
  const confirmPhoneRes = await fetch(`${base}/api/auth/verify/confirm`, {
    method: 'POST',
    headers: { origin: base, cookie: u.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ purpose: 'PHONE_OTP', code: phoneCode }),
  });
  assert.equal(confirmPhoneRes.status, 200);
  const phoneVerified = (await confirmPhoneRes.json()) as { phoneVerifiedAt: string | null };
  assert.ok(phoneVerified.phoneVerifiedAt);
});

test('multi-device session listing, selective revocation, change-password revocation, and idempotent backfill', async () => {
  const u = await registerUser(5, 'Chrome Macintosh');
  const secondCookie = await loginUser(u.email, u.password, '198.51.105.99', 'Mozilla Firefox Windows');

  // List active sessions -> must include 2 devices and zero tokenHash exposure
  const sessRes = await fetch(`${base}/api/auth/sessions`, {
    headers: { cookie: u.cookie, 'x-forwarded-for': u.ip },
  });
  assert.equal(sessRes.status, 200);
  const sessions = (await sessRes.json()) as Array<{ id: string; current: boolean; deviceLabel: string; tokenHash?: string }>;
  assert.equal(sessions.length, 2);
  assert.ok(sessions.every((s) => !('tokenHash' in s)));

  const other = sessions.find((s) => !s.current)!;
  assert.ok(other);

  // Revoke second device via DELETE /api/auth/sessions/:id
  const delRes = await fetch(`${base}/api/auth/sessions/${other.id}`, {
    method: 'DELETE',
    headers: { origin: base, cookie: u.cookie, 'x-forwarded-for': u.ip },
  });
  assert.equal(delRes.status, 200);

  // Revoked cookie immediately rejected with 401
  const rejected = await fetch(`${base}/api/auth/sessions`, {
    headers: { cookie: secondCookie, 'x-forwarded-for': '198.51.105.99' },
  });
  assert.equal(rejected.status, 401);

  // Sign in a third device, then change password -> revokes other devices while keeping current alive
  const thirdCookie = await loginUser(u.email, u.password, '198.51.105.100', 'Safari iPhone');
  const chgRes = await fetch(`${base}/api/auth/change-password`, {
    method: 'POST',
    headers: { origin: base, cookie: u.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': u.ip },
    body: JSON.stringify({ currentPassword: u.password, newPassword: `ChangedPass77_${runId}` }),
  });
  assert.equal(chgRes.status, 200);
  const chgJson = (await chgRes.json()) as { otherSessionsRevoked: number };
  assert.ok(chgJson.otherSessionsRevoked >= 1);

  const thirdRejected = await fetch(`${base}/api/auth/sessions`, {
    headers: { cookie: thirdCookie, 'x-forwarded-for': '198.51.105.100' },
  });
  assert.equal(thirdRejected.status, 401);

  // Backfill idempotency: running twice produces 0 duplicate backfill markers & idempotent entities
  const pass1 = await runNormalizedBackfill();
  const pass2 = await runNormalizedBackfill();
  assert.ok(pass1.bookingsUpserted >= 1);
  assert.ok(pass2.bookingsUpserted >= 1);
  const groupedMarkers = await db.auditLog.groupBy({
    by: ['requestId'],
    where: { requestId: { startsWith: 'backfill:' } },
    _count: { _all: true },
  });
  assert.ok(groupedMarkers.length > 0 && groupedMarkers.every((g) => g._count._all === 1));
});
