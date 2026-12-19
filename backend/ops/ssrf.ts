import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import type { LookupAddress } from 'node:dns';
import { isIP } from 'node:net';
import { Problem } from '@backend/auth/auth';
import { isCloudProduction } from './env';
import { DEFAULT_MAX_UPLOAD_BYTES } from './upload-security';

if (typeof window !== 'undefined') {
  throw new Error('backend/ops/ssrf.ts is strictly server-only and must never be imported in client code.');
}

const ALLOWED_REMOTE_PORTS = new Set(['', '80', '443', '8080', '8443']);

export function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

export function isBlockedIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true;
  const a = (n >>> 24) & 0xff;
  const b = (n >>> 16) & 0xff;
  const c = (n >>> 8) & 0xff;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0.0/24 & TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const kind = isIP(ip);
  if (kind === 4) return isBlockedIpv4(ip);
  if (kind === 6) {
    if (ip === '::' || ip === '::1') return true;
    const v4Mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (v4Mapped) return isBlockedIpv4(v4Mapped[1]);
    const v4MappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
    if (v4MappedHex) {
      const hi = parseInt(v4MappedHex[1], 16);
      const lo = parseInt(v4MappedHex[2], 16);
      return isBlockedIpv4(`${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`);
    }
    const firstHextet = parseInt(ip.split(':')[0] || '0', 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (ip.startsWith('64:ff9b:')) return true; // NAT64
    if (ip.startsWith('100::')) return true; // Discard-only prefix
    return false;
  }
  return true;
}

export function isInternalHostname(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host.endsWith('.lan')
  ) {
    return true;
  }
  return false;
}

export interface SafeResolvedUrl {
  url: URL;
  addresses: Array<{ address: string; family: 4 | 6 }>;
}

export interface AssertSafeUrlOptions {
  allowHttp?: boolean;
  allowUnresolvableTestDomain?: boolean;
  label?: string;
}

/**
 * Validates URL syntax, scheme, port, hostname, literal IPs, and DNS resolution
 * against private, loopback, link-local, and cloud metadata ranges.
 */
export async function assertSafeRemoteUrl(
  rawUrl: string,
  options: AssertSafeUrlOptions = {},
): Promise<SafeResolvedUrl> {
  const label = options.label ?? 'URL';
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Problem(`Enter a valid HTTPS ${label}.`, 400);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Problem(`Enter a valid HTTPS ${label}.`, 400);
  }

  const allowHttp = options.allowHttp === true;
  if (
    (parsed.protocol !== 'https:' && !(allowHttp && parsed.protocol === 'http:')) ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password
  ) {
    throw new Problem(`Only clean HTTPS ${label} targets are allowed for security reasons.`, 400);
  }

  if (!ALLOWED_REMOTE_PORTS.has(parsed.port)) {
    throw new Problem(`This ${label} port is not permitted for security reasons.`, 400);
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isInternalHostname(host)) {
    throw new Problem(`This ${label} cannot target internal or localhost hosts for security reasons.`, 400);
  }

  const literalFamily = isIP(host);
  if (literalFamily) {
    if (isBlockedIp(host)) {
      throw new Problem(`This ${label} cannot target private or metadata IPs for security reasons.`, 400);
    }
    return {
      url: parsed,
      addresses: [{ address: host, family: literalFamily === 6 ? 6 : 4 }],
    };
  }

  let records: LookupAddress[];
  try {
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    if (options.allowUnresolvableTestDomain && !isCloudProduction() && host.endsWith('.invalid')) {
      return { url: parsed, addresses: [] };
    }
    throw new Problem(`Could not resolve host for ${label}.`, 400);
  }

  if (!records.length || records.some((r) => isBlockedIp(r.address))) {
    throw new Problem(`This ${label} cannot target private or metadata hosts for security reasons.`, 400);
  }

  return {
    url: parsed,
    addresses: records.map((r) => ({ address: r.address, family: r.family === 6 ? 6 : 4 })),
  };
}

export interface PinnedHttpResponse {
  status: number;
  ok: boolean;
  isRedirect: boolean;
  location: string | null;
  headers: Record<string, string>;
  body: Buffer;
  finalUrl: string;
}

function sendPinnedHop(
  resolved: SafeResolvedUrl,
  opts: {
    method: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: string;
    timeoutMs: number;
    maxBytes: number;
    label?: string;
  },
): Promise<PinnedHttpResponse> {
  if (!resolved.addresses.length) {
    throw new Problem(`Could not resolve host for ${opts.label ?? 'request'}.`, 400);
  }
  for (const addr of resolved.addresses) {
    if (isBlockedIp(addr.address)) {
      throw new Problem('Blocked resolved network target for security reasons.', 400);
    }
  }
  const pinned = resolved.addresses[0];
  const hostNoBrackets = resolved.url.hostname.replace(/^\[|\]$/g, '');
  const isTls = resolved.url.protocol === 'https:';
  const transport = isTls ? https : http;
  const port = resolved.url.port ? Number(resolved.url.port) : isTls ? 443 : 80;

  return new Promise<PinnedHttpResponse>((resolvePromise, rejectPromise) => {
    let settled = false;
    const finishErr = (err: unknown) => {
      if (settled) return;
      settled = true;
      rejectPromise(err instanceof Error ? err : new Error(String(err)));
    };
    const finishOk = (value: PinnedHttpResponse) => {
      if (settled) return;
      settled = true;
      resolvePromise(value);
    };

    const req = transport.request(
      {
        protocol: resolved.url.protocol,
        hostname: hostNoBrackets,
        port,
        path: `${resolved.url.pathname}${resolved.url.search}`,
        method: opts.method,
        headers: {
          Host: resolved.url.host,
          ...(opts.headers ?? {}),
          ...(opts.body ? { 'Content-Length': String(Buffer.byteLength(opts.body, 'utf8')) } : {}),
        },
        servername: isTls && !isIP(hostNoBrackets) ? hostNoBrackets : undefined,
        lookup: (_hostname, lookupOpts, cb) => {
          if (typeof lookupOpts === 'object' && lookupOpts && (lookupOpts as { all?: boolean }).all) {
            cb(null, resolved.addresses as unknown as LookupAddress[]);
          } else {
            (cb as (err: NodeJS.ErrnoException | null, address: string, family: number) => void)(
              null,
              pinned.address,
              pinned.family,
            );
          }
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const headersOut: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.headers)) {
          if (typeof v === 'string') headersOut[k.toLowerCase()] = v;
          else if (Array.isArray(v)) headersOut[k.toLowerCase()] = v.join(', ');
        }
        const location = typeof headersOut.location === 'string' ? headersOut.location : null;
        if (status >= 300 && status < 400) {
          res.resume();
          finishOk({
            status,
            ok: false,
            isRedirect: true,
            location,
            headers: headersOut,
            body: Buffer.alloc(0),
            finalUrl: resolved.url.toString(),
          });
          return;
        }

        const contentLength = Number(headersOut['content-length'] ?? 0);
        if (Number.isFinite(contentLength) && contentLength > opts.maxBytes) {
          res.destroy();
          finishErr(new Problem('Remote response exceeds maximum allowed size.', 413));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > opts.maxBytes) {
            res.destroy();
            finishErr(new Problem('Remote response exceeds maximum allowed size.', 413));
            return;
          }
          chunks.push(chunk);
        });
        res.on('error', (err) => finishErr(err));
        res.on('end', () => {
          finishOk({
            status,
            ok: status >= 200 && status < 300,
            isRedirect: false,
            location,
            headers: headersOut,
            body: Buffer.concat(chunks),
            finalUrl: resolved.url.toString(),
          });
        });
      },
    );

    req.setTimeout(opts.timeoutMs, () => {
      req.destroy(new Problem('Remote request timed out.', 408));
    });
    req.on('error', (err) => finishErr(err));
    if (opts.body) req.write(opts.body, 'utf8');
    req.end();
  });
}

/**
 * Performs an SSRF-safe HTTP(S) request with pinned DNS resolution (eliminating DNS rebinding TOCTOU)
 * and re-validation on every hop if redirects are explicitly allowed (`maxRedirects > 0`).
 */
export async function safeRemoteRequest(
  rawUrl: string,
  options: {
    method: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    allowHttp?: boolean;
    label?: string;
  },
): Promise<PinnedHttpResponse> {
  const maxRedirects = options.maxRedirects ?? 0;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_UPLOAD_BYTES;
  const timeoutMs = options.timeoutMs ?? 8000;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const resolved = await assertSafeRemoteUrl(currentUrl, {
      allowHttp: options.allowHttp,
      allowUnresolvableTestDomain: false,
      label: options.label,
    });
    const res = await sendPinnedHop(resolved, {
      method: options.method,
      headers: options.headers,
      body: options.body,
      timeoutMs,
      maxBytes,
      label: options.label,
    });
    if (res.isRedirect) {
      if (hop >= maxRedirects) {
        return res;
      }
      if (!res.location) {
        throw new Problem('Remote redirect response missing target location.', 400);
      }
      currentUrl = new URL(res.location, resolved.url).toString();
      continue;
    }
    return res;
  }

  throw new Problem('Too many redirects from remote host.', 400);
}
