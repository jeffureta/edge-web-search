import { fetchWithTimeout, stripTags } from './xml-html.js';

function unwrapDdgUrl(rawHref) {
  const href = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
  try {
    const u = new URL(href, 'https://html.duckduckgo.com');
    const uddg = u.searchParams.get('uddg');
    return uddg || u.href;
  } catch {
    return href;
  }
}

export async function searchDdgHtml(query, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetchWithTimeout(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
    }
  }, timeoutMs, fetchImpl);

  // Bot-challenge safe abort: never attempt to bypass CAPTCHAs or anti-bot gates
  if (res.status === 202 || res.status === 403 || res.status === 429 || !res.ok) {
    return [];
  }

  const html = await res.text();
  if (/anomaly-modal|captcha|verify you are human/i.test(html)) {
    return [];
  }

  const items = [];
  const linkRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

  const links = [...html.matchAll(linkRegex)];
  const snippets = [...html.matchAll(snippetRegex)];

  for (let i = 0; i < links.length && i < 8; i++) {
    const urlStr = unwrapDdgUrl(links[i][1]);
    const title = stripTags(links[i][2]);
    const snippet = snippets[i] ? stripTags(snippets[i][1]) : '';
    if (title && /^https?:\/\//i.test(urlStr)) {
      items.push({
        title,
        url: urlStr,
        snippet,
        provider: 'ddg-html',
        rank: i + 1
      });
    }
  }

  return items;
}
