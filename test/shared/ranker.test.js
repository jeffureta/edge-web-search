import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalizeUrl, fuseAndRank } from '../../shared/ranker.js';

describe('canonicalizeUrl', () => {
  it('strips tracking params, www, hash, and trailing slash', () => {
    const clean = canonicalizeUrl('https://www.Example.com/post/?utm_source=x&fbclid=1&id=42#top');
    assert.equal(clean, 'https://example.com/post?id=42');
  });
});

describe('fuseAndRank', () => {
  it('boosts URLs appearing across multiple providers and deduplicates', () => {
    const results = [
      { title: 'Node 22 Docs', url: 'https://nodejs.org/en/blog', snippet: 'Release notes', provider: 'bing-rss', rank: 1 },
      { title: 'Other Result', url: 'https://other.com/a', snippet: 'Something else', provider: 'bing-rss', rank: 2 },
      { title: 'Node.js 22 Blog', url: 'https://www.nodejs.org/en/blog/?utm_source=ddg', snippet: 'Node 22 release', provider: 'ddg-html', rank: 1 }
    ];
    const ranked = fuseAndRank(results, 'Node 22', { maxResults: 5, maxPerDomain: 2 });
    assert.equal(ranked.length, 2);
    assert.equal(ranked[0].url, 'https://nodejs.org/en/blog');
  });

  it('enforces maxPerDomain diversity cap', () => {
    const results = [
      { title: 'A1', url: 'https://example.com/1', snippet: 's1', provider: 'bing', rank: 1 },
      { title: 'A2', url: 'https://example.com/2', snippet: 's2', provider: 'bing', rank: 2 },
      { title: 'A3', url: 'https://example.com/3', snippet: 's3', provider: 'bing', rank: 3 },
      { title: 'B1', url: 'https://other.org/1', snippet: 's4', provider: 'bing', rank: 4 }
    ];
    const ranked = fuseAndRank(results, 'test', { maxResults: 5, maxPerDomain: 2 });
    const exampleCount = ranked.filter((r) => r.url.includes('example.com')).length;
    assert.equal(exampleCount, 2);
    assert.equal(ranked.length, 3);
  });
});
