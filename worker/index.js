import { parseSkillInput } from '../shared/contract.js';
import { corsHeaders, createRateLimiter, verifyBearerToken } from './security.js';
import { executeSearch } from './orchestrator.js';

const rateLimiter = createRateLimiter({ maxRequests: 30, windowMs: 60_000 });

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders()
    }
  });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true, service: 'edge-web-search' }, 200);
    }

    if (request.method !== 'POST' || url.pathname !== '/search') {
      return jsonResponse({ error: 'Not found' }, 404);
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!rateLimiter.check(clientIp)) {
      return jsonResponse({ error: 'Rate limit exceeded. Try again shortly.' }, 429);
    }

    const expectedToken = env?.SEARCH_TOKEN || '';
    const authorized = await verifyBearerToken(request.headers.get('Authorization'), expectedToken);
    if (!authorized) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    let input;
    try {
      const body = await request.json();
      input = parseSkillInput(body);
    } catch (err) {
      return jsonResponse({ error: err.message }, 400);
    }

    try {
      const cacheKey = new Request(`https://cache.edge-web-search.local/${input.mode}/${encodeURIComponent(input.query)}`);
      const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
      if (cache) {
        const hit = await cache.match(cacheKey);
        if (hit) return hit;
      }

      const timeoutMs = Number(env?.PROVIDER_TIMEOUT_MS || 4500);
      const result = await executeSearch(input, { timeoutMs });
      const response = jsonResponse({ ...result, cached: false }, 200);

      if (cache && ctx && typeof ctx.waitUntil === 'function') {
        const ttl = input.mode === 'news' ? Number(env?.CACHE_TTL_NEWS || 120) : Number(env?.CACHE_TTL_WEB || 300);
        const toCache = new Response(JSON.stringify({ ...result, cached: true }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${ttl}`,
            ...corsHeaders()
          }
        });
        ctx.waitUntil(cache.put(cacheKey, toCache));
      }

      return response;
    } catch (err) {
      const status = /blocked|invalid|protocol|port|credentials|unsupported/i.test(err.message) ? 400 : 502;
      return jsonResponse({ error: err.message }, status);
    }
  }
};
