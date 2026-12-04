function stripHtmlTags(str) {
  return String(str || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function fetchJsonWithTimeout(url, timeoutMs = 4000, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Browser-safe JSONP call to DuckDuckGo Instant Answer API.
 */
export function fetchDdgJsonp(query, { timeoutMs = 3500 } = {}) {
  if (typeof document === 'undefined' || !document.head) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const cbName = `ddgCb_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      if (script.parentNode) script.parentNode.removeChild(script);
      try { delete window[cbName]; } catch { window[cbName] = undefined; }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    }, timeoutMs);

    window[cbName] = (data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve(data || null);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve(null);
    };

    script.src = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1&callback=${cbName}`;
    document.head.appendChild(script);
  });
}

export async function fetchWikipediaClient(query, { fetchImpl = fetch, timeoutMs = 4000 } = {}) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=4&format=json&origin=*`;
  const data = await fetchJsonWithTimeout(url, timeoutMs, fetchImpl);
  const hits = data?.query?.search || [];
  return hits.map((h, i) => ({
    title: h.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}`,
    snippet: stripHtmlTags(h.snippet || ''),
    provider: 'wikipedia',
    rank: i + 1
  }));
}

export async function fetchHackerNewsClient(query, { fetchImpl = fetch, timeoutMs = 4000 } = {}) {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=4`;
  const data = await fetchJsonWithTimeout(url, timeoutMs, fetchImpl);
  const hits = data?.hits || [];
  return hits
    .filter((h) => h.title && (h.url || h.objectID))
    .map((h, i) => ({
      title: h.title,
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      snippet: h.story_text ? stripHtmlTags(h.story_text) : `HN discussion (${h.points || 0} pts)`,
      provider: 'hn-algolia',
      publishedAt: h.created_at ? h.created_at.slice(0, 10) : '',
      rank: i + 1
    }));
}

export async function fetchWikidataClient(query, { fetchImpl = fetch, timeoutMs = 4000 } = {}) {
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(query)}&language=en&limit=3&format=json&origin=*`;
  const data = await fetchJsonWithTimeout(url, timeoutMs, fetchImpl);
  const hits = data?.search || [];
  return hits
    .filter((h) => h.label && h.concepturi)
    .map((h, i) => ({
      title: h.label,
      url: h.concepturi,
      snippet: h.description || '',
      provider: 'wikidata',
      rank: i + 1
    }));
}
