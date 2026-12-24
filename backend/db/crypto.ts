import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { compare as bcryptCompare } from 'bcryptjs';
import { isCloudProduction } from '@backend/ops/env';
import { logger } from '@backend/ops/logger';

if (typeof window !== 'undefined') {
  throw new Error('backend/db/crypto.ts is strictly server-only and must never be imported in client code.');
}

const DEV_MASTER_KEY_SEED = 'zyntek-local-dev-only-master-key-do-not-use-in-prod-2026';
const DEV_PEPPER_SEED = 'zyntek-local-dev-only-pepper-secret-do-not-use-in-prod-2026';
const ENVELOPE_REGEX = /^enc:(v[a-z0-9_-]{1,15}):([A-Za-z0-9_-]{16}):([A-Za-z0-9_-]{22}):([A-Za-z0-9_-]*)$/;
const VERSION_REGEX = /^v[a-z0-9_-]{1,15}$/;

export const SCRYPT_N = 16384;
export const SCRYPT_R = 8;
export const SCRYPT_P = 1;
export const SCRYPT_KEYLEN = 64;
export const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const SCRYPT_PREFIX = 'scrypt-v1$';

export class CryptoConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CryptoConfigError';
  }
}

export class CryptoTamperError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CryptoTamperError';
  }
}

interface CryptoKeyRing {
  fingerprint: string;
  activeVersion: string;
  encKeys: Map<string, Buffer>;
  blindIndexKey: Buffer;
  previousBlindIndexKeys: Buffer[];
  pepperActive: Buffer;
  previousPeppers: Buffer[];
  usingDevFallback: boolean;
}

let cachedRing: CryptoKeyRing | null = null;
let warnedDevFallback = false;

function isStrictProductionMode(): boolean {
  return isCloudProduction() || (process.env.NODE_ENV === 'production' && process.env.ZYNTEK_STRICT_PROD_SECRETS === '1');
}

function hkdf32(ikm: Buffer, salt: string, info: string): Buffer {
  return Buffer.from(hkdfSync('sha256', ikm, Buffer.from(salt, 'utf8'), Buffer.from(info, 'utf8'), 32));
}

function parseMasterKeyMaterial(raw: string, label: string): Buffer {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new CryptoConfigError(`${label} is empty.`);
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  if (/^[A-Za-z0-9+/_-]{43,44}={0,2}$/.test(trimmed)) {
    const standard = trimmed.replaceAll('-', '+').replaceAll('_', '/');
    const padded = standard + '='.repeat((4 - (standard.length % 4)) % 4);
    const buf = Buffer.from(padded, 'base64');
    if (buf.length === 32) {
      return buf;
    }
  }
  throw new CryptoConfigError(
    `${label} must be a 32-byte key encoded as 64 hex characters or 44-char base64.`,
  );
}

function parsePepperMaterial(raw: string, label: string, strict: boolean): Buffer {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new CryptoConfigError(`${label} is empty.`);
  }
  if (/^[0-9a-fA-F]{64,}$/.test(trimmed) && trimmed.length % 2 === 0) {
    return Buffer.from(trimmed, 'hex');
  }
  const bytes = Buffer.from(trimmed, 'utf8');
  if (strict && bytes.length < 32) {
    throw new CryptoConfigError(`${label} must be at least 32 bytes in production.`);
  }
  return bytes;
}

function parsePreviousKeys(raw: string | undefined, activeVersion: string): Array<{ version: string; master: Buffer }> {
  if (!raw?.trim()) return [];
  const entries = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const out: Array<{ version: string; master: Buffer }> = [];
  entries.forEach((entry, idx) => {
    const colon = entry.indexOf(':');
    let version: string;
    let keyStr: string;
    if (colon > 0 && VERSION_REGEX.test(entry.slice(0, colon).trim())) {
      version = entry.slice(0, colon).trim();
      keyStr = entry.slice(colon + 1).trim();
    } else {
      version = idx === 0 ? (activeVersion === 'v1' ? 'v0' : 'v1') : `vprev${idx}`;
      keyStr = entry;
    }
    const master = parseMasterKeyMaterial(keyStr, `APP_ENCRYPTION_KEYS_PREVIOUS[${version}]`);
    out.push({ version, master });
  });
  return out;
}

function parsePreviousPeppers(raw: string | undefined, strict: boolean): Buffer[] {
  if (!raw?.trim()) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((item, idx) => parsePepperMaterial(item, `APP_PEPPER_SECRETS_PREVIOUS[${idx}]`, strict));
}

function envFingerprint(): string {
  return [
    process.env.NODE_ENV ?? '',
    process.env.RENDER ?? '',
    process.env.VERCEL ?? '',
    process.env.FLY_APP_NAME ?? '',
    process.env.RAILWAY_ENVIRONMENT ?? '',
    process.env.APP_URL ?? '',
    process.env.NEXT_PUBLIC_SITE_URL ?? '',
    process.env.ZYNTEK_FORCE_LOCAL_DEV ?? '',
    process.env.ZYNTEK_STRICT_PROD_SECRETS ?? '',
    process.env.APP_ENCRYPTION_KEY ?? '',
    process.env.APP_ENCRYPTION_KEY_VERSION ?? '',
    process.env.APP_ENCRYPTION_KEYS_PREVIOUS ?? '',
    process.env.APP_PEPPER_SECRET ?? '',
    process.env.APP_PEPPER_SECRETS_PREVIOUS ?? '',
  ].join('\u0000');
}

function loadKeyRing(): CryptoKeyRing {
  const fp = envFingerprint();
  if (cachedRing && cachedRing.fingerprint === fp) {
    return cachedRing;
  }

  const strict = isStrictProductionMode();
  const rawEncKey = process.env.APP_ENCRYPTION_KEY?.trim() ?? '';
  const rawPepper = process.env.APP_PEPPER_SECRET?.trim() ?? '';
  const rawVersion = (process.env.APP_ENCRYPTION_KEY_VERSION?.trim() || 'v1').toLowerCase();

  if (!VERSION_REGEX.test(rawVersion)) {
    throw new CryptoConfigError(`Invalid APP_ENCRYPTION_KEY_VERSION "${rawVersion}". Expected format like "v1".`);
  }

  let masterBytes: Buffer;
  let pepperBytes: Buffer;
  let usingDevFallback = false;

  if (strict) {
    if (!rawEncKey) {
      throw new CryptoConfigError('APP_ENCRYPTION_KEY is required in production and must be a 32-byte hex or base64 key.');
    }
    if (!rawPepper) {
      throw new CryptoConfigError('APP_PEPPER_SECRET is required in production and must be at least 32 bytes.');
    }
    if (rawEncKey === DEV_MASTER_KEY_SEED || rawPepper === DEV_PEPPER_SEED) {
      throw new CryptoConfigError('Production secrets must never use local development fallback values.');
    }
    masterBytes = parseMasterKeyMaterial(rawEncKey, 'APP_ENCRYPTION_KEY');
    pepperBytes = parsePepperMaterial(rawPepper, 'APP_PEPPER_SECRET', true);
  } else {
    if (rawEncKey) {
      masterBytes = parseMasterKeyMaterial(rawEncKey, 'APP_ENCRYPTION_KEY');
    } else {
      usingDevFallback = true;
      masterBytes = createHash('sha256').update(DEV_MASTER_KEY_SEED).digest();
    }
    if (rawPepper) {
      pepperBytes = parsePepperMaterial(rawPepper, 'APP_PEPPER_SECRET', false);
    } else {
      usingDevFallback = true;
      pepperBytes = rawEncKey
        ? hkdf32(masterBytes, 'zyntek-dev-pepper-derive', 'pepper-fallback-v1')
        : createHash('sha256').update(DEV_PEPPER_SEED).digest();
    }
  }

  if (usingDevFallback && !warnedDevFallback && process.env.NODE_ENV !== 'test') {
    warnedDevFallback = true;
    logger.warn('crypto.dev_fallback_active', {
      message: 'APP_ENCRYPTION_KEY or APP_PEPPER_SECRET not configured; using deterministic local-dev fallback keys.',
    });
  }

  const encKeys = new Map<string, Buffer>();
  encKeys.set(rawVersion, hkdf32(masterBytes, `zyntek-enc-${rawVersion}`, 'aes-256-gcm-v1'));

  const blindIndexKey = hkdf32(masterBytes, 'zyntek-bidx-v1', 'hmac-sha256-blind-index');
  const previousBlindIndexKeys: Buffer[] = [];

  for (const prev of parsePreviousKeys(process.env.APP_ENCRYPTION_KEYS_PREVIOUS, rawVersion)) {
    if (!encKeys.has(prev.version)) {
      encKeys.set(prev.version, hkdf32(prev.master, `zyntek-enc-${prev.version}`, 'aes-256-gcm-v1'));
    }
    previousBlindIndexKeys.push(hkdf32(prev.master, 'zyntek-bidx-v1', 'hmac-sha256-blind-index'));
  }

  const previousPeppers = parsePreviousPeppers(process.env.APP_PEPPER_SECRETS_PREVIOUS, strict);

  cachedRing = {
    fingerprint: fp,
    activeVersion: rawVersion,
    encKeys,
    blindIndexKey,
    previousBlindIndexKeys,
    pepperActive: pepperBytes,
    previousPeppers,
    usingDevFallback,
  };
  return cachedRing;
}

export function assertCryptoReady(): void {
  loadKeyRing();
}

export function getActiveEncryptionVersion(): string {
  return loadKeyRing().activeVersion;
}

export function resetCryptoCacheForTests(): void {
  if (isCloudProduction()) return;
  cachedRing = null;
}

// ============================================================================
// Constant-Time Equality & Legacy SHA-256
// ============================================================================

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) {
    // Compare SHA-256 digests so mismatched lengths still take constant work, then return false
    const dl = createHash('sha256').update(left).digest();
    const dr = createHash('sha256').update(right).digest();
    timingSafeEqual(dl, dr);
    return false;
  }
  return timingSafeEqual(left, right);
}

export function legacySha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

// ============================================================================
// AES-256-GCM Authenticated Encryption at Rest
// ============================================================================

export function isEncrypted(value: unknown): boolean {
  return typeof value === 'string' && ENVELOPE_REGEX.test(value);
}

export function getCiphertextVersion(value: string | null | undefined): string | null {
  if (!value || typeof value !== 'string') return null;
  const match = ENVELOPE_REGEX.exec(value);
  return match ? match[1] : null;
}

export function encryptField(
  plaintext: string | null | undefined,
  options?: { aad?: string; forceReencrypt?: boolean },
): string | null {
  if (plaintext === null || plaintext === undefined) return null;
  if (plaintext === '') return '';

  const ring = loadKeyRing();
  if (isEncrypted(plaintext)) {
    const existingVer = getCiphertextVersion(plaintext);
    if (existingVer === ring.activeVersion && !options?.forceReencrypt) {
      return plaintext;
    }
    const decrypted = decryptField(plaintext, { aad: options?.aad });
    if (decrypted === null || decrypted === '') return decrypted;
    return encryptRawString(decrypted, ring, options?.aad);
  }

  return encryptRawString(plaintext, ring, options?.aad);
}

function encryptRawString(plaintext: string, ring: CryptoKeyRing, aad?: string): string {
  const key = ring.encKeys.get(ring.activeVersion);
  if (!key) {
    throw new CryptoConfigError(`Active encryption key version "${ring.activeVersion}" not loaded.`);
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  if (aad) {
    cipher.setAAD(Buffer.from(aad, 'utf8'));
  }
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:${ring.activeVersion}:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptField(
  value: string | null | undefined,
  options?: { aad?: string },
): string | null {
  if (value === null || value === undefined) return null;
  if (value === '') return '';
  if (!value.startsWith('enc:')) {
    // Zero-downtime graceful read of legacy plaintext during migration/backfill
    return value;
  }

  const match = ENVELOPE_REGEX.exec(value);
  if (!match) {
    throw new CryptoTamperError('Malformed encrypted field envelope.');
  }
  const [, version, ivB64, tagB64, ctB64] = match;
  const ring = loadKeyRing();
  const key = ring.encKeys.get(version);
  if (!key) {
    throw new CryptoTamperError(`Unknown encryption key version "${version}". Configure APP_ENCRYPTION_KEYS_PREVIOUS if rotating keys.`);
  }

  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(ctB64, 'base64url');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new CryptoTamperError('Invalid AES-256-GCM IV or authentication tag length.');
  }

  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    if (options?.aad) {
      decipher.setAAD(Buffer.from(options.aad, 'utf8'));
    }
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new CryptoTamperError('Authenticated decryption failed: ciphertext, auth tag, IV, or AAD mismatch.');
  }
}

export function isEncryptedJsonEnvelope(value: unknown): value is { _enc: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { _enc?: unknown })._enc === 'string' &&
    isEncrypted((value as { _enc: string })._enc)
  );
}

export function encryptJsonField<T>(
  value: T | null | undefined,
  options?: { aad?: string; forceReencrypt?: boolean },
): { _enc: string } | null {
  if (value === null || value === undefined) return null;
  if (isEncryptedJsonEnvelope(value)) {
    const re = encryptField(value._enc, options);
    return re ? { _enc: re } : null;
  }
  const serialized = JSON.stringify(value);
  const enc = encryptField(serialized, options);
  return enc ? { _enc: enc } : null;
}

export function decryptJsonField<T = unknown>(
  value: unknown,
  options?: { aad?: string },
): T | null {
  if (value === null || value === undefined) return null;
  if (isEncryptedJsonEnvelope(value)) {
    const raw = decryptField(value._enc, options);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      throw new CryptoTamperError('Decrypted JSON payload is corrupted.');
    }
  }
  // Legacy unencrypted JSON object
  return value as T;
}

// ============================================================================
// Deterministic Blind Indexing (HMAC-SHA256)
// ============================================================================

export type BlindIndexPurpose = 'email' | 'phone' | 'gstin' | 'pan';

export function normalizeForBlindIndex(value: string, purpose: BlindIndexPurpose): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  switch (purpose) {
    case 'email':
      return trimmed.toLowerCase();
    case 'gstin':
    case 'pan':
      return trimmed.toUpperCase().replace(/\s+/g, '');
    case 'phone': {
      const cleaned = trimmed.replace(/[\s\-().]/g, '');
      const digits = cleaned.replace(/\D/g, '');
      if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
      if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
        return `+91${digits.slice(1)}`;
      }
      if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
        return `+91${digits.slice(2)}`;
      }
      if (cleaned.startsWith('+') && digits.length >= 10 && digits.length <= 15 && !digits.startsWith('0')) {
        return `+${digits}`;
      }
      // Preserve synthetic placeholders (e.g. pending-<userId>) uniquely without collisions
      return cleaned.toLowerCase();
    }
  }
}

export function blindIndex(
  value: string | null | undefined,
  purpose: BlindIndexPurpose,
): string | null {
  if (!value || typeof value !== 'string') return null;
  const plain = value.startsWith('enc:') ? decryptField(value) : value;
  if (!plain) return null;
  const normalized = normalizeForBlindIndex(plain, purpose);
  if (!normalized) return null;
  const ring = loadKeyRing();
  return createHmac('sha256', ring.blindIndexKey).update(`${purpose}:${normalized}`, 'utf8').digest('hex');
}

export function blindIndexCandidates(
  value: string | null | undefined,
  purpose: BlindIndexPurpose,
): string[] {
  if (!value || typeof value !== 'string') return [];
  const normalized = normalizeForBlindIndex(value, purpose);
  if (!normalized) return [];
  const ring = loadKeyRing();
  const payload = `${purpose}:${normalized}`;
  const hashes = new Set<string>([
    createHmac('sha256', ring.blindIndexKey).update(payload, 'utf8').digest('hex'),
  ]);
  for (const prevKey of ring.previousBlindIndexKeys) {
    hashes.add(createHmac('sha256', prevKey).update(payload, 'utf8').digest('hex'));
  }
  return [...hashes];
}

// ============================================================================
// Memory-Hard Peppered Password Hashing (scrypt-v1) + Zero-Lockout Legacy Bcrypt
// ============================================================================

function scryptAsync(password: Buffer, salt: Buffer, keylen: number, options: { N: number; r: number; p: number; maxmem: number }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

function pepperPassword(password: string, pepperSecret: Buffer): Buffer {
  const pwdKey = hkdf32(pepperSecret, 'zyntek-pepper-v1', 'password-pepper-v1');
  return createHmac('sha256', pwdKey).update(password, 'utf8').digest();
}

export async function hashPassword(password: string): Promise<string> {
  const ring = loadKeyRing();
  const salt = randomBytes(16);
  const peppered = pepperPassword(password, ring.pepperActive);
  const dk = await scryptAsync(peppered, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `${SCRYPT_PREFIX}N=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}$${salt.toString('base64url')}$${dk.toString('base64url')}`;
}

export interface PasswordVerifyResult {
  valid: boolean;
  needsRehash: boolean;
}

const DUMMY_SALT = Buffer.from('zyntek-dummy-s16');
const DUMMY_PEPPER = Buffer.from('zyntek-dummy-pepper-for-constant-time-auth');

async function dummyScryptWork(password: string): Promise<void> {
  const input = createHmac('sha256', DUMMY_PEPPER).update(password, 'utf8').digest();
  await scryptAsync(input, DUMMY_SALT, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<PasswordVerifyResult> {
  if (!storedHash || typeof storedHash !== 'string') {
    await dummyScryptWork(password);
    return { valid: false, needsRehash: false };
  }

  // Legacy bcryptjs ($2a$ / $2b$ / $2y$) transparent verification + upgrade signal
  if (/^\$2[aby]\$\d{2}\$/.test(storedHash)) {
    const valid = await bcryptCompare(password, storedHash);
    return { valid, needsRehash: valid };
  }

  if (!storedHash.startsWith(SCRYPT_PREFIX)) {
    await dummyScryptWork(password);
    return { valid: false, needsRehash: false };
  }

  const parts = storedHash.split('$');
  if (parts.length !== 4) {
    await dummyScryptWork(password);
    return { valid: false, needsRehash: false };
  }

  const paramMatch = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(parts[1]);
  if (!paramMatch) {
    await dummyScryptWork(password);
    return { valid: false, needsRehash: false };
  }
  const N = Number(paramMatch[1]);
  const r = Number(paramMatch[2]);
  const p = Number(paramMatch[3]);
  if (!Number.isInteger(N) || N < 1024 || N > 131072 || r < 1 || r > 32 || p < 1 || p > 8) {
    await dummyScryptWork(password);
    return { valid: false, needsRehash: false };
  }

  const salt = Buffer.from(parts[2], 'base64url');
  const expected = Buffer.from(parts[3], 'base64url');
  if (salt.length < 8 || expected.length < 32) {
    await dummyScryptWork(password);
    return { valid: false, needsRehash: false };
  }

  const ring = loadKeyRing();
  const peppersToTry: Array<{ secret: Buffer; isCurrent: boolean }> = [
    { secret: ring.pepperActive, isCurrent: true },
    ...ring.previousPeppers.map((secret) => ({ secret, isCurrent: false })),
  ];

  for (const candidate of peppersToTry) {
    const peppered = pepperPassword(password, candidate.secret);
    const derived = await scryptAsync(peppered, salt, expected.length, {
      N,
      r,
      p,
      maxmem: SCRYPT_MAXMEM,
    });
    if (derived.length === expected.length && timingSafeEqual(derived, expected)) {
      const outdatedParams = N < SCRYPT_N || r < SCRYPT_R || p < SCRYPT_P;
      return { valid: true, needsRehash: !candidate.isCurrent || outdatedParams };
    }
  }

  return { valid: false, needsRehash: false };
}

// ============================================================================
// Keyed HMAC-SHA256 Token Hashing & Domain-Separated Signing Secrets
// ============================================================================

function domainKey(domain: string, pepper?: Buffer): Buffer {
  const ring = loadKeyRing();
  return hkdf32(pepper ?? ring.pepperActive, 'zyntek-pepper-v1', domain);
}

export function hashSessionToken(rawToken: string): string {
  const hex = createHmac('sha256', domainKey('session-token-v1')).update(rawToken, 'utf8').digest('hex');
  return `hmac-v1:${hex}`;
}

export function sessionTokenHashCandidates(rawToken: string): string[] {
  const ring = loadKeyRing();
  const out = new Set<string>([hashSessionToken(rawToken)]);
  for (const prev of ring.previousPeppers) {
    out.add(`hmac-v1:${createHmac('sha256', domainKey('session-token-v1', prev)).update(rawToken, 'utf8').digest('hex')}`);
  }
  // Zero-downtime fallback for pre-upgrade unkeyed SHA-256 session rows
  out.add(legacySha256(rawToken));
  return [...out];
}

export function hashAuthToken(purpose: string, material: string): string {
  const hex = createHmac('sha256', domainKey('auth-token-v1'))
    .update(`${purpose}:${material}`, 'utf8')
    .digest('hex');
  return `hmac-v1:${hex}`;
}

export function authTokenHashCandidates(purpose: string, material: string, legacyInput?: string): string[] {
  const ring = loadKeyRing();
  const out = new Set<string>([hashAuthToken(purpose, material)]);
  for (const prev of ring.previousPeppers) {
    out.add(
      `hmac-v1:${createHmac('sha256', domainKey('auth-token-v1', prev))
        .update(`${purpose}:${material}`, 'utf8')
        .digest('hex')}`,
    );
  }
  if (legacyInput !== undefined) {
    out.add(legacySha256(legacyInput));
  }
  return [...out];
}

export function hashWorkspaceApiKey(rawKey: string): string {
  const hex = createHmac('sha256', domainKey('workspace-apikey-v1')).update(rawKey, 'utf8').digest('hex');
  return `hmac-v1:${hex}`;
}

export function workspaceApiKeyCandidates(rawKey: string): string[] {
  const ring = loadKeyRing();
  const out = new Set<string>([hashWorkspaceApiKey(rawKey)]);
  for (const prev of ring.previousPeppers) {
    out.add(`hmac-v1:${createHmac('sha256', domainKey('workspace-apikey-v1', prev)).update(rawKey, 'utf8').digest('hex')}`);
  }
  out.add(legacySha256(rawKey));
  return [...out];
}

export function hashWorkspaceInviteToken(rawToken: string): string {
  const hex = createHmac('sha256', domainKey('workspace-invite-v1')).update(rawToken, 'utf8').digest('hex');
  return `hmac-v1:${hex}`;
}

export function workspaceInviteTokenCandidates(rawToken: string): string[] {
  const ring = loadKeyRing();
  const out = new Set<string>([hashWorkspaceInviteToken(rawToken)]);
  for (const prev of ring.previousPeppers) {
    out.add(`hmac-v1:${createHmac('sha256', domainKey('workspace-invite-v1', prev)).update(rawToken, 'utf8').digest('hex')}`);
  }
  out.add(legacySha256(rawToken));
  return [...out];
}

export function hashRateLimitKey(rawKey: string): string {
  return createHmac('sha256', domainKey('ratelimit-key-v1')).update(rawKey, 'utf8').digest('hex');
}

export function getOAuthStateSecret(): Buffer {
  return domainKey('oauth-state-v1');
}

export function getPublicTrackSecret(): Buffer {
  return domainKey('public-track-v1');
}

export function getCrmChallengeSecret(): Buffer {
  return domainKey('crm-challenge-v1');
}

export function getGatePassDevFallbackSecret(): Buffer {
  return domainKey('gate-pass-dev-v1');
}

export function getEmployeeBadgeSecret(): string | Buffer {
  const configured = process.env.EMPLOYEE_BADGE_SECRET?.trim();
  if (configured) return configured;
  return domainKey('employee-badge-v1');
}
