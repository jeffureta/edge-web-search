import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  verifyBearerToken,
  validatePublicUrl,
  createRateLimiter,
  corsHeaders
} from '../../worker/security.js';

describe('verifyBearerToken', () => {
  it('accepts matching Bearer token', async () => {
    assert.equal(await verifyBearerToken('Bearer super-secret', 'super-secret'), true);
  });

  it('rejects missing, malformed, or wrong tokens', async () => {
    assert.equal(await verifyBearerToken('', 'super-secret'), false);
    assert.equal(await verifyBearerToken('Basic super-secret', 'super-secret'), false);
    assert.equal(await verifyBearerToken('Bearer wrong', 'super-secret'), false);
    assert.equal(await verifyBearerToken('Bearer super-secret', ''), false);
  });
});

describe('validatePublicUrl', () => {
  it('allows public https and http URLs on standard ports', () => {
    assert.equal(validatePublicUrl('https://example.com/news').href, 'https://example.com/news');
    assert.equal(validatePublicUrl('http://nodejs.org:80/').href, 'http://nodejs.org/');
  });

  it('blocks localhost, private IPv4, link-local, CGNAT, and IPv6 loopback/ULA', () => {
    const blocked = [
      'http://localhost/admin',
      'http://127.0.0.1:8080/',
      'http://10.0.0.1/secret',
      'http://172.16.5.4/',
      'http://192.168.1.1/',
      'http://169.254.169.254/latest/meta-data/',
      'http://100.64.0.1/',
      'http://[::1]/',
      'http://[fc00::1]/',
      'http://[fe80::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://user:pass@example.com/',
      'https://example.com:8443/internal',
      'file:///etc/passwd',
      'ftp://example.com/file'
    ];
    for (const url of blocked) {
      assert.throws(() => validatePublicUrl(url), /blocked|invalid|protocol|port|credentials/i, `Expected ${url} to be blocked`);
    }
  });
});

describe('createRateLimiter', () => {
  it('allows up to maxRequests per window and blocks excess', () => {
    let now = 1000;
    const limiter = createRateLimiter({ maxRequests: 2, windowMs: 10_000, nowFn: () => now });
    assert.equal(limiter.check('1.2.3.4'), true);
    assert.equal(limiter.check('1.2.3.4'), true);
    assert.equal(limiter.check('1.2.3.4'), false);
    now += 11_000;
    assert.equal(limiter.check('1.2.3.4'), true);
  });
});

describe('corsHeaders', () => {
  it('includes wildcard origin for WKWebView compatibility', () => {
    const h = corsHeaders();
    assert.equal(h['Access-Control-Allow-Origin'], '*');
  });
});
