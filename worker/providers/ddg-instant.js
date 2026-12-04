import { fetchWithTimeout } from './xml-html.js';

export async function searchDdgInstant(query, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'EdgeWebSearch/1.0' }
  }, timeoutMs, fetchImpl);

  if (!res.ok) return { instantAnswer: '', items: [] };
  const data = await res.json();
  const instantAnswer = data.Answer || data.AbstractText || data.Definition || '';
  const items = [];

  if (data.AbstractURL && data.Heading) {
    items.push({
      title: data.Heading,
      url: data.AbstractURL,
      snippet: data.AbstractText || '',
      provider: 'ddg-instant',
      rank: 1
    });
  }

  return { instantAnswer, items };
}
