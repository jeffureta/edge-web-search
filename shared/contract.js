const VALID_MODES = new Set(['web', 'news', 'url']);
const NEWS_PATTERN = /\b(latest|breaking|today|news|headlines|recent)\b/i;

/**
 * Parse and normalize incoming AI Edge Gallery skill input.
 * @param {string|object} rawData
 * @returns {{ query: string, mode: 'web'|'news'|'url' }}
 */
export function parseSkillInput(rawData) {
  let payload = rawData;
  if (typeof rawData === 'string') {
    const trimmed = rawData.trim();
    if (!trimmed) {
      throw new Error('Missing required "query" parameter.');
    }
    try {
      payload = JSON.parse(trimmed);
    } catch {
      payload = { query: trimmed };
    }
  }

  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid input payload.');
  }

  const rawQuery = String(payload.query || '').trim();
  if (!rawQuery) {
    throw new Error('Missing required "query" parameter.');
  }

  const query = rawQuery.slice(0, 400);
  const explicitMode = typeof payload.mode === 'string' ? payload.mode.trim().toLowerCase() : '';

  let mode = 'web';
  if (VALID_MODES.has(explicitMode)) {
    mode = explicitMode;
  } else if (/^https?:\/\//i.test(query)) {
    mode = 'url';
  } else if (NEWS_PATTERN.test(query)) {
    mode = 'news';
  }

  return { query, mode };
}

/**
 * Parse AI Edge Gallery's secret string into transport configuration.
 * Supports:
 * - "client-only"
 * - "https://custom.workers.dev|token"
 * - "token" (uses defaultWorkerUrl)
 * @param {string|undefined|null} rawSecret
 * @param {string} defaultWorkerUrl
 * @returns {{ transport: 'worker', workerUrl: string, token: string } | { transport: 'client-only' }}
 */
export function parseSecretConfig(rawSecret, defaultWorkerUrl = '') {
  const secret = typeof rawSecret === 'string' ? rawSecret.trim() : '';
  if (!secret || secret.toLowerCase() === 'client-only') {
    return { transport: 'client-only' };
  }

  const pipeIdx = secret.indexOf('|');
  if (pipeIdx > 0) {
    const customUrl = secret.slice(0, pipeIdx).trim().replace(/\/+$/, '');
    const token = secret.slice(pipeIdx + 1).trim();
    if (/^https?:\/\//i.test(customUrl) && token) {
      return { transport: 'worker', workerUrl: customUrl, token };
    }
  }

  const base = (defaultWorkerUrl || '').trim().replace(/\/+$/, '');
  if (!base) {
    return { transport: 'client-only' };
  }

  return { transport: 'worker', workerUrl: base, token: secret };
}

const WEATHER_PREFIX_RE = /^(?:what(?:'s| is)\s+the\s+)?(?:weather|forecast|temperature)\s+(?:in|for|at)\s+(.+)$/i;
const WEATHER_SUFFIX_RE = /^(.+?)\s+(?:weather|forecast|temperature)$/i;
const WEATHER_TRAILING_TIME_RE = /\s+\b(today|tomorrow|now|currently|this week)\b$/i;

/**
 * Extract a city/location if the query has weather intent, or return null.
 * @param {string} rawQuery
 * @returns {string|null}
 */
export function extractWeatherLocation(rawQuery) {
  const cleaned = String(rawQuery || '').trim().replace(/[?!.]+$/g, '').trim();
  if (!cleaned) return null;

  let match = WEATHER_PREFIX_RE.exec(cleaned);
  if (!match) {
    match = WEATHER_SUFFIX_RE.exec(cleaned);
  }
  if (!match || !match[1]) return null;

  const location = match[1].replace(WEATHER_TRAILING_TIME_RE, '').trim();
  if (!location || /^(the|a|an|my|here)$/i.test(location)) return null;
  return location;
}
