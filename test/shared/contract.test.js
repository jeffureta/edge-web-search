import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseSkillInput, parseSecretConfig, extractWeatherLocation } from '../../shared/contract.js';

describe('parseSkillInput', () => {
  it('parses JSON string with explicit mode', () => {
    const res = parseSkillInput('{"query":"Node.js 22 release","mode":"web"}');
    assert.deepEqual(res, { query: 'Node.js 22 release', mode: 'web' });
  });

  it('auto-detects url mode when query starts with http/https', () => {
    const res = parseSkillInput({ query: 'https://example.com/article' });
    assert.deepEqual(res, { query: 'https://example.com/article', mode: 'url' });
  });

  it('auto-detects news mode for recency keywords when mode is omitted', () => {
    const res = parseSkillInput({ query: 'latest AI news today' });
    assert.deepEqual(res, { query: 'latest AI news today', mode: 'news' });
  });

  it('defaults to web mode for general queries', () => {
    const res = parseSkillInput({ query: 'how does photosynthesis work' });
    assert.deepEqual(res, { query: 'how does photosynthesis work', mode: 'web' });
  });

  it('throws on empty or missing query', () => {
    assert.throws(() => parseSkillInput('{}'), /query/i);
    assert.throws(() => parseSkillInput('   '), /query/i);
  });

  it('truncates overly long queries to 400 chars', () => {
    const longQ = 'a'.repeat(500);
    const res = parseSkillInput({ query: longQ });
    assert.equal(res.query.length, 400);
  });
});

describe('parseSecretConfig', () => {
  const DEFAULT_URL = 'https://edge-web-search.example.workers.dev';

  it('parses a plain token using defaultWorkerUrl', () => {
    assert.deepEqual(parseSecretConfig('my-secret-token', DEFAULT_URL), {
      transport: 'worker',
      workerUrl: DEFAULT_URL,
      token: 'my-secret-token'
    });
  });

  it('parses custom workerUrl|token format', () => {
    assert.deepEqual(
      parseSecretConfig('https://custom.workers.dev/|tok123', DEFAULT_URL),
      {
        transport: 'worker',
        workerUrl: 'https://custom.workers.dev',
        token: 'tok123'
      }
    );
  });

  it('parses client-only mode', () => {
    assert.deepEqual(parseSecretConfig('client-only', DEFAULT_URL), {
      transport: 'client-only'
    });
  });

  it('falls back to client-only when no defaultWorkerUrl and no custom URL', () => {
    assert.deepEqual(parseSecretConfig('tok123', ''), {
      transport: 'client-only'
    });
  });
});

describe('extractWeatherLocation', () => {
  it('extracts location from "weather in <city>" and "forecast for <city>"', () => {
    assert.equal(extractWeatherLocation('weather in Tagaytay?'), 'Tagaytay');
    assert.equal(extractWeatherLocation('What is the forecast for San Francisco today'), 'San Francisco');
    assert.equal(extractWeatherLocation('temperature in Manila'), 'Manila');
  });

  it('extracts location from "<city> weather" or "<city> forecast"', () => {
    assert.equal(extractWeatherLocation('Tokyo weather'), 'Tokyo');
    assert.equal(extractWeatherLocation('Tagaytay forecast'), 'Tagaytay');
  });

  it('returns null for non-weather queries', () => {
    assert.equal(extractWeatherLocation('latest AI news'), null);
    assert.equal(extractWeatherLocation('how does photosynthesis work'), null);
    assert.equal(extractWeatherLocation('weather'), null);
  });
});
