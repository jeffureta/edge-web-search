import { fetchWithTimeout, parseRssItems } from './xml-html.js';

export async function searchBingRss(query, mode = 'web', { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const endpoint = mode === 'news'
    ? `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`
    : `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss`;

  const res = await fetchWithTimeout(endpoint, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EdgeWebSearch/1.0)' }
  }, timeoutMs, fetchImpl);

  if (!res.ok) return [];
  const xml = await res.text();
  return parseRssItems(xml, 'bing-rss').slice(0, 8);
}
