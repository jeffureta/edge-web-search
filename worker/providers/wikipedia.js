import { fetchWithTimeout, stripTags } from './xml-html.js';

export async function searchWikipedia(query, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&format=json`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'EdgeWebSearch/1.0' }
  }, timeoutMs, fetchImpl);

  if (!res.ok) return [];
  const data = await res.json();
  const hits = data?.query?.search || [];

  return hits.map((h, i) => ({
    title: h.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}`,
    snippet: stripTags(h.snippet || ''),
    provider: 'wikipedia',
    rank: i + 1
  }));
}
