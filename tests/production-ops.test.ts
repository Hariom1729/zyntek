import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import nextConfig from '../next.config';
import { handle } from '@backend/api/api';
import { db, save } from '@backend/db/db';
import { redactSensitive } from '@backend/ops/logger';
import { retryNotificationLog, sendTransactionalNotification } from '@backend/ops/notifications';
import { buildBookingConfirmedTemplate, normalizeIndianPhone } from '@backend/ops/notification-templates';
import { validateUploadedFileBytes } from '@backend/ops/upload-security';
import { asDate, indiaDate, iso } from '@shared/space-shared';

const base = process.env.TEST_APP_URL ?? 'http://127.0.0.1:3000';
const runId = randomBytes(4).toString('hex');
const createdNotificationKeys: string[] = [];
const createdHoldIds: string[] = [];
const createdSessionHashes: string[] = [];
const createdRateLimitKeys: string[] = [];
const createdEmails: string[] = [];
let createdWarehouseKey: string | null = null;

after(async () => {
  await db.notificationLog.deleteMany({
    where: { idempotencyKey: { in: createdNotificationKeys } },
  });
  if (createdHoldIds.length) {
    await db.storageAllocation.deleteMany({ where: { holdId: { in: createdHoldIds } } });
    await db.warehouseSpaceHold.deleteMany({ where: { id: { in: createdHoldIds } } });
  }
  if (createdWarehouseKey) {
    await db.storageAllocation.deleteMany({ where: { warehouse: createdWarehouseKey } });
    await db.storagePosition.deleteMany({ where: { warehouse: createdWarehouseKey } });
    await db.warehouseLayout.deleteMany({ where: { warehouse: createdWarehouseKey } });
    await db.entry.deleteMany({ where: { kind: 'warehouse', key: createdWarehouseKey } });
  }
  if (createdSessionHashes.length) {
    await db.session.deleteMany({ where: { tokenHash: { in: createdSessionHashes } } });
  }
  if (createdRateLimitKeys.length) {
    await db.rateLimit.deleteMany({ where: { key: { in: createdRateLimitKeys } } });
  }
  if (createdEmails.length) {
    await db.user.deleteMany({ where: { email: { in: createdEmails } } });
  }
});

test('phone normalization and transactional HTML email template rendering', () => {
  assert.equal(normalizeIndianPhone('9876543210'), '+919876543210');
  assert.equal(normalizeIndianPhone('09876543210'), '+919876543210');
  assert.equal(normalizeIndianPhone('+91 98765-43210'), '+919876543210');
  assert.equal(normalizeIndianPhone('invalid-phone'), null);
  assert.equal(normalizeIndianPhone('12345'), null);

  const tpl = buildBookingConfirmedTemplate({
    bookingKey: `ZB-TEST-${runId}`,
    facilityName: 'Ranchi Smart Logistics Hub',
    city: 'Ranchi',
    positionCodes: ['A-01', 'A-02'],
    start: '2026-12-15',
    end: '2026-12-20',
    totalPaise: 425000,
    paymentId: 'pay_test123',
  });
  assert.ok(tpl.subject.includes(`ZB-TEST-${runId}`));
  assert.ok(tpl.html.includes('Ranchi Smart Logistics Hub'));
  assert.ok(tpl.html.includes('A-01, A-02'));
  assert.ok(tpl.whatsappText.includes('*ZYNTEK Booking Confirmed*'));
  assert.ok(tpl.text.includes('pay_test123'));
});

test('notification outbox records SIMULATED_DEV locally, enforces idempotencyKey, and transitions >3 failures to DEAD_LETTER', async () => {
  const dedupeKey = `prodops_sim:${runId}`;
  createdNotificationKeys.push(dedupeKey);

  const first = await sendTransactionalNotification({
    idempotencyKey: dedupeKey,
    channel: 'EMAIL',
    recipient: `ops-${runId}@example.invalid`,
    eventType: 'booking_confirmed',
    subject: 'Test Outbox Dispatch',
    text: 'Test outbox dispatch body',
    html: '<p>Test outbox dispatch body</p>',
  });
  assert.ok(first && first.log);
  assert.equal(first.deduplicated, false);
  assert.equal(first.log.status, 'SIMULATED_DEV');
  assert.equal(first.log.attempts, 1);

  const second = await sendTransactionalNotification({
    idempotencyKey: dedupeKey,
    channel: 'EMAIL',
    recipient: `ops-${runId}@example.invalid`,
    eventType: 'booking_confirmed',
    subject: 'Test Outbox Dispatch Duplicate',
    text: 'Duplicate attempt should deduplicate',
  });
  assert.ok(second);
  assert.equal(second.deduplicated, true);
  assert.equal(second.log.id, first.log.id);

  // Now simulate provider outage to verify FAILED -> backoff -> DEAD_LETTER after 3 attempts
  const failKey = `prodops_fail:${runId}`;
  createdNotificationKeys.push(failKey);
  const prevOutage = process.env.ZYNTEK_SIMULATE_NOTIFICATION_OUTAGE;
  process.env.ZYNTEK_SIMULATE_NOTIFICATION_OUTAGE = '1';
  try {
    const failedOnce = await sendTransactionalNotification({
      idempotencyKey: failKey,
      channel: 'WHATSAPP',
      recipient: '9876543210',
      eventType: 'booking_confirmed',
      subject: 'Fail Test',
      text: 'Fail body',
    });
    assert.ok(failedOnce);
    assert.equal(failedOnce.log.recipient, '+919876543210');
    assert.equal(failedOnce.log.status, 'FAILED');
    assert.equal(failedOnce.log.attempts, 1);
    assert.ok(failedOnce.log.nextRetryAt);

    const retry2 = await retryNotificationLog(failedOnce.log.id, { force: true });
    assert.equal(retry2.status, 'FAILED');
    assert.equal(retry2.attempts, 2);

    const retry3 = await retryNotificationLog(failedOnce.log.id, { force: true });
    assert.equal(retry3.status, 'DEAD_LETTER');
    assert.equal(retry3.attempts, 3);
    assert.equal(retry3.nextRetryAt, null);
  } finally {
    if (prevOutage === undefined) delete process.env.ZYNTEK_SIMULATE_NOTIFICATION_OUTAGE;
    else process.env.ZYNTEK_SIMULATE_NOTIFICATION_OUTAGE = prevOutage;
  }
});

test('POST /api/internal/cron/run rejects invalid auth (401) and sweeps expired holds, sessions & rate limits on valid Bearer', async () => {
  const prevSecret = process.env.CRON_SECRET;
  const secret = `cron-secret-${runId}`;
  process.env.CRON_SECRET = secret;

  try {
    const unauth = await handle(
      new Request(`${base}/api/internal/cron/run`, {
        method: 'POST',
        headers: { 'x-forwarded-for': `198.51.101.1` },
      }),
      ['internal', 'cron', 'run'],
    );
    assert.equal(unauth.status, 401);

    // Seed expired WarehouseSpaceHold + StorageAllocation + expired Session + expired RateLimit
    createdWarehouseKey = `cron-wh-${runId}`;
    await save(db, 'warehouse', createdWarehouseKey, {
      title: 'Cron Sweep Hub',
      open: true,
      published: true,
      address: 'Cron Test Street',
      arrival: 'Bay 1',
      terms: 'Terms',
      units: [{ key: 'pallet', title: 'Pallet', capacity: 5, minimum: 1, rate: 100, period: 'day' }],
    });
    await db.warehouseLayout.create({
      data: {
        warehouse: createdWarehouseKey,
        draft: { units: [] },
        published: { units: [] },
        version: 1,
        revision: 1,
      },
    });
    await db.storagePosition.create({
      data: { warehouse: createdWarehouseKey, code: 'C-01', details: { code: 'C-01' }, published: true },
    });

    const userRow = await db.user.create({
      data: {
        email: `cron-user-${runId}@example.invalid`,
        name: 'Cron Test User',
        passwordHash: 'hash',
        role: 'customer',
      },
    });
    if (userRow.email) createdEmails.push(userRow.email);

    const holdStart = asDate(iso(new Date(asDate(indiaDate()).getTime() + 5 * 86400_000)));
    const holdEnd = asDate(iso(new Date(asDate(indiaDate()).getTime() + 7 * 86400_000)));
    const expiredAt = new Date(Date.now() - 120_000);
    const hold = await db.warehouseSpaceHold.create({
      data: {
        warehouse: createdWarehouseKey,
        ownerId: userRow.id,
        start: holdStart,
        end: holdEnd,
        expiresAt: expiredAt,
        state: 'held',
        selection: { codes: ['C-01'] },
      },
    });
    createdHoldIds.push(hold.id);
    await db.storageAllocation.create({
      data: {
        warehouse: createdWarehouseKey,
        position: 'C-01',
        start: holdStart,
        end: holdEnd,
        kind: 'hold',
        holdId: hold.id,
        ownerId: userRow.id,
      },
    });

    const staleSessionHash = createHash('sha256').update(`stale-sess-${runId}`).digest('hex');
    createdSessionHashes.push(staleSessionHash);
    await db.session.create({
      data: { tokenHash: staleSessionHash, userId: userRow.id, expiresAt: expiredAt },
    });

    const staleRlKey = `stale-rl-${runId}`;
    createdRateLimitKeys.push(staleRlKey);
    await db.rateLimit.create({
      data: { key: staleRlKey, count: 5, expiresAt: expiredAt },
    });

    const authorized = await handle(
      new Request(`${base}/api/internal/cron/run`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secret}`,
          'x-forwarded-for': `198.51.101.2`,
        },
      }),
      ['internal', 'cron', 'run'],
    );
    assert.equal(authorized.status, 200);
    const body = (await authorized.json()) as {
      ok: boolean;
      jobs: {
        expiredHolds: { expiredHolds: number; releasedAllocations: number };
        sessionPruner: { sessionsDeleted: number; rateLimitsDeleted: number };
      };
    };
    assert.equal(body.ok, true);
    assert.equal(typeof body.jobs.expiredHolds.expiredHolds, 'number');
    assert.equal(typeof body.jobs.expiredHolds.releasedAllocations, 'number');
    assert.equal(typeof body.jobs.sessionPruner.sessionsDeleted, 'number');
    assert.equal(typeof body.jobs.sessionPruner.rateLimitsDeleted, 'number');

    const updatedHold = await db.warehouseSpaceHold.findUnique({ where: { id: hold.id } });
    assert.equal(updatedHold?.state, 'expired');
    const leftoverAllocs = await db.storageAllocation.count({ where: { holdId: hold.id } });
    assert.equal(leftoverAllocs, 0);
    assert.equal(await db.session.findUnique({ where: { tokenHash: staleSessionHash } }), null);
    assert.equal(await db.rateLimit.findUnique({ where: { key: staleRlKey } }), null);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }
});

test('GET /api/health returns 200 with readiness booleans, dbLatencyMs, x-request-id, and zero leaked secrets', async () => {
  const res = await handle(
    new Request(`${base}/api/health`, { method: 'GET' }),
    ['health'],
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.ok(res.headers.get('x-request-id'));

  const payload = (await res.json()) as Record<string, unknown>;
  assert.equal(payload.status, 'ok');
  assert.equal(typeof payload.uptimeSeconds, 'number');
  assert.equal(typeof payload.dbLatencyMs, 'number');
  assert.equal(typeof payload.nodeVersion, 'string');
  const integrations = payload.integrations as Record<string, unknown>;
  assert.equal(integrations.database, true);
  for (const val of Object.values(integrations)) {
    assert.equal(typeof val, 'boolean');
  }
  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes('postgresql://'));
  assert.ok(!serialized.includes('zyntek-local'));
});

test('security headers configured in next.config and spoofed upload payload rejected with HTTP 400', async () => {
  const headerRules = await nextConfig.headers!();
  assert.ok(headerRules.length >= 1);
  const map = new Map(headerRules[0].headers.map((h) => [h.key.toLowerCase(), h.value]));
  assert.equal(map.get('x-content-type-options'), 'nosniff');
  assert.equal(map.get('x-frame-options'), 'DENY');
  assert.equal(map.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.ok(map.get('permissions-policy')?.includes('camera=(self)'));
  assert.ok(map.get('permissions-policy')?.includes('geolocation=()'));
  assert.ok(map.get('content-security-policy')?.includes("object-src 'none'"));

  // Unit validation: spoofed HTML masquerading as PNG fails with status 400
  const fakePngBytes = Buffer.from('<script>alert(1)</script>not-a-png');
  assert.throws(
    () => validateUploadedFileBytes(fakePngBytes, 'image/png'),
    (err: unknown) =>
      typeof err === 'object' && err !== null && (err as { status?: number }).status === 400,
  );

  // Valid PNG magic header passes
  const validPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  assert.doesNotThrow(() => validateUploadedFileBytes(validPngHeader, 'image/png'));

  // Live server verification: spoofed image/png upload over HTTP returns 400 and response includes security headers
  const regEmail = `upload-sec-${runId}@example.invalid`;
  createdEmails.push(regEmail);
  const regRes = await fetch(`${base}/api/register`, {
    method: 'POST',
    headers: {
      origin: base,
      'Content-Type': 'application/json',
      'x-forwarded-for': '198.51.102.9',
    },
    body: JSON.stringify({
      name: 'Upload Security Tester',
      email: regEmail,
      password: randomBytes(18).toString('hex'),
    }),
  });
  assert.equal(regRes.status, 200);
  assert.equal(regRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(regRes.headers.get('x-frame-options'), 'DENY');
  const cookie = regRes.headers.get('set-cookie')!.split(';')[0];

  const spoofUpload = await fetch(`${base}/api/upload/document`, {
    method: 'POST',
    headers: {
      origin: base,
      cookie,
      'Content-Type': 'image/png',
      'x-file-name': 'spoofed.png',
      'x-forwarded-for': '198.51.102.9',
    },
    body: '<html>not a real png</html>',
  });
  assert.equal(spoofUpload.status, 400);
});

test('structured logger redacts sensitive keys, Bearer headers, and database URL passwords', () => {
  const sanitized = redactSensitive({
    password: 'super-secret-password',
    passwordHash: '$2b$12$hash',
    token: 'tok_live_123',
    authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
    cookie: 'zyntek_session=abcdef',
    secret: 'whsec_12345',
    razorpay_signature: 'deadbeefsig',
    apiKey: 'rzp_live_secret_key',
    nested: {
      dbUrl: 'postgresql://zyntek:secretPass99@db.example.com:5432/zyntek',
      note: 'User sent Bearer xyz123token here',
      safeOrder: 'ZO-123456',
    },
  }) as Record<string, unknown>;

  assert.equal(sanitized.password, '[REDACTED]');
  assert.equal(sanitized.passwordHash, '[REDACTED]');
  assert.equal(sanitized.token, '[REDACTED]');
  assert.equal(sanitized.authorization, '[REDACTED]');
  assert.equal(sanitized.cookie, '[REDACTED]');
  assert.equal(sanitized.secret, '[REDACTED]');
  assert.equal(sanitized.razorpay_signature, '[REDACTED]');
  assert.equal(sanitized.apiKey, '[REDACTED]');

  const nested = sanitized.nested as Record<string, unknown>;
  assert.equal(nested.safeOrder, 'ZO-123456');
  assert.equal(nested.dbUrl, 'postgresql://zyntek:[REDACTED]@db.example.com:5432/zyntek');
  assert.equal(nested.note, 'User sent Bearer [REDACTED] here');
});
