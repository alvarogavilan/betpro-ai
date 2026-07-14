const DEFAULT_SPORT_KEYS = Object.freeze([
  'soccer_brazil_campeonato',
  'soccer_usa_mls',
  'soccer_china_superleague',
  'soccer_japan_j_league',
  'soccer_korea_kleague1',
  'soccer_sweden_allsvenskan',
  'soccer_norway_eliteserien'
]);
const DEFAULT_MAX_REQUESTS = 5;
const MAX_PREMATCH_WINDOW_MS = 24 * 60 * 60 * 1000;

function clean(value) { return String(value || '').trim(); }
function boundedInteger(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}
function configuredSportKey(url) {
  try {
    const match = new URL(url).pathname.match(/\/sports\/([^/]+)\/odds\/?$/i);
    return match ? decodeURIComponent(match[1]) : null;
  } catch (_) { return null; }
}
function sportKeys(env = {}, configuredUrl = '') {
  const configured = configuredSportKey(configuredUrl);
  const explicit = clean(env.BETPRO_THE_ODDS_API_SPORT_KEYS)
    .split(',').map(clean).filter(key => key.startsWith('soccer_'));
  const ordered = [configured, ...explicit, ...DEFAULT_SPORT_KEYS].filter(Boolean);
  return [...new Set(ordered)].slice(0, boundedInteger(env.BETPRO_THE_ODDS_API_MAX_SPORT_REQUESTS, DEFAULT_MAX_REQUESTS, 1, 8));
}
function sportUrl(configuredUrl, sportKey, nowMs = Date.now()) {
  const url = new URL(configuredUrl);
  url.pathname = url.pathname.replace(/\/sports\/[^/]+\/odds\/?$/i, `/sports/${encodeURIComponent(sportKey)}/odds`);
  url.searchParams.set('commenceTimeFrom', new Date(nowMs).toISOString());
  url.searchParams.set('commenceTimeTo', new Date(nowMs + MAX_PREMATCH_WINDOW_MS).toISOString());
  return url.toString();
}
function withinWindow(event, nowMs = Date.now()) {
  const kickoff = Date.parse(event?.commence_time || '');
  return Number.isFinite(kickoff) && kickoff > nowMs && kickoff <= nowMs + MAX_PREMATCH_WINDOW_MS;
}
async function fetchFootballCatalog({ env = {}, configuredUrl, fetchJson, nowMs = Date.now() }) {
  const keys = sportKeys(env, configuredUrl);
  const events = new Map();
  const attempts = [];
  for (const key of keys) {
    const url = sportUrl(configuredUrl, key, nowMs);
    try {
      const rows = await fetchJson(url);
      const accepted = Array.isArray(rows) ? rows.filter(row => withinWindow(row, nowMs)) : [];
      for (const row of accepted) if (row?.id && !events.has(String(row.id))) events.set(String(row.id), row);
      attempts.push({ sportKey: key, ok: true, events: accepted.length });
    } catch (error) {
      attempts.push({ sportKey: key, ok: false, events: 0, error: String(error?.message || error) });
    }
  }
  if (!attempts.some(attempt => attempt.ok)) throw new Error('the_odds_api_catalog_all_requests_failed');
  return { events: [...events.values()], attempts, sportKeys: keys, windowHours: 24 };
}

module.exports = { DEFAULT_SPORT_KEYS, DEFAULT_MAX_REQUESTS, MAX_PREMATCH_WINDOW_MS, configuredSportKey, sportKeys, sportUrl, withinWindow, fetchFootballCatalog };
