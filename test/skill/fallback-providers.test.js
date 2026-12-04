import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchGdeltNewsClient,
  fetchOpenMeteoWeatherClient,
  fetchDirectUrlClient
} from '../../skill/fallback-providers.js';

describe('fetchGdeltNewsClient', () => {
  it('parses GDELT 2.0 articles into normalized search items', async () => {
    const items = await fetchGdeltNewsClient('AI agents', {
      fetchImpl: async (url) => {
        assert.match(url, /api\.gdeltproject\.org\/api\/v2\/doc\/doc/);
        return new Response(JSON.stringify({
          articles: [
            {
              title: 'Open-source AI agents surge',
              url: 'https://news.example.com/ai-agents',
              domain: 'news.example.com',
              seendate: '20261204T010000Z'
            }
          ]
        }), { status: 200 });
      }
    });

    assert.equal(items.length, 1);
    assert.equal(items[0].title, 'Open-source AI agents surge');
    assert.equal(items[0].url, 'https://news.example.com/ai-agents');
    assert.equal(items[0].provider, 'gdelt');
    assert.equal(items[0].publishedAt, '2026-12-04');
  });

  it('returns empty array on non-200 or network error', async () => {
    const items = await fetchGdeltNewsClient('AI', {
      fetchImpl: async () => new Response('Rate limited', { status: 429 })
    });
    assert.deepEqual(items, []);
  });
});

describe('fetchOpenMeteoWeatherClient', () => {
  it('geocodes location and formats current weather + daily range', async () => {
    const res = await fetchOpenMeteoWeatherClient('Tagaytay', {
      fetchImpl: async (url) => {
        if (url.includes('geocoding-api.open-meteo.com')) {
          return new Response(JSON.stringify({
            results: [{ name: 'Tagaytay', country: 'Philippines', latitude: 14.1153, longitude: 120.9621 }]
          }), { status: 200 });
        }
        if (url.includes('api.open-meteo.com/v1/forecast')) {
          return new Response(JSON.stringify({
            current: {
              temperature_2m: 22.4,
              apparent_temperature: 23.1,
              relative_humidity_2m: 82,
              weather_code: 2,
              wind_speed_10m: 14.5
            },
            daily: {
              temperature_2m_max: [25.0],
              temperature_2m_min: [19.5]
            }
          }), { status: 200 });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }
    });

    assert.ok(res);
    assert.match(res.summary, /Tagaytay, Philippines/);
    assert.match(res.summary, /22\.4°C/);
    assert.match(res.summary, /Partly cloudy/);
    assert.equal(res.item.provider, 'open-meteo');
  });

  it('returns null when geocoding finds no matching location', async () => {
    const res = await fetchOpenMeteoWeatherClient('NowherevilleXYZ', {
      fetchImpl: async () => new Response(JSON.stringify({ results: [] }), { status: 200 })
    });
    assert.equal(res, null);
  });
});

describe('fetchDirectUrlClient', () => {
  it('extracts title and visible text from CORS-open HTML page', async () => {
    const doc = await fetchDirectUrlClient('https://example.com/post', {
      fetchImpl: async () => new Response(
        '<html><head><title>Example Post</title><script>evil()</script><style>body{}</style></head><body><h1>Hello</h1><p>World content here.</p></body></html>',
        { status: 200, headers: { 'content-type': 'text/html' } }
      )
    });

    assert.equal(doc.title, 'Example Post');
    assert.equal(doc.url, 'https://example.com/post');
    assert.match(doc.text, /Hello World content here\./);
    assert.doesNotMatch(doc.text, /evil/);
  });

  it('rejects localhost and non-http protocols', async () => {
    await assert.rejects(
      () => fetchDirectUrlClient('http://localhost:8080/secret'),
      /public http/i
    );
  });

  it('surfaces clear Worker-required error when direct fetch is blocked by CORS', async () => {
    await assert.rejects(
      () => fetchDirectUrlClient('https://blocked.example.com', {
        fetchImpl: async () => {
          throw new TypeError('Failed to fetch');
        }
      }),
      /requires the Edge Worker/i
    );
  });
});
