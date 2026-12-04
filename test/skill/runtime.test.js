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

  it('returns clear error for url mode in client-only mode', async () => {
    const handler = createSkillHandler({ defaultWorkerUrl: DEFAULT_URL });
    const raw = await handler(JSON.stringify({ query: 'https://example.com', mode: 'url' }), 'client-only');
    const parsed = JSON.parse(raw);
    assert.match(parsed.error, /requires the Edge Worker/i);
  });
});
