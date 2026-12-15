import assert from 'node:assert/strict';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { hash as bcryptHash } from 'bcryptjs';
import {
  assertCryptoReady,
  blindIndex,
  CryptoConfigError,
  CryptoTamperError,
  decryptField,
  decryptJsonField,
  encryptField,
  encryptJsonField,
  hashPassword,
  isEncrypted,
  resetCryptoCacheForTests,
  verifyPassword,
} from '@backend/db/crypto';
import { db, get, save } from '@backend/db/db';
import { submitFreeAuditLead } from '@backend/admin/crm';
import { sendPhoneLoginOtp } from '@backend/auth/dynamic-auth';
import { writeAuditLog } from '@backend/commerce/normalized-commerce';
import { sendTransactionalNotification } from '@backend/ops/notifications';
import {
  decryptCrmCustomer,
  decryptCustomerAddress,
  decryptMandateRef,
  decryptOrderPii,
  decryptSellerProfile,
  decryptUserPhone,
  decryptWarehouseBookingPii,
  decryptWebhookSecret,
  decryptWorkspacePii,
} from '@backend/db/pii';
import { verifyCustomerContact } from '@backend/admin/portals';
import { createWorkspaceWebhook, emitWorkspaceWebhookEvent } from '@backend/ops/webhooks';
import { runEncryptionBackfill } from '../scripts/encrypt-sensitive-records.mjs';

const base = process.env.TEST_APP_URL ?? 'http://127.0.0.1:3000';
const runId = randomBytes(4).toString('hex');

const cleanupUserIds: string[] = [];
const cleanupCustomerIds: string[] = [];
const cleanupOrderIds: string[] = [];
const cleanupBookingIds: string[] = [];
const cleanupWorkspaceIds: string[] = [];
const cleanupWebhookIds: string[] = [];
const cleanupSubscriptionIds: string[] = [];
const cleanupPlanIds: string[] = [];
const cleanupEntryKeys: Array<{ kind: string; key: string }> = [];
const cleanupAuditIds: string[] = [];
const cleanupNotifKeys: string[] = [];
const cleanupAuthTokenTargets: string[] = [];

function freshPhone10(): string {
  return `9${String(randomInt(100000000, 999999999))}`;
}

function freshIp(): string {
  return `198.51.111.${randomInt(10, 245)}`;
}

after(async () => {
  resetCryptoCacheForTests();
  if (cleanupAuditIds.length) {
    await db.auditLog.deleteMany({ where: { id: { in: cleanupAuditIds } } }).catch(() => {});
  }
  if (cleanupNotifKeys.length) {
    await db.notificationLog.deleteMany({ where: { idempotencyKey: { in: cleanupNotifKeys } } }).catch(() => {});
  }
  if (cleanupAuthTokenTargets.length) {
    await db.authToken.deleteMany({ where: { target: { in: cleanupAuthTokenTargets } } }).catch(() => {});
  }
  if (cleanupWebhookIds.length) {
    await db.webhookDelivery.deleteMany({ where: { webhookId: { in: cleanupWebhookIds } } }).catch(() => {});
    await db.workspaceWebhook.deleteMany({ where: { id: { in: cleanupWebhookIds } } }).catch(() => {});
  }
  if (cleanupSubscriptionIds.length) {
    await db.workspaceSubscription.deleteMany({ where: { id: { in: cleanupSubscriptionIds } } }).catch(() => {});
  }
  if (cleanupPlanIds.length) {
    await db.subscriptionPlan.deleteMany({ where: { id: { in: cleanupPlanIds } } }).catch(() => {});
  }
  if (cleanupWorkspaceIds.length) {
    await db.workspace.deleteMany({ where: { id: { in: cleanupWorkspaceIds } } }).catch(() => {});
  }
  if (cleanupOrderIds.length) {
    await db.order.deleteMany({ where: { id: { in: cleanupOrderIds } } }).catch(() => {});
  }
  if (cleanupBookingIds.length) {
    await db.warehouseBooking.deleteMany({ where: { id: { in: cleanupBookingIds } } }).catch(() => {});
  }
  if (cleanupCustomerIds.length) {
    await db.crmCustomer.deleteMany({ where: { id: { in: cleanupCustomerIds } } }).catch(() => {});
  }
  if (cleanupEntryKeys.length) {
    await db.entry
      .deleteMany({
        where: { OR: cleanupEntryKeys.map(({ kind, key }) => ({ kind, key })) },
      })
      .catch(() => {});
  }
  if (cleanupUserIds.length) {
    await db.session.deleteMany({ where: { userId: { in: cleanupUserIds } } }).catch(() => {});
    await db.sellerProfile.deleteMany({ where: { userId: { in: cleanupUserIds } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: cleanupUserIds } } }).catch(() => {});
  }
  await db.rateLimit.deleteMany().catch(() => {});
  await db.$disconnect();
});

// ============================================================================
// (a) Password Hashing (scrypt-v1 + pepper + >72-byte support + zero-lockout bcrypt re-hash)
// ============================================================================

test('(a) scrypt-v1 password hashing uses unique salts, distinguishes >72-byte passwords, rejects wrong password/pepper, and upgrades legacy bcrypt on login', async () => {
  const pw = 'ZyntekStrongPass!2026';
  const h1 = await hashPassword(pw);
  const h2 = await hashPassword(pw);
  assert.ok(h1.startsWith('scrypt-v1$N=16384,r=8,p=1$'), `Unexpected hash format: ${h1}`);
  assert.notEqual(h1, h2, 'Each hash must use a unique random salt');

  const okCheck = await verifyPassword(pw, h1);
  assert.equal(okCheck.valid, true);
  assert.equal(okCheck.needsRehash, false);

  const badCheck = await verifyPassword('WrongPass!2026', h1);
  assert.equal(badCheck.valid, false);

  // >72-byte passwords must not silently truncate like raw bcrypt
  const prefix75 = 'A'.repeat(75) + '9';
  const longA = prefix75 + '-alpha-tail-1';
  const longB = prefix75 + '-alpha-tail-2';
  const longHash = await hashPassword(longA);
  assert.equal((await verifyPassword(longA, longHash)).valid, true);
  assert.equal((await verifyPassword(longB, longHash)).valid, false);

  // Pepper binding: rotating APP_PEPPER_SECRET without previous pepper rejects valid password;
  // setting APP_PEPPER_SECRETS_PREVIOUS accepts and signals needsRehash=true
  const prevPepper = process.env.APP_PEPPER_SECRET;
  const prevOldPeppers = process.env.APP_PEPPER_SECRETS_PREVIOUS;
  try {
    const p1 = randomBytes(32).toString('hex');
    const p2 = randomBytes(32).toString('hex');
    process.env.APP_PEPPER_SECRET = p1;
    delete process.env.APP_PEPPER_SECRETS_PREVIOUS;
    resetCryptoCacheForTests();
    const pepperedHash = await hashPassword(pw);

    process.env.APP_PEPPER_SECRET = p2;
    delete process.env.APP_PEPPER_SECRETS_PREVIOUS;
    resetCryptoCacheForTests();
    assert.equal((await verifyPassword(pw, pepperedHash)).valid, false, 'Wrong pepper must reject');

    process.env.APP_PEPPER_SECRETS_PREVIOUS = p1;
    resetCryptoCacheForTests();
    const rotated = await verifyPassword(pw, pepperedHash);
    assert.equal(rotated.valid, true);
    assert.equal(rotated.needsRehash, true);
  } finally {
    if (prevPepper === undefined) delete process.env.APP_PEPPER_SECRET;
    else process.env.APP_PEPPER_SECRET = prevPepper;
    if (prevOldPeppers === undefined) delete process.env.APP_PEPPER_SECRETS_PREVIOUS;
    else process.env.APP_PEPPER_SECRETS_PREVIOUS = prevOldPeppers;
    resetCryptoCacheForTests();
  }

  // Real DB user seeded with legacy $2b$12$ bcrypt hash transparently upgrades on POST /api/login
  const legacyEmail = `legacy-bcrypt-${runId}@example.invalid`;
  const legacyPass = `LegacyBcrypt99_${runId}`;
  const legacyHash = await bcryptHash(legacyPass, 12);
  assert.ok(legacyHash.startsWith('$2b$12$') || legacyHash.startsWith('$2a$12$'));

  const userId = randomUUID();
  cleanupUserIds.push(userId);
  await db.user.create({
    data: {
      id: userId,
      email: legacyEmail,
      name: 'Legacy Bcrypt Account',
      role: 'customer',
      passwordHash: legacyHash,
    },
  });

  const ip = freshIp();
  const loginRes = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ email: legacyEmail, password: legacyPass }),
  });
  assert.equal(loginRes.status, 200, await loginRes.clone().text());
  const setCookie = loginRes.headers.get('set-cookie') ?? '';
  assert.match(setCookie, /zyntek_session=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);

  const upgradedUser = await db.user.findUnique({ where: { id: userId } });
  assert.ok(upgradedUser?.passwordHash?.startsWith('scrypt-v1$'), 'Legacy bcrypt password must transparently upgrade to scrypt-v1$ on login');

  // Verify user can log in again with the newly upgraded scrypt-v1 hash
  const secondLogin = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ email: legacyEmail, password: legacyPass }),
  });
  assert.equal(secondLogin.status, 200);
});

// ============================================================================
// (b) AES-256-GCM round-trip, unique random IV, tamper detection, key rotation & cloud-prod fail-loud
// ============================================================================

test('(b) AES-256-GCM enforces unique IVs, tamper/AAD integrity, v1->v2 key rotation, and cloud-prod fail-loud', () => {
  const aad = 'SellerProfile:pan:row-42';
  const secretPan = 'ABCDE1234F';

  const c1 = encryptField(secretPan, { aad })!;
  const c2 = encryptField(secretPan, { aad })!;
  assert.ok(isEncrypted(c1));
  assert.ok(c1.startsWith('enc:v1:'));
  assert.notEqual(c1, c2, 'Random 12-byte IV must produce unique ciphertexts');
  assert.equal(decryptField(c1, { aad }), secretPan);
  assert.equal(decryptField(c2, { aad }), secretPan);

  // Idempotent: passing already-encrypted ciphertext returns unchanged
  assert.equal(encryptField(c1, { aad }), c1);

  // JSON envelope round-trip
  const jsonObj = { address: 'Plot 14, Kokar, Ranchi', pincode: '834001' };
  const encJson = encryptJsonField(jsonObj, { aad: 'Order:shippingAddressJson:ord-1' });
  assert.ok(encJson && isEncrypted(encJson._enc));
  assert.deepEqual(decryptJsonField(encJson, { aad: 'Order:shippingAddressJson:ord-1' }), jsonObj);

  // Tamper detection: modified ciphertext, tag, IV, or wrong AAD MUST throw CryptoTamperError
  const parts = c1.split(':'); // ['enc', 'v1', iv, tag, ct]
  const flipChar = (s: string) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
  assert.throws(
    () => decryptField([parts[0], parts[1], flipChar(parts[2]), parts[3], parts[4]].join(':'), { aad }),
    CryptoTamperError,
  );
  assert.throws(
    () => decryptField([parts[0], parts[1], parts[2], flipChar(parts[3]), parts[4]].join(':'), { aad }),
    CryptoTamperError,
  );
  assert.throws(
    () => decryptField([parts[0], parts[1], parts[2], parts[3], flipChar(parts[4])].join(':'), { aad }),
    CryptoTamperError,
  );
  assert.throws(
    () => decryptField(c1, { aad: 'SellerProfile:pan:other-row' }),
    CryptoTamperError,
    'Cross-row AAD swap must be rejected',
  );

  // Key rotation: v1 -> v2 with APP_ENCRYPTION_KEYS_PREVIOUS
  const savedEnv = {
    NODE_ENV: process.env.NODE_ENV,
    RENDER: process.env.RENDER,
    APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY,
    APP_ENCRYPTION_KEY_VERSION: process.env.APP_ENCRYPTION_KEY_VERSION,
    APP_ENCRYPTION_KEYS_PREVIOUS: process.env.APP_ENCRYPTION_KEYS_PREVIOUS,
    APP_PEPPER_SECRET: process.env.APP_PEPPER_SECRET,
  };
  try {
    const keyV1 = randomBytes(32).toString('hex');
    const keyV2 = randomBytes(32).toString('hex');
    process.env.APP_ENCRYPTION_KEY = keyV1;
    process.env.APP_ENCRYPTION_KEY_VERSION = 'v1';
    delete process.env.APP_ENCRYPTION_KEYS_PREVIOUS;
    process.env.APP_PEPPER_SECRET = randomBytes(32).toString('hex');
    resetCryptoCacheForTests();

    const cipherV1 = encryptField('20AABCH1234F1Z8', { aad: 'SellerProfile:gstin:s1' })!;
    assert.ok(cipherV1.startsWith('enc:v1:'));

    // Rotate to v2 keeping v1 in previous keys
    process.env.APP_ENCRYPTION_KEY = keyV2;
    process.env.APP_ENCRYPTION_KEY_VERSION = 'v2';
    process.env.APP_ENCRYPTION_KEYS_PREVIOUS = `v1:${keyV1}`;
    resetCryptoCacheForTests();

    assert.equal(decryptField(cipherV1, { aad: 'SellerProfile:gstin:s1' }), '20AABCH1234F1Z8');
    const cipherV2 = encryptField(cipherV1, { aad: 'SellerProfile:gstin:s1', forceReencrypt: true })!;
    assert.ok(cipherV2.startsWith('enc:v2:'));
    assert.equal(decryptField(cipherV2, { aad: 'SellerProfile:gstin:s1' }), '20AABCH1234F1Z8');

    // Cloud production fail-loud when APP_ENCRYPTION_KEY or APP_PEPPER_SECRET missing or weak
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.RENDER = 'true';
    delete process.env.APP_ENCRYPTION_KEY;
    resetCryptoCacheForTests();
    assert.throws(() => assertCryptoReady(), CryptoConfigError);

    process.env.APP_ENCRYPTION_KEY = 'too-short-weak-key';
    resetCryptoCacheForTests();
    assert.throws(() => assertCryptoReady(), CryptoConfigError);

    process.env.APP_ENCRYPTION_KEY = keyV2;
    delete process.env.APP_PEPPER_SECRET;
    resetCryptoCacheForTests();
    assert.throws(() => assertCryptoReady(), CryptoConfigError);
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete (process.env as Record<string, string | undefined>)[k];
      else (process.env as Record<string, string | undefined>)[k] = v;
    }
    resetCryptoCacheForTests();
  }
});

// ============================================================================
// (c) Raw Postgres Ciphertext Verification + Blind-Index Lookups + Authorized Decrypted Reads
// ============================================================================

test('(c) raw PostgreSQL columns hold enc:v1: ciphertext while blind-index lookups and authorized APIs return decrypted data', async () => {
  const email = `enc-crm-${runId}@example.invalid`;
  const phone10 = freshPhone10();
  const fullPhone = `+91${phone10}`;

  // Submit free audit lead -> creates encrypted CrmCustomer + Entry('lead')
  const leadRes = await submitFreeAuditLead(
    {
      name: 'Encrypted Lead User',
      phone: phone10,
      email,
      marketplaces: ['Amazon'],
      language: 'English',
      auditType: 'Quick Commerce Readiness Audit',
    },
    { ip: freshIp() },
  );
  assert.equal(leadRes.ok, true);
  cleanupEntryKeys.push({ kind: 'lead', key: leadRes.reference });

  const rawCustomer = await db.crmCustomer.findFirst({
    where: { emailHash: blindIndex(email, 'email')! },
  });
  assert.ok(rawCustomer, 'Blind-index emailHash lookup must find encrypted CrmCustomer');
  cleanupCustomerIds.push(rawCustomer.id);

  // Raw DB columns must be ciphertext — zero plaintext
  assert.ok(isEncrypted(rawCustomer.email), 'CrmCustomer.email must be ciphertext in Postgres');
  assert.ok(isEncrypted(rawCustomer.phone), 'CrmCustomer.phone must be ciphertext in Postgres');
  assert.ok(!rawCustomer.email.includes(email), 'Plaintext email must not appear in raw DB column');
  assert.ok(!rawCustomer.phone.includes(phone10), 'Plaintext phone must not appear in raw DB column');
  assert.equal(rawCustomer.phoneHash, blindIndex(fullPhone, 'phone'));

  // Decrypted view matches original values
  const decCustomer = decryptCrmCustomer(rawCustomer);
  assert.equal(decCustomer.email, email);
  assert.equal(decCustomer.phone, fullPhone);

  // Raw Entry('lead') stores ciphertext for phone/email/contact, while get('lead') returns decrypted values
  const rawLeadEntry = await db.entry.findUnique({ where: { kind_key: { kind: 'lead', key: leadRes.reference } } });
  assert.ok(rawLeadEntry);
  const rawLeadData = rawLeadEntry.data as Record<string, unknown>;
  assert.ok(isEncrypted(rawLeadData.phone), 'Entry(lead).data.phone must be encrypted at rest');
  assert.ok(isEncrypted(rawLeadData.email), 'Entry(lead).data.email must be encrypted at rest');
  assert.ok(isEncrypted(rawLeadData.contact), 'Entry(lead).data.contact must be encrypted at rest');

  const decryptedLeadEntry = await get('lead', leadRes.reference);
  assert.equal(decryptedLeadEntry?.email, email);
  assert.equal(decryptedLeadEntry?.phone, fullPhone);

  // WorkspaceWebhook.secret stored encrypted in Postgres, still signs HMAC cleanly
  const ownerId = randomUUID();
  cleanupUserIds.push(ownerId);
  await db.user.create({
    data: { id: ownerId, email: `ws-sec-${runId}@example.invalid`, name: 'WS Owner', role: 'seller' },
  });
  const wsId = randomUUID();
  cleanupWorkspaceIds.push(wsId);
  await db.workspace.create({
    data: { id: wsId, name: 'Sec WS', slug: `sec-ws-${runId}`, createdByUserId: ownerId },
  });
  const createdHook = await createWorkspaceWebhook(
    { id: ownerId, email: `ws-sec-${runId}@example.invalid` },
    wsId,
    { url: 'https://example.invalid/webhook', events: ['goods.received'] },
  );
  cleanupWebhookIds.push(createdHook.id);
  const rawHook = await db.workspaceWebhook.findUnique({ where: { id: createdHook.id } });
  assert.ok(rawHook && isEncrypted(rawHook.secret), 'WorkspaceWebhook.secret must be encrypted at rest');
  assert.ok(!rawHook.secret.includes('whsec_'), 'Plaintext whsec_ secret must not appear in DB');
  assert.equal(decryptWebhookSecret(rawHook), createdHook.secret);
  // Emit check (delivery fails network on example.invalid, which is expected, but signature must match plaintext secret)
  const deliveries = await emitWorkspaceWebhookEvent({
    workspaceId: wsId,
    eventId: `evt-sec-${runId}`,
    eventType: 'goods.received',
    data: { ok: true },
  });
  assert.equal(deliveries.length, 1);
  assert.match(deliveries[0].signature, /^[0-9a-f]{64}$/);
});

// ============================================================================
// (d) Session/OTP HMAC hashing, Legacy SHA-256 Session Compat, Brute-Force Lockout, Verify-Contact 403 & Zero Enumeration
// ============================================================================

test('(d) sessions & OTPs use hmac-v1:, legacy SHA-256 sessions stay valid, brute-force locks out, verify-contact is 403 in cloud prod, and forgot-password hides existence', async () => {
  const email = `sec-auth-${runId}@example.invalid`;
  const password = `SecAuthPass1_${runId}`;
  const ip = freshIp();

  const regRes = await fetch(`${base}/api/register`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ name: 'Sec Auth User', email, password }),
  });
  assert.equal(regRes.status, 200, await regRes.clone().text());
  const regUser = await db.user.findUnique({ where: { email } });
  assert.ok(regUser);
  cleanupUserIds.push(regUser.id);

  // Session.tokenHash in DB uses hmac-v1:
  const newSession = await db.session.findFirst({ where: { userId: regUser.id } });
  assert.ok(newSession?.tokenHash.startsWith('hmac-v1:'), 'New Session.tokenHash must be keyed HMAC-SHA256');

  // Legacy unkeyed SHA-256 session row still authenticates cleanly (zero forced logout)
  const legacyRawToken = randomBytes(32).toString('hex');
  const legacySha = createHash('sha256').update(legacyRawToken).digest('hex');
  await db.session.create({
    data: {
      tokenHash: legacySha,
      userId: regUser.id,
      expiresAt: new Date(Date.now() + 3600_000),
    },
  });
  const meLegacy = await fetch(`${base}/api/auth/me`, {
    headers: { cookie: `zyntek_session=${legacyRawToken}` },
  });
  assert.equal(meLegacy.status, 200);
  const meLegacyJson = (await meLegacy.json()) as { authenticated: boolean; user?: { id: string } };
  assert.equal(meLegacyJson.authenticated, true, 'Legacy SHA-256 session must remain valid via dual lookup');
  assert.equal(meLegacyJson.user?.id, regUser.id);

  // Phone OTP uses hmac-v1: and blind-indexed target
  const otpPhone10 = freshPhone10();
  const otpFullPhone = `+91${otpPhone10}`;
  const otpTargetHash = blindIndex(otpFullPhone, 'phone')!;
  cleanupAuthTokenTargets.push(otpTargetHash);
  const otpRes = await sendPhoneLoginOtp({ phone: otpPhone10 }, { ipAddress: freshIp() });
  assert.equal(otpRes.ok, true);
  const otpRow = await db.authToken.findFirst({ where: { purpose: 'PHONE_LOGIN_OTP', target: otpTargetHash } });
  assert.ok(otpRow?.tokenHash.startsWith('hmac-v1:'));

  // Brute-force per-account login lockout across rotated IPs (10 wrong guesses -> 429)
  let saw429 = false;
  for (let i = 0; i < 11; i++) {
    const attempt = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: {
        origin: base,
        'Content-Type': 'application/json',
        'x-forwarded-for': `198.51.112.${20 + i}`, // rotate IP every attempt
      },
      body: JSON.stringify({ email, password: 'WrongPassword123' }),
    });
    if (attempt.status === 429) {
      saw429 = true;
      break;
    }
    assert.equal(attempt.status, 401);
  }
  assert.equal(saw429, true, 'Per-account failure lockout must trigger 429 even across rotated IPs');

  // Forgot-password zero user enumeration (identical message for unknown, known, and silently-throttled)
  const fpIp = freshIp();
  const fpUnknown = await fetch(`${base}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': fpIp },
    body: JSON.stringify({ email: `nonexistent-${runId}@example.invalid` }),
  });
  assert.equal(fpUnknown.status, 200);
  const fpUnknownJson = (await fpUnknown.json()) as { message: string };
  for (let i = 0; i < 5; i++) {
    const fpKnown = await fetch(`${base}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { origin: base, 'Content-Type': 'application/json', 'x-forwarded-for': freshIp() },
      body: JSON.stringify({ email }),
    });
    assert.equal(fpKnown.status, 200);
    const fpKnownJson = (await fpKnown.json()) as { message: string };
    assert.equal(fpKnownJson.message, fpUnknownJson.message);
  }

  // POST /api/account/verify-contact (verifyCustomerContact) MUST fail 403 in cloud production
  const prevNodeEnv = process.env.NODE_ENV;
  const prevRender = process.env.RENDER;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.RENDER = 'true';
    await assert.rejects(
      () => verifyCustomerContact({ id: regUser.id, email, role: 'customer' }, { field: 'email' }),
      (err: unknown) => Boolean(err && typeof err === 'object' && (err as { status?: number }).status === 403),
    );
  } finally {
    if (prevNodeEnv === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
    else (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    if (prevRender === undefined) delete process.env.RENDER;
    else process.env.RENDER = prevRender;
  }
});

// ============================================================================
// (e) AuditLog, Entry(kind='audit'), and NotificationLog Redaction
// ============================================================================

test('(e) writeAuditLog, legacy Entry(audit), and cloud-prod NotificationLog redact passwords, OTPs, tokens, cookies, and secrets', async () => {
  const secretPayload = {
    password: 'PlaintextPassword!1',
    passwordHash: 'scrypt-v1$N=16384,r=8,p=1$abc$def',
    otp: '482910',
    devOtp: '482910',
    token: 'raw-reset-token-secret',
    session: 'deadbeefsessiontoken',
    authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.secret',
    cookie: 'zyntek_session=0123456789abcdef',
    secret: 'whsec_1234567890abcdef1234567890abcdef',
    resetUrl: 'https://zyntek.in/reset-password?token=supersecrettoken123',
    note: 'Link https://zyntek.in/reset-password?token=abc999 and key zk_live_1234567890abcdef',
    safeField: 'kept-visible',
  };

  const auditRow = await writeAuditLog(db, {
    action: 'SECURITY_REDACTION_TEST',
    entityType: 'test',
    entityId: `audit-${runId}`,
    beforeJson: secretPayload,
    afterJson: secretPayload,
  });
  cleanupAuditIds.push(auditRow.id);

  const storedAudit = await db.auditLog.findUnique({ where: { id: auditRow.id } });
  const afterObj = storedAudit?.afterJson as Record<string, unknown>;
  assert.equal(afterObj.password, '[REDACTED]');
  assert.equal(afterObj.passwordHash, '[REDACTED]');
  assert.equal(afterObj.otp, '[REDACTED]');
  assert.equal(afterObj.devOtp, '[REDACTED]');
  assert.equal(afterObj.token, '[REDACTED]');
  assert.equal(afterObj.session, '[REDACTED]');
  assert.equal(afterObj.authorization, '[REDACTED]');
  assert.equal(afterObj.cookie, '[REDACTED]');
  assert.equal(afterObj.secret, '[REDACTED]');
  assert.equal(afterObj.resetUrl, '[REDACTED]');
  assert.equal(afterObj.safeField, 'kept-visible');
  assert.ok(!String(afterObj.note).includes('abc999'));
  assert.ok(!String(afterObj.note).includes('zk_live_1234567890abcdef'));

  // Legacy Entry(kind='audit') also redacts
  const legacyKey = `ZA-SEC-${runId}`;
  cleanupEntryKeys.push({ kind: 'audit', key: legacyKey });
  await save(db, 'audit', legacyKey, { ...secretPayload });
  const rawLegacyAudit = await db.entry.findUnique({ where: { kind_key: { kind: 'audit', key: legacyKey } } });
  const rawAuditJson = JSON.stringify(rawLegacyAudit?.data ?? {});
  assert.ok(!rawAuditJson.includes('PlaintextPassword!1'));
  assert.ok(!rawAuditJson.includes('482910'));
  assert.ok(!rawAuditJson.includes('supersecrettoken123'));

  // Cloud-prod NotificationLog scrubs auth-sensitive password_reset payload
  const prevNodeEnv = process.env.NODE_ENV;
  const prevRender = process.env.RENDER;
  const prevEncKey = process.env.APP_ENCRYPTION_KEY;
  const prevPepper = process.env.APP_PEPPER_SECRET;
  const notifKey = `sec-test-reset-${runId}`;
  cleanupNotifKeys.push(notifKey);
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.RENDER = 'true';
    process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString('hex');
    process.env.APP_PEPPER_SECRET = randomBytes(32).toString('hex');
    resetCryptoCacheForTests();
    await sendTransactionalNotification({
      idempotencyKey: notifKey,
      channel: 'EMAIL',
      recipient: `notif-${runId}@example.invalid`,
      eventType: 'password_reset',
      subject: 'Reset password',
      text: 'Reset link: https://zyntek.in/reset-password?token=secret999',
      payload: { resetUrl: 'https://zyntek.in/reset-password?token=secret999' },
    });
  } finally {
    if (prevNodeEnv === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
    else (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    if (prevRender === undefined) delete process.env.RENDER;
    else process.env.RENDER = prevRender;
    if (prevEncKey === undefined) delete process.env.APP_ENCRYPTION_KEY;
    else process.env.APP_ENCRYPTION_KEY = prevEncKey;
    if (prevPepper === undefined) delete process.env.APP_PEPPER_SECRET;
    else process.env.APP_PEPPER_SECRET = prevPepper;
    resetCryptoCacheForTests();
  }
  const notifRow = await db.notificationLog.findUnique({ where: { idempotencyKey: notifKey } });
  assert.ok(notifRow);
  const notifStr = JSON.stringify(notifRow.payload);
  assert.ok(!notifStr.includes('secret999'), 'Cloud-prod NotificationLog must never store plaintext reset tokens');
  assert.deepEqual(notifRow.payload, { redacted: true, eventType: 'password_reset' });
});

// ============================================================================
// (f) Idempotent Backfill (db:encrypt-backfill)
// ============================================================================

test('(f) runEncryptionBackfill encrypts legacy plaintext rows on pass 1 and is 100% idempotent on pass 2', async () => {
  const uId = randomUUID();
  const sId = randomUUID();
  const cId = randomUUID();
  const aId = randomUUID();
  const oId = randomUUID();
  const bId = randomUUID();
  const wId = randomUUID();
  const pId = randomUUID();
  const subId = randomUUID();
  const hId = randomUUID();
  const profileKey = `bf-prof-${runId}`;

  cleanupUserIds.push(uId);
  cleanupCustomerIds.push(cId);
  cleanupOrderIds.push(oId);
  cleanupBookingIds.push(bId);
  cleanupWorkspaceIds.push(wId);
  cleanupPlanIds.push(pId);
  cleanupSubscriptionIds.push(subId);
  cleanupWebhookIds.push(hId);
  cleanupEntryKeys.push({ kind: 'profile', key: profileKey });

  const plainUserPhone = `+91${freshPhone10()}`;
  const plainCrmPhone = `+91${freshPhone10()}`;
  const plainCrmEmail = `bf-crm-${runId}@example.invalid`;
  const plainGstin = '20AABCB1234F1Z9';
  const plainPan = 'AABCB1234F';
  const plainAddress = 'Plot 99, Backfill Industrial Park, Ranchi';
  const plainPincode = '834001';
  const plainHookSecret = `whsec_backfill_${runId}_0123456789abcdef`;
  const plainMandate = `mandate_bf_${runId}`;

  // Insert raw legacy plaintext rows directly via Prisma (simulating pre-encryption DB state)
  await db.user.create({
    data: { id: uId, email: `bf-user-${runId}@example.invalid`, phone: plainUserPhone, name: 'BF User', role: 'seller' },
  });
  await db.sellerProfile.create({
    data: { id: sId, userId: uId, businessName: 'BF Seller', gstin: plainGstin, pan: plainPan, registeredAddress: plainAddress },
  });
  await db.crmCustomer.create({
    data: { id: cId, name: 'BF CRM', email: plainCrmEmail, phone: plainCrmPhone, whatsapp: plainCrmPhone, gst: plainGstin },
  });
  await db.customerAddress.create({
    data: { id: aId, customerId: cId, address: plainAddress, city: 'Ranchi', state: 'Jharkhand', pincode: plainPincode },
  });
  await db.order.create({
    data: {
      id: oId,
      orderNumber: `ZO-BF-${runId.toUpperCase()}`,
      subtotalPaise: 10000,
      totalPaise: 10000,
      customerEmail: plainCrmEmail,
      customerPhone: plainCrmPhone,
      billingGstin: plainGstin,
      shippingAddressJson: { address: plainAddress },
    },
  });
  await db.warehouseBooking.create({
    data: {
      id: bId,
      bookingKey: `ZB-BF-${runId.toUpperCase()}`,
      warehouseKey: 'ranchi-layout-preview',
      startDate: new Date('2027-01-01'),
      endDate: new Date('2027-01-05'),
      totalPaise: 50000,
      customerName: 'BF Booking Client',
      customerEmail: plainCrmEmail,
      customerPhone: plainCrmPhone,
      gstin: plainGstin,
      receivingAddress: plainAddress,
    },
  });
  await db.workspace.create({
    data: { id: wId, name: 'BF WS', slug: `bf-ws-${runId}`, gstin: plainGstin, billingEmail: plainCrmEmail, createdByUserId: uId },
  });
  await db.subscriptionPlan.create({
    data: { id: pId, code: `bf-plan-${runId}`, name: 'BF Plan', pricePaise: 10000 },
  });
  await db.workspaceSubscription.create({
    data: {
      id: subId,
      workspaceId: wId,
      planId: pId,
      mandateRef: plainMandate,
      currentPeriodStart: new Date('2027-01-01'),
      currentPeriodEnd: new Date('2027-01-31'),
    },
  });
  await db.workspaceWebhook.create({
    data: { id: hId, workspaceId: wId, url: 'https://example.invalid/bf', secret: plainHookSecret, events: ['goods.received'] },
  });
  await db.entry.create({
    data: { kind: 'profile', key: profileKey, ownerId: uId, data: { phone: plainUserPhone, gst: plainGstin, address: plainAddress } },
  });

  // Pass 1: encrypts every legacy plaintext row
  const pass1 = await runEncryptionBackfill({ batchSize: 50 });
  assert.ok(pass1.totalUpdated >= 10, `Expected >= 10 updated rows on pass 1, got ${pass1.totalUpdated}`);

  const [u1, s1, c1, a1, o1, b1, w1, sub1, h1, e1] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: uId } }),
    db.sellerProfile.findUniqueOrThrow({ where: { id: sId } }),
    db.crmCustomer.findUniqueOrThrow({ where: { id: cId } }),
    db.customerAddress.findUniqueOrThrow({ where: { id: aId } }),
    db.order.findUniqueOrThrow({ where: { id: oId } }),
    db.warehouseBooking.findUniqueOrThrow({ where: { id: bId } }),
    db.workspace.findUniqueOrThrow({ where: { id: wId } }),
    db.workspaceSubscription.findUniqueOrThrow({ where: { id: subId } }),
    db.workspaceWebhook.findUniqueOrThrow({ where: { id: hId } }),
    db.entry.findUniqueOrThrow({ where: { kind_key: { kind: 'profile', key: profileKey } } }),
  ]);

  assert.ok(isEncrypted(u1.phone) && u1.phoneHash === blindIndex(plainUserPhone, 'phone'));
  assert.ok(isEncrypted(s1.gstin) && isEncrypted(s1.pan) && isEncrypted(s1.registeredAddress));
  assert.equal(s1.gstinHash, blindIndex(plainGstin, 'gstin'));
  assert.equal(s1.panHash, blindIndex(plainPan, 'pan'));
  assert.ok(isEncrypted(c1.email) && isEncrypted(c1.phone) && isEncrypted(c1.whatsapp) && isEncrypted(c1.gst));
  assert.equal(c1.emailHash, blindIndex(plainCrmEmail, 'email'));
  assert.equal(c1.phoneHash, blindIndex(plainCrmPhone, 'phone'));
  assert.ok(isEncrypted(a1.address) && isEncrypted(a1.pincode));
  assert.ok(isEncrypted(o1.customerEmail) && isEncrypted(o1.customerPhone) && isEncrypted(o1.billingGstin));
  assert.ok(isEncrypted(b1.customerName) && isEncrypted(b1.customerEmail) && isEncrypted(b1.customerPhone) && isEncrypted(b1.gstin) && isEncrypted(b1.receivingAddress));
  assert.ok(isEncrypted(w1.gstin) && isEncrypted(w1.billingEmail));
  assert.ok(isEncrypted(sub1.mandateRef));
  assert.ok(isEncrypted(h1.secret));
  assert.ok(isEncrypted((e1.data as Record<string, unknown>).phone));

  // Pass 2: 100% idempotent — totalUpdated === 0 and ciphertexts byte-for-byte identical
  const pass2 = await runEncryptionBackfill({ batchSize: 50 });
  assert.equal(pass2.totalUpdated, 0, 'Second backfill pass must update 0 rows');

  const [u2, s2, c2, h2] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: uId } }),
    db.sellerProfile.findUniqueOrThrow({ where: { id: sId } }),
    db.crmCustomer.findUniqueOrThrow({ where: { id: cId } }),
    db.workspaceWebhook.findUniqueOrThrow({ where: { id: hId } }),
  ]);
  assert.equal(u2.phone, u1.phone, 'User.phone ciphertext must not be double-encrypted');
  assert.equal(s2.pan, s1.pan, 'SellerProfile.pan ciphertext must not be double-encrypted');
  assert.equal(c2.email, c1.email, 'CrmCustomer.email ciphertext must not be double-encrypted');
  assert.equal(h2.secret, h1.secret, 'WorkspaceWebhook.secret ciphertext must not be double-encrypted');

  // Verify every decrypted value matches original plaintext
  assert.equal(decryptUserPhone(u2), plainUserPhone);
  assert.equal(decryptSellerProfile(s2).pan, plainPan);
  assert.equal(decryptCrmCustomer(c2).email, plainCrmEmail);
  assert.equal(decryptCustomerAddress(a1).address, plainAddress);
  assert.equal(decryptOrderPii(o1).billingGstin, plainGstin);
  assert.equal(decryptWarehouseBookingPii(b1).receivingAddress, plainAddress);
  assert.equal(decryptWorkspacePii(w1).billingEmail, plainCrmEmail);
  assert.equal(decryptMandateRef(sub1), plainMandate);
  assert.equal(decryptWebhookSecret(h2), plainHookSecret);
});

// ============================================================================
// (g) Strict Client/Server Boundary Static Guard
// ============================================================================

test('(g) zero "use client" files import lib/crypto, lib/pii, node:crypto, or bcryptjs', () => {
  const roots = [
    join(process.cwd(), 'app'),
    join(process.cwd(), 'frontend'),
    join(process.cwd(), 'ml', 'client'),
  ];
  const forbidden = /(?:from\s+['"]|require\(\s*['"])(?:@backend\/|@ml\/server\/|@\/lib\/crypto|\.\.?\/(?:.*\/)?crypto|@\/lib\/pii|\.\.?\/(?:.*\/)?pii|node:crypto|crypto|bcryptjs)(?:['"\/])/;
  const violations: string[] = [];

  function walk(dir: string) {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        walk(full);
      } else if (/\.(?:ts|tsx|js|jsx)$/.test(entry)) {
        const src = readFileSync(full, 'utf8');
        const trimmed = src.trimStart();
        if (trimmed.startsWith("'use client'") || trimmed.startsWith('"use client"')) {
          if (forbidden.test(src)) {
            violations.push(full);
          }
        }
      }
    }
  }

  for (const r of roots) walk(r);
  assert.deepEqual(violations, [], `Client components must never import server crypto modules: ${violations.join(', ')}`);
});
