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

function formatGdeltDate(seendate) {
  const s = String(seendate || '');
  if (/^\d{8}/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return '';
}

export async function fetchGdeltNewsClient(query, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query)}&mode=ArtList&maxrecords=5&format=json&sort=DateDesc`;
  const data = await fetchJsonWithTimeout(url, timeoutMs, fetchImpl);
  const articles = Array.isArray(data?.articles) ? data.articles : [];
  return articles
    .filter((a) => a.title && a.url)
    .map((a, i) => ({
      title: stripHtmlTags(a.title),
      url: a.url,
      snippet: a.domain ? `News report from ${a.domain}` : '',
      provider: 'gdelt',
      publishedAt: formatGdeltDate(a.seendate),
      rank: i + 1
    }));
}

const WMO_CODES = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Heavy thunderstorm with hail'
};

export async function fetchOpenMeteoWeatherClient(location, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location)}&count=1&language=en&format=json`;
  const geo = await fetchJsonWithTimeout(geoUrl, timeoutMs, fetchImpl);
  const place = geo?.results?.[0];
  if (!place || typeof place.latitude !== 'number' || typeof place.longitude !== 'number') {
    return null;
  }

  const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
  const wx = await fetchJsonWithTimeout(wxUrl, timeoutMs, fetchImpl);
  const cur = wx?.current;
  if (!cur || typeof cur.temperature_2m !== 'number') {
    return null;
  }

  const label = [place.name, place.country].filter(Boolean).join(', ');
  const condition = WMO_CODES[cur.weather_code] || `Weather code ${cur.weather_code}`;
  const high = wx?.daily?.temperature_2m_max?.[0];
  const low = wx?.daily?.temperature_2m_min?.[0];
  const range = (typeof high === 'number' && typeof low === 'number') ? ` (High ${high}°C / Low ${low}°C)` : '';
  const summary = `${label}: ${cur.temperature_2m}°C, ${condition}, feels like ${cur.apparent_temperature}°C, humidity ${cur.relative_humidity_2m}%, wind ${cur.wind_speed_10m} km/h${range}.`;

  return {
    summary,
    item: {
      title: `Weather in ${label}`,
      url: `https://open-meteo.com/en/docs`,
      snippet: summary,
      provider: 'open-meteo',
      rank: 1
    }
  };
}

function isDisallowedClientHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return (
    !h ||
    h === 'localhost' ||
    h.endsWith('.local') ||
    h === '::1' ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
    /^169\.254\./.test(h)
  );
}

export async function fetchDirectUrlClient(rawUrl, { fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Invalid URL provided.');
  }

  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || isDisallowedClientHost(parsed.hostname)) {
    throw new Error('Only public http:// or https:// URLs are allowed.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(parsed.toString(), { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching URL.`);
    }
    const html = await res.text();
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    const title = titleMatch ? stripHtmlTags(titleMatch[1]) : parsed.hostname;
    const cleaned = html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
    const text = stripHtmlTags(cleaned);
    return { title, url: parsed.toString(), text };
  } catch (err) {
    if (err instanceof TypeError || /cors|failed to fetch|network/i.test(err?.message || '')) {
      throw new Error('Direct browser read blocked by CORS; reading this webpage requires the Edge Worker.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
