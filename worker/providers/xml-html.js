export function decodeEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function stripTags(str) {
  return decodeEntities(String(str || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseRssItems(xml, providerName) {
  const items = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match;
  let rank = 1;

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = stripTags((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(block) || [])[1] || '');
    const link = decodeEntities((/<link[^>]*>([\s\S]*?)<\/link>/i.exec(block) || [])[1] || '').trim();
    const desc = stripTags((/<description[^>]*>([\s\S]*?)<\/description>/i.exec(block) || [])[1] || '');
    const pubDate = stripTags((/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i.exec(block) || [])[1] || '');
    const source = stripTags((/<source[^>]*>([\s\S]*?)<\/source>/i.exec(block) || [])[1] || '');

    if (title && link) {
      items.push({
        title,
        url: link,
        snippet: desc || (source ? `Source: ${source}` : ''),
        provider: providerName,
        publishedAt: pubDate ? pubDate.slice(0, 16) : '',
        rank: rank++
      });
    }
  }

  return items;
}

export function extractReadableText(html) {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = stripTags(titleMatch ? titleMatch[1] : 'Webpage');
  const cleaned = String(html || '')
    .replace(/<(script|style|noscript|svg|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const text = stripTags(cleaned);
  return { title, text };
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 4500, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
