import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatSearchDigest, formatUrlDigest } from '../../shared/formatter.js';

describe('formatSearchDigest', () => {
  it('formats compact markdown digest within 2000 chars', () => {
    const items = Array.from({ length: 6 }, (_, i) => ({
      title: `Result ${i + 1}`,
      url: `https://example${i + 1}.com/path`,
      snippet: 'A '.repeat(200),
      provider: 'bing-rss',
      publishedAt: '2026-12-04'
    }));
    const out = formatSearchDigest({
      query: 'test query',
      mode: 'web',
      source: 'edge-worker',
      instantAnswer: 'Quick fact here.',
      items
    }, { maxChars: 2000 });

    assert.ok(out.length <= 2000, `Expected <= 2000 chars, got ${out.length}`);
    assert.match(out, /\[1\] Result 1/);
    assert.match(out, /Quick fact here\./);
  });

  it('handles empty results gracefully', () => {
    const out = formatSearchDigest({
      query: 'obscure xyz',
      mode: 'web',
      source: 'client-fallback',
      items: []
    });
    assert.match(out, /No results found/i);
  });
});

describe('formatUrlDigest', () => {
  it('caps URL digest at 3000 chars', () => {
    const out = formatUrlDigest({
      title: 'Long Article',
      url: 'https://example.com/long',
      text: 'Sentence one. '.repeat(400)
    }, { maxChars: 3000 });
    assert.ok(out.length <= 3000);
    assert.match(out, /Long Article/);
  });
});
