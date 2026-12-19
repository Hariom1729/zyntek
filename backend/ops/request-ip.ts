import { isIP } from 'node:net';
import { isCloudProduction, isLoopbackUrl } from './env';
import { ipv4ToInt } from './ssrf';

if (typeof window !== 'undefined') {
  throw new Error('backend/ops/request-ip.ts is strictly server-only and must never be imported in client code.');
}

function isPrivateProxyHop(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const kind = isIP(ip);
  if (kind === 4) {
    const n = ipv4ToInt(ip);
    if (n === null) return true;
    const a = (n >>> 24) & 0xff;
    const b = (n >>> 16) & 0xff;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return a >= 224;
  }
  if (kind === 6) {
    if (ip === '::' || ip === '::1') return true;
    const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (v4) return isPrivateProxyHop(v4[1]);
    const first = parseInt(ip.split(':')[0] || '0', 16);
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
  }
  return true;
}

/**
 * Validates and normalizes an IPv4 or IPv6 literal token (stripping optional brackets or IPv4 :port).
 */
export function parseValidIpToken(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  let candidate = raw.trim();
  if (!candidate || candidate.length > 64) return null;

  if (candidate.startsWith('[')) {
    const closeIdx = candidate.indexOf(']');
    if (closeIdx === -1) return null;
    candidate = candidate.slice(1, closeIdx);
  } else {
    // Strip trailing `:port` on IPv4 literals such as `203.0.113.5:41234`
    const ipv4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/.exec(candidate);
    if (ipv4WithPort) candidate = ipv4WithPort[1];
  }

  const kind = isIP(candidate);
  if (kind !== 4 && kind !== 6) return null;
  return candidate;
}

export interface ResolveClientIpOptions {
  /** Override whether proxy forwarding headers should be consulted. */
  trustProxy?: boolean;
  /** Override cloud-production flag for isolated unit testing. */
  cloudProd?: boolean;
}

/**
 * Extracts a validated client IP without trusting caller-spoofed `x-real-ip` overrides
 * or leftmost client-controlled `x-forwarded-for` hops.
 */
export function resolveClientIp(req: Request, options: ResolveClientIpOptions = {}): string {
  const cloudProd = options.cloudProd ?? isCloudProduction();
  const defaultTrustProxy =
    cloudProd ||
    process.env.TRUST_PROXY === '1' ||
    (!cloudProd && isLoopbackUrl(req.url));
  const trustProxy = options.trustProxy ?? defaultTrustProxy;

  if (!trustProxy) {
    return 'direct';
  }

  // Only honor cf-connecting-ip when Cloudflare's edge marker (cf-ray) is present
  if (req.headers.has('cf-ray')) {
    const cfIp = parseValidIpToken(req.headers.get('cf-connecting-ip'));
    if (cfIp) return cfIp;
  }

  // Reverse proxies append the connecting peer at the RIGHT end of x-forwarded-for.
  // Walk right-to-left skipping internal/private proxy hops to defeat caller leftmost spoofing.
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const hops = xff
      .split(',')
      .map((part) => parseValidIpToken(part))
      .filter((v): v is string => Boolean(v));
    if (hops.length > 0) {
      for (let i = hops.length - 1; i >= 0; i--) {
        if (!isPrivateProxyHop(hops[i])) {
          return hops[i];
        }
      }
      return hops[hops.length - 1];
    }
  }

  // Only consult x-real-ip as a final fallback when x-forwarded-for was absent (never override XFF)
  const realIp = parseValidIpToken(req.headers.get('x-real-ip'));
  if (realIp) return realIp;

  return 'local';
}

export function getClientIp(req: Request): string {
  return resolveClientIp(req);
}
