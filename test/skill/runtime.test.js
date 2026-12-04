import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSkillHandler } from '../../skill/runtime.js';

describe('skill runtime', () => {
  const DEFAULT_URL = 'https://edge-web-search.example.workers.dev';

  it('returns Worker digest on 200 OK', async () => {
    const handler = createSkillHandler({
      defaultWorkerUrl: DEFAULT_URL,
      fetchImpl: async (url, opts) => {
        assert.equal(url, `${DEFAULT_URL}/search`);
        assert.equal(opts.headers.Authorization, 'Bearer tok123');
        return new Response(JSON.stringify({ digest: 'Search: "node"\n[1] Node.js' }), { status: 200 });
      }
    });

    const raw = await handler(JSON.stringify({ query: 'node' }), 'tok123');
    const parsed = JSON.parse(raw);
    assert.match(parsed.result, /\[1\] Node\.js/);
  });

  it('surfaces explicit error on 401 Unauthorized without falling back', async () => {
    const handler = createSkillHandler({
      defaultWorkerUrl: DEFAULT_URL,
      fetchImpl: async () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 })
    });

    const raw = await handler(JSON.stringify({ query: 'node' }), 'bad-tok');
    const parsed = JSON.parse(raw);
    assert.match(parsed.error, /Authentication failed/i);
  });

  it('falls back to pure-client mesh on 503 / network error', async () => {
    const handler = createSkillHandler({
      defaultWorkerUrl: DEFAULT_URL,
      fetchImpl: async (url) => {
        if (url.startsWith(DEFAULT_URL)) {
          return new Response('Service Unavailable', { status: 503 });
        }
        if (url.includes('wikipedia.org')) {
          return new Response(JSON.stringify({
            query: { search: [{ title: 'WebAssembly', snippet: 'Binary format' }] }
          }), { status: 200 });
        }
        return new Response(JSON.stringify({ hits: [], search: [] }), { status: 200 });
      },
      jsonpImpl: async () => ({ AbstractText: 'Wasm instant summary.' })
    });

    const raw = await handler(JSON.stringify({ query: 'WebAssembly' }), 'tok123');
    const parsed = JSON.parse(raw);
    assert.match(parsed.result, /client-fallback/);
    assert.match(parsed.result, /Wasm instant summary\./);
  });

  it('returns clear error for url mode when direct fetch is blocked by CORS', async () => {
    const handler = createSkillHandler({
      defaultWorkerUrl: DEFAULT_URL,
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      }
    });
    const raw = await handler(JSON.stringify({ query: 'https://example.com', mode: 'url' }), 'client-only');
    const parsed = JSON.parse(raw);
    assert.match(parsed.error, /requires the Edge Worker/i);
  });

  it('reads CORS-open webpage in url mode without a Worker', async () => {
    const handler = createSkillHandler({
      fetchImpl: async () => new Response('<html><title>Open Doc</title><body><p>Public CORS text.</p></body></html>', { status: 200 })
    });
    const raw = await handler(JSON.stringify({ query: 'https://open.example.com/doc', mode: 'url' }), '');
    const parsed = JSON.parse(raw);
    assert.match(parsed.result, /Page: Open Doc/);
    assert.match(parsed.result, /Public CORS text\./);
  });

  it('routes weather queries to Open-Meteo with zero secret', async () => {
    const handler = createSkillHandler({
      fetchImpl: async (url) => {
        if (url.includes('geocoding-api.open-meteo.com')) {
          return new Response(JSON.stringify({
            results: [{ name: 'Tagaytay', country: 'Philippines', latitude: 14.1153, longitude: 120.9621 }]
          }), { status: 200 });
        }
        if (url.includes('api.open-meteo.com')) {
          return new Response(JSON.stringify({
            current: { temperature_2m: 22.0, apparent_temperature: 22.5, relative_humidity_2m: 80, weather_code: 1, wind_speed_10m: 10 },
            daily: { temperature_2m_max: [24], temperature_2m_min: [19] }
          }), { status: 200 });
        }
        return new Response(JSON.stringify({ query: { search: [] }, hits: [], search: [], articles: [] }), { status: 200 });
      },
      jsonpImpl: async () => null
    });

    const raw = await handler(JSON.stringify({ query: 'weather in Tagaytay' }));
    const parsed = JSON.parse(raw);
    assert.match(parsed.result, /Tagaytay, Philippines: 22°C/);
    assert.match(parsed.result, /Mainly clear/);
  });

  it('includes GDELT 2.0 articles in news mode', async () => {
    const handler = createSkillHandler({
      fetchImpl: async (url) => {
        if (url.includes('api.gdeltproject.org')) {
          return new Response(JSON.stringify({
            articles: [{ title: 'AI Breakthrough Today', url: 'https://news.example.com/ai', domain: 'news.example.com', seendate: '20261204T000000Z' }]
          }), { status: 200 });
        }
        return new Response(JSON.stringify({ query: { search: [] }, hits: [], search: [] }), { status: 200 });
      },
      jsonpImpl: async () => null
    });

    const raw = await handler(JSON.stringify({ query: 'latest AI news', mode: 'news' }));
    const parsed = JSON.parse(raw);
    assert.match(parsed.result, /AI Breakthrough Today/);
  });
});
