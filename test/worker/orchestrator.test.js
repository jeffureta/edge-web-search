import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { executeSearch } from '../../worker/orchestrator.js';

describe('worker orchestrator', () => {
  it('fuses partial provider results even if one provider fails', async () => {
    const res = await executeSearch(
      { query: 'Node 22', mode: 'web' },
      {
        providers: {
          bing: async () => [{ title: 'Node 22', url: 'https://nodejs.org', snippet: 'LTS', provider: 'bing-rss', rank: 1 }],
          ddgHtml: async () => { throw new Error('timeout'); },
          ddgInstant: async () => ({ instantAnswer: 'Node.js is a JS runtime.', items: [] }),
          wikipedia: async () => []
        }
      }
    );
    assert.equal(res.source, 'edge-worker');
    assert.match(res.digest, /Node\.js is a JS runtime\./);
    assert.match(res.digest, /\[1\] Node 22/);
  });
});
