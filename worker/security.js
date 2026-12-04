const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata'
]);

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isBlockedIpv6(host) {
  const clean = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!clean.includes(':')) return false;
  if (clean === '::' || clean === '::1') return true;
  if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA
  if (clean.startsWith('fe80:')) return true; // Link-local
  if (clean.startsWith('::ffff:')) {
    const mapped = clean.slice('::ffff:'.length);
    if (isPrivateIpv4(mapped)) return true;
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      if (isPrivateIpv4(ipv4)) return true;
    }
  }
  return false;
}

/**
 * Validate that a URL is a public http(s) endpoint on port 80/443 (SSRF guard).
 * @param {string} rawUrl
 * @returns {URL}
 */
export function validatePublicUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Invalid URL.');
  }

  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Blocked URL protocol: only http and https are allowed.');
  }
  if (u.username || u.password) {
    throw new Error('Blocked URL credentials.');
  }
  if (u.port && u.port !== '80' && u.port !== '443') {
    throw new Error('Blocked URL port: only 80 and 443 are allowed.');
  }

  const host = u.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isPrivateIpv4(host) ||
    isBlockedIpv6(host)
  ) {
    throw new Error(`Blocked private or internal host: ${host}`);
  }

  return u;
}

/**
 * Constant-time Bearer token verification using SHA-256 + XOR.
 * @param {string|null} authHeader
 * @param {string} expectedToken
 * @returns {Promise<boolean>}
 */
export async function verifyBearerToken(authHeader, expectedToken) {
  if (!authHeader || !expectedToken) return false;
  const match = /^Bearer\s+(.+)$/i.exec(String(authHeader).trim());
  if (!match) return false;

  const enc = new TextEncoder();
  const [aBuf, bBuf] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(match[1].trim())),
    crypto.subtle.digest('SHA-256', enc.encode(String(expectedToken).trim()))
  ]);

  const a = new Uint8Array(aBuf);
  const b = new Uint8Array(bBuf);
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Bounded per-IP fixed-window rate limiter.
 */
export function createRateLimiter({ maxRequests = 30, windowMs = 60_000, nowFn = Date.now } = {}) {
  const buckets = new Map();

  return {
    check(ip) {
      const now = nowFn();
      if (buckets.size > 1000) {
        for (const [k, v] of buckets.entries()) {
          if (now >= v.resetAt) buckets.delete(k);
        }
      }
      const key = ip || 'unknown';
      const entry = buckets.get(key);
      if (!entry || now >= entry.resetAt) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return true;
      }
      if (entry.count >= maxRequests) {
        return false;
      }
      entry.count += 1;
      return true;
    }
  };
}

export function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400'
  };
}
