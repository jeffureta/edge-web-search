import { fuseAndRank } from '../shared/ranker.js';
import { formatSearchDigest, formatUrlDigest } from '../shared/formatter.js';
import { searchBingRss } from './providers/bing-rss.js';
import { searchGoogleNewsRss } from './providers/google-news-rss.js';
import { searchDdgHtml } from './providers/ddg-html.js';
import { searchDdgInstant } from './providers/ddg-instant.js';
import { searchWikipedia } from './providers/wikipedia.js';
import { readPublicUrl } from './providers/url-reader.js';

/**
 * Execute search or URL read across zero-key providers with parallel fan-out.
 */
export async function executeSearch(input, { providers = {}, timeoutMs = 4500 } = {}) {
  const { query, mode } = input;

  if (mode === 'url') {
    const reader = providers.urlReader || readPublicUrl;
    const doc = await reader(query, { timeoutMs });
    return {
      query,
      mode,
      source: 'edge-worker',
      digest: formatUrlDigest(doc, { maxChars: 3000 })
    };
  }

  const pBing = providers.bing || ((q, m) => searchBingRss(q, m, { timeoutMs }));
  const pGNews = providers.googleNews || ((q) => searchGoogleNewsRss(q, { timeoutMs }));
  const pDdgHtml = providers.ddgHtml || ((q) => searchDdgHtml(q, { timeoutMs }));
  const pDdgInstant = providers.ddgInstant || ((q) => searchDdgInstant(q, { timeoutMs }));
  const pWiki = providers.wikipedia || ((q) => searchWikipedia(q, { timeoutMs }));

  const tasks = mode === 'news'
    ? [pGNews(query), pBing(query, 'news'), pDdgHtml(query)]
    : [pBing(query, 'web'), pDdgHtml(query), pDdgInstant(query), pWiki(query)];

  const settled = await Promise.allSettled(tasks);
  let instantAnswer = '';
  const allItems = [];

  for (const res of settled) {
    if (res.status !== 'fulfilled' || !res.value) continue;
    if (Array.isArray(res.value)) {
      allItems.push(...res.value);
    } else if (typeof res.value === 'object') {
      if (res.value.instantAnswer && !instantAnswer) {
        instantAnswer = res.value.instantAnswer;
      }
      if (Array.isArray(res.value.items)) {
        allItems.push(...res.value.items);
      }
    }
  }

  const ranked = fuseAndRank(allItems, query, { maxResults: 5, maxPerDomain: 2 });
  const digest = formatSearchDigest(
    { query, mode, source: 'edge-worker', instantAnswer, items: ranked },
    { maxChars: 2000 }
  );

  return { query, mode, source: 'edge-worker', digest };
}
