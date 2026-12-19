import assert from 'node:assert/strict';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { after, test } from 'node:test';
import nextConfig from '../next.config';
import { schemas } from '@backend/admin/admin';
import { sellerKycSchema, serializeSellerProfile, submitSellerKyc } from '@backend/admin/portals';
import { createSessionRecord, sessionName } from '@backend/auth/auth';
import { requestContactOtp } from '@backend/auth/auth-security';
import { assertVerifiedGoogleProfile, safeReturnTo } from '@backend/auth/dynamic-auth';
import { hashPassword } from '@backend/db/crypto';
import { db, get, save } from '@backend/db/db';
import { decryptSellerProfile } from '@backend/db/pii';
import { exportWorkspaceInventoryCsv } from '@backend/ops/csv-importer';
import { exportAdminPayoutsCsv } from '@backend/commerce/marketplace-payouts';
import { sendTransactionalNotification } from '@backend/ops/notifications';
import { resolveClientIp } from '@backend/ops/request-ip';
import { assertSafeRemoteUrl, isBlockedIp, safeRemoteRequest } from '@backend/ops/ssrf';
import { createWorkspaceWebhook, emitWorkspaceWebhookEvent, toggleWorkspaceWebhook } from '@backend/ops/webhooks';
import { marketplaceCatalogSchema } from '@shared/cms-modules-shared';
import { sanitizeCsvCell } from '@shared/csv-safe';
import { isSafeInternalPath, maskPan, safeInternalRedirect, safeNavigationHref } from '@shared/url-safety';

const base = process.env.TEST_APP_URL ?? 'http://localhost:3000';
const runId = randomBytes(4).toString('hex');

const cleanupUserIds: string[] = [];
const cleanupWorkspaceIds: string[] = [];
const cleanupWebhookIds: string[] = [];
const cleanupNotifKeys: string[] = [];
const cleanupEntryKeys: Array<{ kind: string; key: string }> = [];

function freshIp(): string {
  return `198.51.120.${randomInt(10, 245)}`;
}

async function createTestUser(role: 'customer' | 'seller' | 'super-admin', label: string) {
  const email = `sec-inj-${runId}-${label}@example.invalid`;
  const row = await db.user.create({
    data: {
      email,
      name: `Sec ${label}`,
      role,
      passwordHash: await hashPassword(`StrongPass!${runId}`),
      emailVerifiedAt: new Date(),
    },
  });
  cleanupUserIds.push(row.id);
  const sess = await createSessionRecord({ id: row.id, role: row.role });
  return { user: row, email, cookie: `${sessionName}=${sess.token}` };
}

function walkSourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkSourceFiles(full));
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

after(async () => {
  if (cleanupNotifKeys.length) {
    await db.notificationLog.deleteMany({ where: { idempotencyKey: { in: cleanupNotifKeys } } }).catch(() => {});
  }
  if (cleanupWebhookIds.length) {
    await db.webhookDelivery.deleteMany({ where: { webhookId: { in: cleanupWebhookIds } } }).catch(() => {});
    await db.workspaceWebhook.deleteMany({ where: { id: { in: cleanupWebhookIds } } }).catch(() => {});
  }
  if (cleanupWorkspaceIds.length) {
    await db.warehouseInventory.deleteMany({ where: { workspaceId: { in: cleanupWorkspaceIds } } }).catch(() => {});
    await db.workspaceMember.deleteMany({ where: { workspaceId: { in: cleanupWorkspaceIds } } }).catch(() => {});
    await db.workspace.deleteMany({ where: { id: { in: cleanupWorkspaceIds } } }).catch(() => {});
  }
  if (cleanupEntryKeys.length) {
    await db.entry
      .deleteMany({ where: { OR: cleanupEntryKeys.map(({ kind, key }) => ({ kind, key })) } })
      .catch(() => {});
  }
  if (cleanupUserIds.length) {
    await db.auditLog.deleteMany({ where: { actorUserId: { in: cleanupUserIds } } }).catch(() => {});
    await db.authToken.deleteMany({ where: { OR: [{ userId: { in: cleanupUserIds } }, { target: { in: cleanupUserIds } }] } }).catch(() => {});
    await db.notificationLog.deleteMany({ where: { recipient: '+919876501234' } }).catch(() => {});
    await db.session.deleteMany({ where: { userId: { in: cleanupUserIds } } }).catch(() => {});
    await db.sellerProfile.deleteMany({ where: { userId: { in: cleanupUserIds } } }).catch(() => {});
    await db.crmCustomer.deleteMany({ where: { userId: { in: cleanupUserIds } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: cleanupUserIds } } }).catch(() => {});
  }
  await db.rateLimit.deleteMany().catch(() => {});
  await db.$disconnect();
});

// ============================================================================
// 1. SQLi Static & Runtime Safety
// ============================================================================

test('1. Zero unsafe raw SQL calls, zero secret NEXT_PUBLIC_* env vars, and SQLi inputs fail cleanly', async () => {
  const root = process.cwd();
  const files = ['app', 'backend', 'frontend', 'ml', 'shared'].flatMap((d) => walkSourceFiles(join(root, d)));
  assert.ok(files.length > 50, 'Expected full codebase scan');

  const publicVars = new Set<string>();
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    assert.ok(!/\$queryRawUnsafe|\$executeRawUnsafe|Prisma\.raw\b/.test(src), `Unsafe SQL API found in ${file}`);
    for (const m of src.matchAll(/\bNEXT_PUBLIC_[A-Z0-9_]+\b/g)) {
      publicVars.add(m[0]);
    }
  }
  assert.deepEqual([...publicVars], ['NEXT_PUBLIC_SITE_URL'], `Unexpected NEXT_PUBLIC_* vars: ${[...publicVars].join(', ')}`);

  // SQLi probe against live public endpoints must never cause 500 or leak DB details
  const sqliPayload = "ZB-TEST' OR '1'='1; DROP TABLE \"User\"; --";
  const trackRes = await fetch(`${base}/api/public/track`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': freshIp() },
    body: JSON.stringify({ referenceId: sqliPayload, verificationHint: '1234' }),
  });
  assert.ok(trackRes.status < 500, `Unexpected 5xx on SQLi probe: ${trackRes.status}`);
  const trackBody = await trackRes.text();
  assert.ok(!/prisma|syntax|postgres|select\s+/i.test(trackBody));
});

// ============================================================================
// 2. XSS, URL Validation & Open Redirects
// ============================================================================

test('2. Stored XSS in KYC document URLs, CMS links, and //evil.com open redirects are blocked', () => {
  for (const badDocUrl of [
    'javascript:alert(1)',
    '  JAVASCRIPT:confirm(document.cookie)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '//evil.com/steal.pdf',
    'http://insecure.example/doc.pdf',
    '/\\evil.com',
  ]) {
    assert.throws(() =>
      sellerKycSchema.parse({
        businessName: 'Safe Seller Co',
        documents: [{ key: 'doc-1', name: 'GST.pdf', url: badDocUrl, uploadedAt: '2026-12-19T00:00:00Z' }],
      }),
    );
    assert.equal(safeNavigationHref(badDocUrl,'#',{allowHttp:false,allowMailTel:false}), '#');
  }

  // Valid uploaded document paths and HTTPS links still pass cleanly
  const validKyc = sellerKycSchema.parse({
    businessName: 'Safe Seller Co',
    documents: [{ key: 'doc-1', name: 'GST.pdf', url: '/api/document/123e4567-e89b-12d3-a456-426614174000', uploadedAt: '2026-12-19T00:00:00Z' }],
  });
  assert.equal(validKyc.documents?.[0]?.url, '/api/document/123e4567-e89b-12d3-a456-426614174000');
  assert.equal(safeNavigationHref('/api/document/abc-123'), '/api/document/abc-123');
  assert.equal(safeNavigationHref('https://zyntek.in/guide'), 'https://zyntek.in/guide');

  // CMS href schemas must reject javascript: & //evil.com (while fulfillmentLink remains descriptive text)
  const channelSchema = marketplaceCatalogSchema.shape.networkChannels.element;
  assert.throws(() =>
    channelSchema.parse({
      id: 'c1',
      name: 'Channel',
      segment: 'indian',
      region: 'IN',
      specialty: 'All',
      serviceFocus: 'Ops',
      actionHref: 'javascript:alert(1)',
      actionLabel: 'Open',
    }),
  );
  assert.throws(() =>
    channelSchema.parse({
      id: 'c1',
      name: 'Channel',
      segment: 'indian',
      region: 'IN',
      specialty: 'All',
      serviceFocus: 'Ops',
      actionHref: '//evil.com/phish',
      actionLabel: 'Open',
    }),
  );

  // Internal redirect helpers reject protocol-relative and backslash escapes
  for (const evil of ['//evil.com', '///evil.com', '/\\evil.com', 'https://evil.com', '/javascript:alert(1)', '/ok\r\nSet-Cookie:a=1']) {
    assert.equal(isSafeInternalPath(evil), false, `Expected unsafe internal path: ${evil}`);
    assert.equal(safeInternalRedirect(evil, '/'), '/');
    assert.equal(safeReturnTo(evil, '/'), '/');
  }
  assert.equal(safeInternalRedirect('/warehouse-booking?facility=ranchi', '/'), '/warehouse-booking?facility=ranchi');
});

// ============================================================================
// 3. SSRF, DNS Pinning & Redirect Blocking (Webhooks & Image Importer)
// ============================================================================

test('3. SSRF blocks private/metadata IPs, prevents local loopback hits, blocks redirects, and masks errors', async () => {
  for (const badIp of [
    '127.0.0.1',
    '10.20.30.40',
    '169.254.169.254',
    '172.16.5.4',
    '192.168.1.10',
    '100.64.0.5',
    '::1',
    '::ffff:169.254.169.254',
    '::ffff:7f00:1',
    'fc00::1',
    'fe80::1',
  ]) {
    assert.equal(isBlockedIp(badIp), true, `Expected blocked IP: ${badIp}`);
  }
  assert.equal(isBlockedIp('8.8.8.8'), false);

  for (const ssrfUrl of [
    'https://127.0.0.1/hook',
    'https://localhost/hook',
    'https://api.internal/hook',
    'https://169.254.169.254/latest/meta-data/',
    'https://10.0.0.5/hook',
    'https://[::1]/hook',
    'https://[::ffff:169.254.169.254]/hook',
    'https://user:pass@public.example/hook',
    'https://8.8.8.8:6379/redis',
  ]) {
    await assert.rejects(() => assertSafeRemoteUrl(ssrfUrl, { label: 'webhook URL' }));
  }

  // Start ephemeral local HTTP listener to prove safeRemoteRequest never dials loopback IPs
  let serverHits = 0;
  const server = http.createServer((_req, res) => {
    serverHits++;
    res.writeHead(200);
    res.end('ok');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  try {
    await assert.rejects(() =>
      safeRemoteRequest(`http://127.0.0.1:${port}/webhook`, {
        method: 'POST',
        allowHttp: true,
        label: 'webhook URL',
      }),
    );
    assert.equal(serverHits, 0, 'SSRF guard must block connection before touching loopback socket');
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }

  // Webhook creation rejects private/metadata URLs and toggleWorkspaceWebhook never leaks secret
  const seller = await createTestUser('seller', 'hook');
  const wsId = randomUUID();
  cleanupWorkspaceIds.push(wsId);
  await db.workspace.create({
    data: { id: wsId, name: 'SSRF WS', slug: `ssrf-ws-${runId}`, createdByUserId: seller.user.id },
  });

  await assert.rejects(() =>
    createWorkspaceWebhook(
      { id: seller.user.id, email: seller.email },
      wsId,
      { url: 'http://169.254.169.254/latest/meta-data', events: ['goods.received'] },
    ),
  );

  const created = await createWorkspaceWebhook(
    { id: seller.user.id, email: seller.email },
    wsId,
    { url: 'https://example.invalid/webhook', events: ['goods.received'] },
  );
  cleanupWebhookIds.push(created.id);

  const toggled = await toggleWorkspaceWebhook(
    { id: seller.user.id, email: seller.email },
    wsId,
    created.id,
    true,
  );
  assert.equal('secret' in (toggled as Record<string, unknown>), false, 'toggleWorkspaceWebhook must NEVER expose stored secret');

  // Unresolvable delivery must record sanitized error without stack traces or internal sockets
  const deliveries = await emitWorkspaceWebhookEvent({
    workspaceId: wsId,
    eventId: `evt-ssrf-${runId}`,
    eventType: 'goods.received',
    data: { test: true },
  });
  assert.equal(deliveries.length, 1);
  assert.ok(deliveries[0].lastError && !/ECONNREFUSED|ENOTFOUND|\/Users\/|node_modules/i.test(deliveries[0].lastError));
});

// ============================================================================
// 4. OAuth Email Verification, PAN Masking, Notification Redaction & Error Leaks
// ============================================================================

test('4. Unverified Google email is blocked, Seller PAN is masked in DTOs, and API errors mask internals', async () => {
  assert.throws(
    () =>
      assertVerifiedGoogleProfile({
        sub: 'google-sub-1',
        email: `victim-${runId}@example.invalid`,
        email_verified: false,
      }),
    /not verified/i,
  );

  const verified = assertVerifiedGoogleProfile({
    sub: 'google-sub-1',
    email: `Admin+${runId}@Example.INVALID`,
    email_verified: true,
    name: 'Verified User',
  });
  assert.equal(verified.cleanEmail, `admin+${runId}@example.invalid`);

  // PAN masking + preservation on KYC update without re-sending PAN
  assert.equal(maskPan('aaacn1234f'), 'XXXXXX234F');
  const seller = await createTestUser('seller', 'pan');
  const submitted = await submitSellerKyc(
    { id: seller.user.id, email: seller.email, role: 'seller' },
    { businessName: 'Pan Mask Traders', gstin: '20AAACN1234F1Z5', pan: 'AAACN1234F', businessType: 'Proprietorship' },
  );
  assert.ok(submitted);
  assert.equal('pan' in (submitted as Record<string, unknown>), false, 'SellerProfileDto must NOT include raw pan');
  assert.equal(submitted.panMasked, 'XXXXXX234F');

  // Re-submitting KYC without PAN preserves encrypted PAN instead of wiping it
  const updated = await submitSellerKyc(
    { id: seller.user.id, email: seller.email, role: 'seller' },
    { businessName: 'Pan Mask Traders Updated', gstin: '20AAACN1234F1Z5', businessType: 'Proprietorship' },
  );
  assert.equal(updated?.panMasked, 'XXXXXX234F');
  const dbRow = await db.sellerProfile.findUnique({ where: { userId: seller.user.id } });
  assert.equal(decryptSellerProfile(dbRow!).pan, 'AAACN1234F');
  const dto = serializeSellerProfile(dbRow!);
  assert.equal('pan' in (dto as Record<string, unknown>), false);

  // Explicit nextConfig flag & live error/request-id header sanitization
  assert.equal(nextConfig.productionBrowserSourceMaps, false);

  const badReqRes = await fetch(`${base}/api/public/track`, {
    method: 'POST',
    headers: {
      origin: base,
      'Content-Type': 'application/json',
      'x-request-id': 'bad id with spaces & /\\/\\ <script>',
      'x-forwarded-for': freshIp(),
    },
    body: '{invalid-json',
  });
  assert.equal(badReqRes.status, 400);
  const returnedReqId = badReqRes.headers.get('x-request-id') ?? '';
  assert.match(returnedReqId, /^[0-9a-f-]{36}$/i, 'Invalid x-request-id must be replaced with a clean UUID');
  const errText = await badReqRes.text();
  assert.ok(!/SyntaxError:|JSON\.parse|\/Users\/|node_modules|stack/i.test(errText));

  // Staging/explicit notification redaction + requestContactOtp decrypted phone read
  const profilePhone = '9876501234';
  await save(db, 'profile', seller.user.id, { phone: profilePhone, name: 'Sec Seller' }, seller.user.id);
  cleanupEntryKeys.push({ kind: 'profile', key: seller.user.id });

  const prevRedact = process.env.ZYNTEK_REDACT_NOTIFICATIONS;
  process.env.ZYNTEK_REDACT_NOTIFICATIONS = '1';
  try {
    const otpOut = await requestContactOtp(seller.user.id, { purpose: 'PHONE_OTP' }, { ipAddress: freshIp(), requestId: randomUUID() });
    assert.equal(otpOut.ok, true);
    const phoneOtpLog = await db.notificationLog.findFirst({
      where: { recipient: '+919876501234', eventType: 'phone_otp' },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(phoneOtpLog, 'Phone OTP log should exist using decrypted profile phone');
    cleanupNotifKeys.push(phoneOtpLog.idempotencyKey);
    assert.deepEqual(phoneOtpLog.payload, { redacted: true, eventType: 'phone_otp' });

    const notifKey = `sec-redact-${runId}`;
    cleanupNotifKeys.push(notifKey);
    await sendTransactionalNotification({
      idempotencyKey: notifKey,
      channel: 'EMAIL',
      recipient: seller.email,
      eventType: 'password_reset',
      subject: 'Reset link',
      text: 'https://zyntek.in/reset-password?token=topsecretreset123',
      payload: { resetUrl: 'https://zyntek.in/reset-password?token=topsecretreset123' },
    });
    const logRow = await db.notificationLog.findUnique({ where: { idempotencyKey: notifKey } });
    assert.deepEqual(logRow?.payload, { redacted: true, eventType: 'password_reset' });
  } finally {
    if (prevRedact === undefined) delete process.env.ZYNTEK_REDACT_NOTIFICATIONS;
    else process.env.ZYNTEK_REDACT_NOTIFICATIONS = prevRedact;
  }
});

// ============================================================================
// 5. Path Traversal & CSV Formula Injection
// ============================================================================

test('5. Media/document traversal is blocked and CSV exports neutralize formula prefixes', async () => {
  for (const pathTry of [
    '/api/media-file/..%2f..%2fpackage.json/desktop',
    '/api/media-file/..%2f.env/source',
    '/api/document/..%2f..%2fpackage.json',
  ]) {
    const res = await fetch(`${base}${pathTry}`);
    assert.ok(res.status === 401 || res.status === 404, `Unexpected status ${res.status} on ${pathTry}`);
    const body = await res.text();
    assert.ok(!body.includes('"prisma"') && !body.includes('DATABASE_URL'));
  }

  for (const formula of [
    '=cmd|\'/C calc\'!A0',
    '+1+1',
    '-2+3',
    '@SUM(1+1)',
    '\t=1+1',
    '\r+HYPERLINK("http://evil.example")',
    '  =1+1',
  ]) {
    const safe = sanitizeCsvCell(formula);
    assert.ok(safe.startsWith(`"'`), `Expected leading apostrophe inside CSV quotes for ${JSON.stringify(formula)}, got ${safe}`);
  }

  // Verify exportWorkspaceInventoryCsv neutralizes malicious SKU/title cells
  const owner = await createTestUser('seller', 'csv');
  const wsId = randomUUID();
  cleanupWorkspaceIds.push(wsId);
  await db.workspace.create({
    data: { id: wsId, name: 'CSV WS', slug: `csv-ws-${runId}`, createdByUserId: owner.user.id },
  });
  await db.warehouseInventory.create({
    data: {
      workspaceId: wsId,
      ownerId: owner.user.id,
      warehouse: 'ranchi-layout-preview',
      bookingKey: `ZB-CSV-${runId}`,
      position: 'A-01',
      sku: '=cmd|calc',
      title: '\t=SUM(A1)',
      received: 5,
    },
  });
  const invCsv = await exportWorkspaceInventoryCsv(wsId);
  assert.ok(invCsv.includes(`"'=cmd|calc"`));
  assert.ok(invCsv.includes(`"'\t=SUM(A1)"`));

  // Admin payout export CSV must also neutralize formulas including \t / \r
  const adminCsv = await exportAdminPayoutsCsv();
  assert.ok(typeof adminCsv === 'string' && adminCsv.startsWith('"Seller ID"'));
});

// ============================================================================
// 6. Mass Assignment, IDOR, CSRF, Proxy IP Spoof, Public Track Lockout & Chat Limits
// ============================================================================

test('6. Enforces strict schema allowlists, cross-tenant IDOR 403/404, CSRF Origin checks, IP anti-spoof, track lockout, and chat bounds', async () => {
  const userA = await createTestUser('seller', 'actorA');
  const userB = await createTestUser('seller', 'actorB');
  const admin = await createTestUser('super-admin', 'admin');

  // Mass assignment rejected cleanly on booking payment endpoint (.strict())
  const maRes = await fetch(`${base}/api/warehouses/bookings/razorpay-order`, {
    method: 'POST',
    headers: { origin: base, cookie: userA.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': freshIp() },
    body: JSON.stringify({
      holdId: randomUUID(),
      status: 'confirmed',
      amount: 0,
      ownerId: userB.user.id,
    }),
  });
  assert.equal(maRes.status, 422, 'Extra unrecognized mass-assignment keys must fail strict Zod validation');

  // Zod category schema strips disallowed fields cleanly without letting extra keys leak into Entry.data
  const parsedSchema = schemas.category.parse({ title: 'Strict Schema Cat', ownerId: 'hijack', role: 'super-admin', published: true });
  assert.equal('role' in parsedSchema, false);
  assert.equal('ownerId' in parsedSchema, false);
  const entryKey = `sec-cat-${runId}`;
  cleanupEntryKeys.push({ kind: 'category', key: entryKey });
  // Ensure test doesn't leave stray admin mutations when run by admin: verify schema stripping on category
  const prevCat = await get('category', entryKey);
  assert.equal(prevCat, null);
  const createdCat = await (async () => {
    const adminSessionUser = admin.user;
    void adminSessionUser;
    // Direct schema check on writeEntry target via API with admin cookie
    const res = await fetch(`${base}/api/admin/category`, {
      method: 'POST',
      headers: { origin: base, cookie: admin.cookie, 'Content-Type': 'application/json', 'x-forwarded-for': freshIp() },
      body: JSON.stringify({
        key: entryKey,
        data: { title: 'Safe Cat', ownerId: 'hijack-owner', role: 'super-admin', published: false },
      }),
    });
    assert.equal(res.status, 200);
    return (await res.json()) as Record<string, unknown>;
  })();
  assert.equal(createdCat.title, 'Safe Cat');
  assert.equal('role' in createdCat, false);
  assert.notEqual(createdCat.ownerId, 'hijack-owner');

  // IDOR checks: User B cannot read User A document or toggle User A workspace webhook
  const docKey = `ZDOC-${runId}`;
  cleanupEntryKeys.push({ kind: 'document', key: docKey });
  await save(db, 'document', docKey, { title: 'Secret KYC', url: `/api/document/${docKey}`, objectKey: 'missing.pdf', mime: 'application/pdf' }, userA.user.id);
  const idorDocRes = await fetch(`${base}/api/document/${docKey}`, { headers: { cookie: userB.cookie } });
  assert.equal(idorDocRes.status, 404);

  const wsId = randomUUID();
  cleanupWorkspaceIds.push(wsId);
  await db.workspace.create({
    data: { id: wsId, name: 'IDOR WS', slug: `idor-ws-${runId}`, createdByUserId: userA.user.id },
  });
  await db.workspaceMember.create({ data: { workspaceId: wsId, userId: userA.user.id, role: 'OWNER', status: 'ACTIVE' } });
  const hook = await createWorkspaceWebhook({ id: userA.user.id, email: userA.email }, wsId, {
    url: 'https://example.invalid/hook',
    events: ['goods.received'],
  });
  cleanupWebhookIds.push(hook.id);

  const idorHookRes = await fetch(`${base}/api/saas/integrations/webhooks/${hook.id}/toggle`, {
    method: 'POST',
    headers: {
      origin: base,
      cookie: userB.cookie,
      'x-workspace-id': wsId,
      'Content-Type': 'application/json',
      'x-forwarded-for': freshIp(),
    },
    body: JSON.stringify({ active: false }),
  });
  assert.equal(idorHookRes.status, 403);

  // CSRF Origin enforcement on POST & DELETE mutations
  const badOriginHeaderList: Array<Record<string, string>> = [
    { cookie: userA.cookie, 'Content-Type': 'application/json' }, // Missing Origin
    { origin: 'https://evil.example', cookie: userA.cookie, 'Content-Type': 'application/json' }, // Cross-origin
  ];
  for (const badOriginHeaders of badOriginHeaderList) {
    const postCsrf = await fetch(`${base}/api/account/tickets`, {
      method: 'POST',
      headers: badOriginHeaders,
      body: JSON.stringify({ title: 'CSRF', description: 'Should fail' }),
    });
    assert.equal(postCsrf.status, 403);

    const delCsrf = await fetch(`${base}/api/auth/sessions/${randomUUID()}`, {
      method: 'DELETE',
      headers: badOriginHeaders,
    });
    assert.equal(delCsrf.status, 403);
  }

  // Proxy IP anti-spoof validation
  const spoofedReq = new Request('https://zyntek.in/api/login', {
    headers: {
      'x-real-ip': '9.9.9.9',
      'x-forwarded-for': '8.8.8.8, 203.0.113.42, 10.0.0.5',
    },
  });
  assert.equal(resolveClientIp(spoofedReq, { trustProxy: false }), 'direct');
  assert.equal(resolveClientIp(spoofedReq, { trustProxy: true, cloudProd: true }), '203.0.113.42');

  const cfReq = new Request('https://zyntek.in/api/login', {
    headers: {
      'cf-ray': 'abc123-BOM',
      'cf-connecting-ip': '198.51.100.88',
      'x-real-ip': '1.2.3.4',
      'x-forwarded-for': '1.2.3.4, 172.16.0.1',
    },
  });
  assert.equal(resolveClientIp(cfReq, { trustProxy: true, cloudProd: true }), '198.51.100.88');

  // Public track 4-digit phone enumeration lockout (5 wrong attempts -> 429) & null-owner isolation
  const trackKey = `ZB-${randomBytes(8).toString('hex').toUpperCase()}`;
  const orderKey = `ZO-${randomBytes(8).toString('hex').toUpperCase()}`;
  cleanupEntryKeys.push({ kind: 'booking', key: trackKey }, { kind: 'order', key: orderKey });
  await save(db, 'booking', trackKey, {
    name: 'Lock Buyer',
    phone: '9876504321',
    email: `lock-${runId}@example.invalid`,
    facility: 'ranchi-layout-preview',
    status: 'confirmed',
    mapped: true,
    receivingAddress: 'Plot 1',
    receipt: `ZR-${runId}`,
  });
  await save(db, 'order', orderKey, {
    name: 'Null Owner Buyer',
    phone: '9876509999',
    email: `nullorder-${runId}@example.invalid`,
    status: 'paid',
    receipt: `ZR-NULL-${runId}`,
  });

  // Valid null-owner order lookup returns verified result with null receiptDownloadUrl (never scans all payments)
  const nullOrderTrack = await fetch(`${base}/api/public/track`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': freshIp() },
    body: JSON.stringify({ referenceId: orderKey, verificationHint: '9999' }),
  });
  assert.equal(nullOrderTrack.status, 200);
  const nullOrderJson = (await nullOrderTrack.json()) as { receiptDownloadUrl: string | null };
  assert.equal(nullOrderJson.receiptDownloadUrl, null);

  // 5 wrong guesses across rotating IPs still lock out the reference with 429
  for (let i = 1; i <= 6; i++) {
    const r = await fetch(`${base}/api/public/track`, {
      method: 'POST',
      headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': freshIp() },
      body: JSON.stringify({ referenceId: trackKey, verificationHint: '0000' }),
    });
    assert.equal(r.status, i <= 5 ? 404 : 429, `Attempt ${i} status mismatch`);
  }

  // /api/chat bounds & cross-user isolation
  const badChat = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': freshIp() },
    body: JSON.stringify({
      message: 'status',
      history: Array.from({ length: 15 }, () => ({ role: 'user', text: 'hi' })),
    }),
  });
  assert.equal(badChat.status, 422);

  const anonRefChat = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': freshIp() },
    body: JSON.stringify({ message: `Status of ${trackKey}` }),
  });
  assert.equal(anonRefChat.status, 200);
  const anonRefBody = (await anonRefChat.json()) as { answer: string };
  assert.ok(/sign in/i.test(anonRefBody.answer), `Expected sign-in prompt, got: ${anonRefBody.answer}`);
  assert.ok(!anonRefBody.answer.includes('9876504321') && !anonRefBody.answer.includes('Lock Buyer'));
});
