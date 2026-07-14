const BASE_URL = 'https://api.odds-api.io/v3';
const MAX_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;

function clean(value) { return String(value || '').trim(); }
function nowIso(nowMs = Date.now()) { return new Date(nowMs).toISOString(); }
function requireKey(env = {}) {
  const key = clean(env.BETPRO_ODDS_API_IO_KEY);
  if (!key) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');
  return key;
}
function apiUrl(path, params = {}) {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  return url.toString();
}
async function fetchJson(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { headers: { accept: 'application/json' } });
  if (!response?.ok) throw new Error(`odds_api_io_http_${response?.status || 'unknown'}`);
  return response.json().catch(() => { throw new Error('odds_api_io_invalid_json'); });
}
function insidePrematchWindow(event, nowMs = Date.now()) {
  const kickoffMs = Date.parse(event?.date || '');
  const untilKickoff = kickoffMs - nowMs;
  return Number.isFinite(kickoffMs) && untilKickoff >= 0 && untilKickoff <= MAX_PREMATCH_HORIZON_MS;
}
function normalizeCatalogEvent(event = {}) {
  return {
    id: clean(event.id),
    sport: 'football',
    competition: clean(event.league?.name || event.league || ''),
    startsAt: event.date,
    homeTeam: clean(event.home),
    awayTeam: clean(event.away),
    status: 'scheduled'
  };
}
async function fetchBet365PrematchEvents(env = {}, fetchImpl = fetch, nowMs = Date.now()) {
  const apiKey = requireKey(env);
  const limit = Math.max(1, Math.min(50, Number(env.BETPRO_ODDS_API_IO_EVENT_LIMIT || 20)));
  const payload = await fetchJson(apiUrl('/events', { apiKey, sport: 'football', status: 'pending', limit }), fetchImpl);
  if (!Array.isArray(payload)) throw new Error('odds_api_io_invalid_events_response');
  return payload.filter(event => insidePrematchWindow(event, nowMs)).map(normalizeCatalogEvent);
}
function normalizeMoneyline(event, payload, nowMs = Date.now()) {
  const markets = payload?.bookmakers?.Bet365;
  if (!Array.isArray(markets)) return [];
  const market = markets.find(item => clean(item?.name).toUpperCase() === 'ML');
  const row = Array.isArray(market?.odds) ? market.odds[0] : null;
  const updatedAt = market?.updatedAt || payload?.updatedAt || null;
  const ageMs = nowMs - Date.parse(updatedAt || '');
  if (!row || !Number.isFinite(ageMs) || ageMs < 0 || ageMs > MAX_QUOTE_AGE_MS) return [];
  return ['home', 'draw', 'away'].map(selection => ({
    market: 'match_winner', selection, decimalOdd: Number(row[selection]), bookmaker: 'Bet365', timestamp: updatedAt
  })).filter(quote => Number.isFinite(quote.decimalOdd) && quote.decimalOdd > 1);
}
async function fetchBet365PrematchFeed(env = {}, fetchImpl = fetch, nowMs = Date.now()) {
  const apiKey = requireKey(env);
  const candidates = await fetchBet365PrematchEvents(env, fetchImpl, nowMs);
  const events = [];
  for (const event of candidates) {
    const oddsPayload = await fetchJson(apiUrl('/odds', { apiKey, eventId: event.id, bookmakers: 'Bet365' }), fetchImpl);
    const odds = normalizeMoneyline(event, oddsPayload, nowMs);
    if (odds.length) events.push({ ...event, odds });
  }
  return { source: 'odds-api-io-bet365', fetchedAt: nowIso(nowMs), events };
}
function providerStatus(env = {}) {
  return { providerId:'odds-api-io-bet365', configured:!!clean(env.BETPRO_ODDS_API_IO_KEY), bookmaker:'Bet365', sport:'football', prematchHorizonHours:24, maxQuoteAgeMinutes:15, externalEffects:false };
}

module.exports = { BASE_URL, MAX_PREMATCH_HORIZON_MS, MAX_QUOTE_AGE_MS, fetchBet365PrematchEvents, fetchBet365PrematchFeed, normalizeCatalogEvent, normalizeMoneyline, insidePrematchWindow, providerStatus };
