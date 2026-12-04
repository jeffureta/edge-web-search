import { validatePublicUrl } from '../security.js';
import { extractReadableText, fetchWithTimeout } from './xml-html.js';

const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;

export async function readPublicUrl(rawUrl, { fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  let current = validatePublicUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetchWithTimeout(current.href, {
      redirect: 'manual',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EdgeWebSearch/1.0)' }
    }, timeoutMs, fetchImpl);

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('Location');
      if (!loc) throw new Error('Redirect missing Location header.');
      current = validatePublicUrl(new URL(loc, current).href);
      continue;
    }

    if (!res.ok) {
      throw new Error(`Upstream returned HTTP ${res.status}`);
    }

    const ct = (res.headers.get('Content-Type') || '').toLowerCase();
    if (ct && !ct.includes('text/html') && !ct.includes('text/plain') && !ct.includes('application/xhtml+xml')) {
      throw new Error(`Unsupported Content-Type: ${ct}`);
    }

    let html = '';
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let bytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (bytes >= MAX_BYTES) {
          await reader.cancel();
          break;
        }
      }
    } else {
      html = (await res.text()).slice(0, MAX_BYTES);
    }

    const { title, text } = extractReadableText(html);
    return { title, url: current.href, text };
  }

  throw new Error('Too many redirects.');
}
