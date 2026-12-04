function cleanText(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function getHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Format search results into a compact Markdown digest tuned for Gemma-4-E2B-it.
 * @param {object} response
 * @param {{ maxChars?: number }} [opts]
 * @returns {string}
 */
export function formatSearchDigest(response, { maxChars = 2000 } = {}) {
  const query = cleanText(response?.query || '');
  const mode = response?.mode || 'web';
  const source = response?.source || 'edge-worker';
  const items = Array.isArray(response?.items) ? response.items : [];
  const instant = cleanText(response?.instantAnswer || '');

  const lines = [`Search: "${query}" (${mode}, via ${source})`];
  if (instant) {
    lines.push(`Summary: ${instant.slice(0, 350)}`);
  }

  if (items.length === 0 && !instant) {
    lines.push('No results found. Try rephrasing with broader keywords.');
    return lines.join('\n').slice(0, maxChars);
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const host = getHost(item.url);
    const meta = [host, cleanText(item.publishedAt)].filter(Boolean).join(', ');
    const snippet = cleanText(item.snippet).slice(0, 220);
    const entry = `[${i + 1}] ${cleanText(item.title)}${meta ? ` (${meta})` : ''}${snippet ? ` — ${snippet}` : ''} | ${item.url}`;

    const candidate = [...lines, entry].join('\n');
    if (candidate.length > maxChars) {
      break;
    }
    lines.push(entry);
  }

  return lines.join('\n').slice(0, maxChars);
}

/**
 * Format extracted webpage content into a compact Markdown digest.
 * @param {{ title?: string, url: string, text: string }} doc
 * @param {{ maxChars?: number }} [opts]
 * @returns {string}
 */
export function formatUrlDigest(doc, { maxChars = 3000 } = {}) {
  const title = cleanText(doc?.title || 'Webpage');
  const url = String(doc?.url || '').trim();
  const header = `Page: ${title}\nURL: ${url}\n\n`;
  const budget = Math.max(0, maxChars - header.length);
  const body = cleanText(doc?.text || '');

  if (body.length <= budget) {
    return `${header}${body}`.slice(0, maxChars);
  }

  const sliced = body.slice(0, Math.max(0, budget - 3));
  const lastPeriod = sliced.lastIndexOf('. ');
  const cut = lastPeriod > budget * 0.6 ? sliced.slice(0, lastPeriod + 1) : `${sliced}...`;
  return `${header}${cut}`.slice(0, maxChars);
}
