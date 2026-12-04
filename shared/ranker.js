const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'ref',
  'source',
  'mc_cid',
  'mc_eid'
]);

/**
 * Canonicalize a URL for deduplication.
 * @param {string} rawUrl
 * @returns {string}
 */
export function canonicalizeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    u.protocol = u.protocol.toLowerCase();
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (key.startsWith('utm_') || TRACKING_PARAMS.has(key)) {
        u.searchParams.delete(key);
      }
    }
    const cleanPath = u.pathname.replace(/\/+$/, '') || '';
    const qs = u.searchParams.toString();
    return `${u.protocol}//${u.hostname}${u.port ? ':' + u.port : ''}${cleanPath}${qs ? '?' + qs : ''}`;
  } catch {
    return String(rawUrl || '').trim();
  }
}

function getDomain(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return 'unknown';
  }
}

/**
 * Fuse and rank multi-provider search results using Reciprocal Rank Fusion (RRF)
 * with query-token overlap boost, URL/title deduplication, and domain diversity.
 * @param {Array<object>} items
 * @param {string} query
 * @param {{ maxResults?: number, maxPerDomain?: number }} [opts]
 */
export function fuseAndRank(items, query, { maxResults = 5, maxPerDomain = 2 } = {}) {
  const tokens = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 1);

  const byUrl = new Map();
  for (const item of items || []) {
    if (!item || !item.url || !item.title) continue;
    const canon = canonicalizeUrl(item.url);
    const rank = Number.isFinite(item.rank) && item.rank > 0 ? item.rank : 10;
    const rrf = 1 / (60 + rank);

    const haystack = `${item.title} ${item.snippet || ''}`.toLowerCase();
    let overlap = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) overlap += 1;
    }
    const overlapBoost = tokens.length > 0 ? (overlap / tokens.length) * 0.01 : 0;

    const existing = byUrl.get(canon);
    if (existing) {
      existing.score += rrf;
      if ((item.snippet || '').length > (existing.snippet || '').length) {
        existing.snippet = item.snippet;
      }
      if (!existing.publishedAt && item.publishedAt) {
        existing.publishedAt = item.publishedAt;
      }
    } else {
      byUrl.set(canon, {
        title: String(item.title).trim(),
        url: canon,
        snippet: String(item.snippet || '').trim(),
        provider: item.provider || 'unknown',
        publishedAt: item.publishedAt || '',
        score: rrf + overlapBoost
      });
    }
  }

  const sorted = [...byUrl.values()].sort((a, b) => b.score - a.score);
  const selected = [];
  const domainCounts = new Map();

  for (const item of sorted) {
    if (selected.length >= maxResults) break;
    const domain = getDomain(item.url);
    const count = domainCounts.get(domain) || 0;
    if (count >= maxPerDomain) continue;
    domainCounts.set(domain, count + 1);
    selected.push(item);
  }

  return selected;
}
