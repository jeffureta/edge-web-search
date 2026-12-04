import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { searchBingRss } from '../../worker/providers/bing-rss.js';
import { searchGoogleNewsRss } from '../../worker/providers/google-news-rss.js';
import { searchDdgHtml } from '../../worker/providers/ddg-html.js';
import { searchDdgInstant } from '../../worker/providers/ddg-instant.js';
import { searchWikipedia } from '../../worker/providers/wikipedia.js';
import { readPublicUrl } from '../../worker/providers/url-reader.js';

describe('worker providers', () => {
  it('parses Bing RSS items', async () => {
    const rss = `<?xml version="1.0"?><rss><channel>
      <item><title>Node.js 22</title><link>https://nodejs.org/22</link><description>Fast runtime</description><pubDate>Fri, 04 Dec 2026 00:00:00 GMT</pubDate></item>
    </channel></rss>`;
    const items = await searchBingRss('node 22', 'web', {
      fetchImpl: async () => new Response(rss, { status: 200 })
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].title, 'Node.js 22');
    assert.equal(items[0].url, 'https://nodejs.org/22');
  });

  it('parses Google News RSS items', async () => {
    const rss = `<rss><channel>
      <item><title>AI Breakthrough - TechDaily</title><link>https://news.google.com/rss/articles/123</link><pubDate>Fri, 04 Dec 2026 01:00:00 GMT</pubDate><source>TechDaily</source></item>
    </channel></rss>`;
    const items = await searchGoogleNewsRss('AI', {
      fetchImpl: async () => new Response(rss, { status: 200 })
    });
    assert.equal(items.length, 1);
    assert.match(items[0].title, /AI Breakthrough/);
  });

  it('parses DDG HTML organic results and unwraps uddg', async () => {
    const html = `<div class="result">
      <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fdoc&rut=1">Example Doc</a>
      <a class="result__snippet">Clean snippet text</a>
    </div>`;
    const items = await searchDdgHtml('example', {
      fetchImpl: async () => new Response(html, { status: 200 })
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].url, 'https://example.com/doc');
  });

  it('aborts DDG HTML cleanly on bot challenge (202/403)', async () => {
    const items = await searchDdgHtml('example', {
      fetchImpl: async () => new Response('Anomaly modal challenge', { status: 202 })
    });
    assert.deepEqual(items, []);
  });

  it('parses DDG Instant Answer JSON', async () => {
    const json = { AbstractText: 'Paris is the capital of France.', AbstractURL: 'https://en.wikipedia.org/wiki/Paris', Heading: 'Paris' };
    const res = await searchDdgInstant('Paris', {
      fetchImpl: async () => new Response(JSON.stringify(json), { status: 200 })
    });
    assert.equal(res.instantAnswer, 'Paris is the capital of France.');
  });

  it('parses Wikipedia search API', async () => {
    const json = { query: { search: [{ title: 'WebAssembly', snippet: '<span class="searchmatch">WebAssembly</span> is a binary format' }] } };
    const items = await searchWikipedia('WebAssembly', {
      fetchImpl: async () => new Response(JSON.stringify(json), { status: 200 })
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].url, 'https://en.wikipedia.org/wiki/WebAssembly');
    assert.doesNotMatch(items[0].snippet, /<span/);
  });

  it('url-reader blocks SSRF redirects and strips scripts', async () => {
    await assert.rejects(
      () => readPublicUrl('https://example.com/start', {
        fetchImpl: async () => new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/secret' } })
      }),
      /blocked/i
    );

    const doc = await readPublicUrl('https://example.com/page', {
      fetchImpl: async () => new Response('<html><head><title>Hello</title><script>evil()</script></head><body><p>Clean body text.</p></body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      })
    });
    assert.equal(doc.title, 'Hello');
    assert.match(doc.text, /Clean body text\./);
    assert.doesNotMatch(doc.text, /evil/);
  });
});
