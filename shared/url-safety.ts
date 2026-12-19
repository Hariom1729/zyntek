/**
 * Isomorphic URL, internal-redirect, and display-masking safety helpers.
 * Zero Node/DOM/React dependencies so both shared schemas and client UI can reuse it.
 */

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const DANGEROUS_SCHEME_RE = /(?:^|\/)(?:javascript|data|vbscript|file):/i;

/**
 * Validates strictly site-relative paths (`/foo/bar?x=1`), rejecting protocol-relative
 * `//evil.com`, backslashes (`/\evil.com`), control bytes, and embedded dangerous schemes.
 */
export function isSafeInternalPath(raw?: string | null): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return false;
  if (!/^\/(?!\/)[^\\\s]*$/.test(trimmed)) return false;
  if (DANGEROUS_SCHEME_RE.test(trimmed)) return false;
  return true;
}

/**
 * Sanitizes redirect destinations (e.g. login/OAuth `returnTo`) strictly to safe local paths.
 */
export function safeInternalRedirect(raw?: string | null, fallback = '/'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!isSafeInternalPath(trimmed)) return fallback;
  return trimmed;
}

export interface SafeHrefOptions {
  allowHttp?: boolean;
  allowMailTel?: boolean;
}

/**
 * Checks whether a navigation link is a safe internal path or clean https/http/mailto/tel URL.
 * Rejects `javascript:`, `data:`, `vbscript:`, credentialed URLs, `//evil.com`, and `/\evil.com`.
 */
export function isSafeNavigationHref(
  raw?: string | null,
  options: SafeHrefOptions = {},
): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    return isSafeInternalPath(trimmed);
  }
  if (trimmed.includes('\\')) return false;

  const allowHttp = options.allowHttp !== false;
  const allowMailTel = options.allowMailTel !== false;

  if (allowMailTel && /^mailto:[^/\s?]+@[^/\s]+\.[^/\s]+(?:\?[^#\s]*)?$/i.test(trimmed)) {
    return !DANGEROUS_SCHEME_RE.test(trimmed);
  }
  if (allowMailTel && /^tel:\+?[0-9().\-\s]{5,24}$/i.test(trimmed)) {
    return true;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;
  if (parsed.protocol === 'https:') return Boolean(parsed.hostname);
  if (allowHttp && parsed.protocol === 'http:') return Boolean(parsed.hostname);
  return false;
}

/**
 * Wraps untrusted or stored href values cleanly in UI `<a href>` attributes.
 */
export function safeNavigationHref(
  raw?: string | null,
  fallback = '#',
  options: SafeHrefOptions = {},
): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return isSafeNavigationHref(trimmed, options) ? trimmed : fallback;
}

/**
 * Validates strictly internal image paths (`/images/...`) or clean HTTPS/HTTP URLs.
 */
export function isSafeMediaSource(raw?: string | null, allowHttp = true): boolean {
  return isSafeNavigationHref(raw, { allowHttp, allowMailTel: false });
}

/**
 * Masks an Indian 10-character PAN for UI / RSC transport (`AAACN1234F` -> `XXXXXX234F`).
 */
export function maskPan(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toUpperCase();
  if (!clean) return null;
  if (clean.length <= 4) return 'X'.repeat(clean.length);
  return 'X'.repeat(clean.length - 4) + clean.slice(-4);
}
