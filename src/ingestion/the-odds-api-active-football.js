const { fromTheOddsApi } = require('./provider-adapters');

const BASE_URL = 'https://api.the-odds-api.com/v4';
const MAX_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const DEFAULT_SPORT_SCAN_LIMIT = 24;
const DEFAULT_ODDS_SPORT_LIMIT = 3;

function clean(value) { return String(value || '').trim(); }
function bounded(value, fallback, max) { const n = Number(value); return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : fallback; }
function withQuery(path, params = {}) { const url = new URL(`${BASE_URL}${path}`); for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value); return url.toString(); }
async function fetchJson(url, fetchImpl = fetch) { const response = await fetchImpl(url, { headers:{ accept:'application/json' } }); if (!response?.ok) throw new Error(`provider_http_${response?.status || 'unknown'}`); return response.json().catch(() => { throw new Error('provider_invalid_json'); }); }
function footballSport(row = {}) { return row.active === true && row.has_outrights !== true && (clean(row.group).toLowerCase() === 'soccer' || clean(row.key).startsWith('soccer_')); }
function withinWindow(event = {}, nowMs = Date.now()) { const kickoff = Date.parse(event.commence_time || ''); const delta = kickoff - nowMs; return Number.isFinite(kickoff) && delta >= 0 && delta <= MAX_PREMATCH_HORIZON_MS; }

async function fetchActiveTheOddsApiFootball(env = {}, fetchImpl = fetch, nowMs = Date.now()) {
  const apiKey = clean(env.BETPRO_THE_ODDS_API_KEY);
  if (!apiKey) throw new Error('provider_missing_env_BETPRO_THE_ODDS_API_KEY');
  const from = new Date(nowMs).toISOString();
  const to = new Date(nowMs + MAX_PREMATCH_HORIZON_MS).toISOString();
  const scanLimit = bounded(env.BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT, DEFAULT_SPORT_SCAN_LIMIT, 40);
  const oddsSportLimit = bounded(env.BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT, DEFAULT_ODDS_SPORT_LIMIT, 5);
  const sports = await fetchJson(withQuery('/sports/', { apiKey }), fetchImpl);
  if (!Array.isArray(sports)) throw new Error('provider_invalid_response');
  const football = sports.filter(footballSport).slice(0, scanLimit);
  const eventRows = await Promise.all(football.map(async sport => {
    const events = await fetchJson(withQuery(`/sports/${encodeURIComponent(sport.key)}/events`, { apiKey, commenceTimeFrom:from, commenceTimeTo:to }), fetchImpl);
    return { sport, events:Array.isArray(events) ? events.filter(event => withinWindow(event, nowMs)) : [] };
  }));
  const selected = eventRows.filter(row => row.events.length).sort((a,b) => b.events.length - a.events.length || a.sport.key.localeCompare(b.sport.key)).slice(0, oddsSportLimit);
  if (!selected.length) return { source:'the-odds-api', fetchedAt:new Date(nowMs).toISOString(), events:[], discovery:{ activeFootballSports:football.length, sportsInside24h:0, oddsSportsRequested:0 } };
  const oddsPayloads = await Promise.all(selected.map(({ sport }) => fetchJson(withQuery(`/sports/${encodeURIComponent(sport.key)}/odds/`, {
    apiKey,
    regions:env.BETPRO_THE_ODDS_API_REGIONS || 'eu',
    markets:env.BETPRO_THE_ODDS_API_MARKETS || 'h2h',
    oddsFormat:'decimal',
    commenceTimeFrom:from,
    commenceTimeTo:to
  }), fetchImpl)));
  const combined = oddsPayloads.flatMap(rows => Array.isArray(rows) ? rows : []).filter(event => clean(event.sport_key).startsWith('soccer_') && withinWindow(event, nowMs));
  const normalized = fromTheOddsApi(combined, { provider:'the-odds-api' });
  return {
    ...normalized,
    events: normalized.events.map(event => ({ ...event, sport:'football' })),
    discovery:{ activeFootballSports:football.length, sportsInside24h:eventRows.filter(row => row.events.length).length, oddsSportsRequested:selected.length, selectedSportKeys:selected.map(row => row.sport.key) }
  };
}

module.exports = { BASE_URL, MAX_PREMATCH_HORIZON_MS, footballSport, withinWindow, fetchActiveTheOddsApiFootball };
