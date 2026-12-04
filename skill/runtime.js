import { extractWeatherLocation, parseSecretConfig, parseSkillInput } from '../shared/contract.js';
import { fuseAndRank } from '../shared/ranker.js';
import { formatSearchDigest, formatUrlDigest } from '../shared/formatter.js';
import {
  fetchDdgJsonp,
  fetchDirectUrlClient,
  fetchGdeltNewsClient,
  fetchHackerNewsClient,
  fetchOpenMeteoWeatherClient,
  fetchWikidataClient,
  fetchWikipediaClient
} from './fallback-providers.js';

async function runClientFallback(input, { fetchImpl = fetch, jsonpImpl = fetchDdgJsonp } = {}) {
  if (input.mode === 'url') {
    const doc = await fetchDirectUrlClient(input.query, { fetchImpl });
    return formatUrlDigest(doc, { maxChars: 3000 });
  }

  const weatherLoc = extractWeatherLocation(input.query);
  const weatherPromise = weatherLoc
    ? fetchOpenMeteoWeatherClient(weatherLoc, { fetchImpl })
    : Promise.resolve(null);

  const [ddgRes, wikiRes, hnRes, wdRes, gdeltRes, weatherRes] = await Promise.allSettled([
    jsonpImpl(input.query),
    fetchWikipediaClient(input.query, { fetchImpl }),
    fetchHackerNewsClient(input.query, { fetchImpl }),
    fetchWikidataClient(input.query, { fetchImpl }),
    fetchGdeltNewsClient(input.query, { fetchImpl }),
    weatherPromise
  ]);

  let instantAnswer = '';
  const items = [];

  if (weatherRes.status === 'fulfilled' && weatherRes.value) {
    instantAnswer = weatherRes.value.summary;
    if (weatherRes.value.item) {
      items.push(weatherRes.value.item);
    }
  }

  if (ddgRes.status === 'fulfilled' && ddgRes.value) {
    const d = ddgRes.value;
    if (!instantAnswer) {
      instantAnswer = d.Answer || d.AbstractText || d.Definition || '';
    }
    if (d.AbstractURL && d.Heading) {
      items.push({
        title: d.Heading,
        url: d.AbstractURL,
        snippet: d.AbstractText || '',
        provider: 'ddg-jsonp',
        rank: 1
      });
    }
  }

  const listSources = input.mode === 'news'
    ? [gdeltRes, hnRes, wikiRes, wdRes]
    : [wikiRes, gdeltRes, hnRes, wdRes];

  for (const res of listSources) {
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      items.push(...res.value);
    }
  }

  const ranked = fuseAndRank(items, input.query, { maxResults: 5, maxPerDomain: 2 });
  return formatSearchDigest(
    {
      query: input.query,
      mode: input.mode,
      source: 'client-fallback',
      instantAnswer,
      items: ranked
    },
    { maxChars: 2000 }
  );
}

/**
 * Create the AI Edge Gallery `ai_edge_gallery_get_result` handler.
 */
export function createSkillHandler({
  defaultWorkerUrl = '',
  fetchImpl = fetch,
  jsonpImpl = fetchDdgJsonp,
  workerTimeoutMs = 8000
} = {}) {
  return async function aiEdgeGalleryGetResult(data, secret) {
    try {
      const input = parseSkillInput(data);
      const cfg = parseSecretConfig(secret, defaultWorkerUrl);

      if (cfg.transport === 'worker') {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), workerTimeoutMs);
        try {
          const res = await fetchImpl(`${cfg.workerUrl}/search`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cfg.token}`
            },
            body: JSON.stringify(input),
            signal: controller.signal
          });

          if (res.status === 401 || res.status === 403) {
            return JSON.stringify({
              error: 'Authentication failed: check your Edge Web Search secret token.'
            });
          }

          if (res.ok) {
            const payload = await res.json();
            if (payload && typeof payload.digest === 'string') {
              return JSON.stringify({ result: payload.digest });
            }
          }
        } catch {
          // Network/timeout errors fall through to pure-client fallback
        } finally {
          clearTimeout(timer);
        }
      }

      const fallbackDigest = await runClientFallback(input, { fetchImpl, jsonpImpl });
      return JSON.stringify({ result: fallbackDigest });
    } catch (err) {
      return JSON.stringify({ error: err?.message || 'Search failed.' });
    }
  };
}
