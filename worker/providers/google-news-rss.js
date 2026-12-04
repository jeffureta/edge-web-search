import { fetchWithTimeout, parseRssItems } from './xml-html.js';

export async function searchGoogleNewsRss(query, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EdgeWebSearch/1.0)' }
  }, timeoutMs, fetchImpl);

  if (!res.ok) return [];
  const xml = await res.text();
  return parseRssItems(xml, 'google-news-rss').slice(0, 8);
}
