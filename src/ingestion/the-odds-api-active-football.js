const { fromTheOddsApi } = require('./provider-adapters');

const BASE_URL = 'https://api.the-odds-api.com/v4';
const MAX_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const MAX_KICKOFF_SKEW_MS = 10 * 60 * 1000;
const DEFAULT_SPORT_SCAN_LIMIT = 40;
const DEFAULT_ODDS_SPORT_LIMIT = 5;
const DEFAULT_DISCOVERY_DELAY_MS = 200;
const DEFAULT_DISCOVERY_CONCURRENCY = 4;
const MAX_EXPLICIT_BOOKMAKERS = 10;
const CLUB_NOISE = /\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g;
const COMPETITION_NOISE = new Set(['soccer','football','futbol','league','liga','division','división','primera','premier','championship','cup','copa','women','womens','men','mens']);

function clean(value) { return String(value || '').trim(); }
function csv(value) { return clean(value).split(',').map(clean).filter(Boolean); }
function bounded(value, fallback, max) { const n = Number(value); return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : fallback; }
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function withQuery(path, params = {}) { const url = new URL(`${BASE_URL}${path}`); for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value); return url.toString(); }
function oddsSourceParams(env = {}) {
  const explicit = [...new Set(csv(env.BETPRO_THE_ODDS_API_BOOKMAKERS).map(value => value.toLowerCase()))].slice(0, MAX_EXPLICIT_BOOKMAKERS);
  return explicit.length ? { bookmakers:explicit.join(',') } : { regions:env.BETPRO_THE_ODDS_API_REGIONS || 'eu' };
}
async function fetchJson(url, fetchImpl = fetch) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetchImpl(url, { headers:{ accept:'application/json' } });
    if (response?.ok) return response.json().catch(() => { throw new Error('provider_invalid_json'); });
    if (response?.status === 429 && attempt === 0) {
      const retryAfterSeconds = Number(response?.headers?.get?.('retry-after'));
      const retryDelayMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? Math.min(retryAfterSeconds * 1000, 2000) : 500;
      await sleep(retryDelayMs);
      continue;
    }
    throw new Error(`provider_http_${response?.status || 'unknown'}`);
  }
  throw new Error('provider_http_429');
}
function footballSport(row = {}) { return row.active === true && row.has_outrights !== true && (clean(row.group).toLowerCase() === 'soccer' || clean(row.key).startsWith('soccer_')); }
function withinWindow(event = {}, nowMs = Date.now()) { const kickoff = Date.parse(event.commence_time || ''); const delta = kickoff - nowMs; return Number.isFinite(kickoff) && delta >= 0 && delta <= MAX_PREMATCH_HORIZON_MS; }
function normalizeEventCandidate(event = {}, sport = {}) {
  return {
    id:clean(event.id),
    sport:'football',
    competition:clean(event.sport_title || sport.title || sport.description || sport.key),
    startsAt:event.commence_time,
    homeTeam:clean(event.home_team),
    awayTeam:clean(event.away_team),
    status:'scheduled',
    odds:[]
  };
}
function canonicalTeam(value) {
  return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(CLUB_NOISE, ' ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
function distinctiveTokens(value) { return canonicalTeam(value).split(' ').filter(token => token.length >= 5); }
function teamCompatible(left, right) {
  const a = canonicalTeam(left), b = canonicalTeam(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const aTokens = distinctiveTokens(a), bTokens = distinctiveTokens(b);
  if (!aTokens.length || !bTokens.length) return false;
  const smaller = aTokens.length <= bTokens.length ? aTokens : bTokens;
  const larger = aTokens.length <= bTokens.length ? bTokens : aTokens;
  if (smaller.length === 1 && smaller[0].length < 7) return false;
  return smaller.every(token => larger.includes(token));
}
function competitionTokens(value) {
  return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(token => token.length >= 3 && !COMPETITION_NOISE.has(token));
}
function targetCompetition(event = {}) { return event.competition || event.league?.name || event.league || ''; }
function sportSearchText(sport = {}) { return [sport.key, sport.title, sport.description, sport.group].map(clean).join(' '); }
function targetSportScore(sport = {}, targetEvents = []) {
  const haystack = new Set(competitionTokens(sportSearchText(sport)));
  let best = 0;
  for (const event of Array.isArray(targetEvents) ? targetEvents : []) {
    const tokens = competitionTokens(targetCompetition(event));
    if (!tokens.length) continue;
    const matched = tokens.filter(token => haystack.has(token)).length;
    const score = matched * 100 + (matched === tokens.length ? 25 : 0);
    if (score > best) best = score;
  }
  return best;
}
function prioritizeFootballSports(sports = [], targetEvents = []) {
  const rows = Array.isArray(sports) ? [...sports] : [];
  if (!Array.isArray(targetEvents) || !targetEvents.length) return rows;
  return rows.sort((a, b) => targetSportScore(b, targetEvents) - targetSportScore(a, targetEvents) || clean(a.key).localeCompare(clean(b.key)));
}
function sameFixture(event = {}, target = {}) {
  const eventHome = event.home_team || event.homeTeam || event.home;
  const eventAway = event.away_team || event.awayTeam || event.away;
  const targetHome = target.homeTeam || target.home || target.home_team;
  const targetAway = target.awayTeam || target.away || target.away_team;
  const eventKickoff = Date.parse(event.commence_time || event.startsAt || event.date || '');
  const targetKickoff = Date.parse(target.startsAt || target.kickoff || target.date || '');
  return teamCompatible(eventHome, targetHome) && teamCompatible(eventAway, targetAway) && Number.isFinite(eventKickoff) && Number.isFinite(targetKickoff) && Math.abs(eventKickoff - targetKickoff) <= MAX_KICKOFF_SKEW_MS;
}
function overlapCount(events = [], targets = []) {
  if (!Array.isArray(targets) || !targets.length) return 0;
  return events.reduce((count, event) => count + (targets.some(target => sameFixture(event, target)) ? 1 : 0), 0);
}
function resolveDiscoveryLimits(env = {}, targetEvents = []) {
  const guidedByBet365Catalog = Array.isArray(targetEvents) && targetEvents.length > 0;
  return {
    scanLimit: guidedByBet365Catalog ? DEFAULT_SPORT_SCAN_LIMIT : bounded(env.BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT, DEFAULT_SPORT_SCAN_LIMIT, 40),
    oddsSportLimit: guidedByBet365Catalog ? DEFAULT_ODDS_SPORT_LIMIT : bounded(env.BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT, DEFAULT_ODDS_SPORT_LIMIT, 5),
    guidedByBet365Catalog
  };
}
async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await mapper(items[index], index);
    }
  }
  await Promise.all(Array.from({ length:Math.min(concurrency, items.length) }, () => worker()));
  return results;
}
async function fetchOddsForSport({ sportKey, apiKey, env, from, to, fetchImpl }) {
  const baseParams = { apiKey, ...oddsSourceParams(env), markets:env.BETPRO_THE_ODDS_API_MARKETS || 'h2h', oddsFormat:'decimal' };
  try {
    const rows = await fetchJson(withQuery(`/sports/${encodeURIComponent(sportKey)}/odds/`, { ...baseParams, commenceTimeFrom:from, commenceTimeTo:to }), fetchImpl);
    return { rows, fallbackWithoutRemoteWindow:false };
  } catch (error) {
    if (clean(error?.message || error) !== 'provider_http_422') throw error;
    const rows = await fetchJson(withQuery(`/sports/${encodeURIComponent(sportKey)}/odds/`, baseParams), fetchImpl);
    return { rows, fallbackWithoutRemoteWindow:true };
  }
}

async function fetchActiveTheOddsApiFootball(env = {}, fetchImpl = fetch, nowMs = Date.now(), targetEvents = []) {
  const apiKey = clean(env.BETPRO_THE_ODDS_API_KEY);
  if (!apiKey) throw new Error('provider_missing_env_BETPRO_THE_ODDS_API_KEY');
  const from = new Date(nowMs).toISOString();
  const to = new Date(nowMs + MAX_PREMATCH_HORIZON_MS).toISOString();
  const { scanLimit, oddsSportLimit, guidedByBet365Catalog } = resolveDiscoveryLimits(env, targetEvents);
  const discoveryDelayMs = bounded(env.BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS, DEFAULT_DISCOVERY_DELAY_MS, 2000);
  const discoveryConcurrency = bounded(env.BETPRO_THE_ODDS_API_DISCOVERY_CONCURRENCY, DEFAULT_DISCOVERY_CONCURRENCY, 8);
  const sports = await fetchJson(withQuery('/sports/', { apiKey }), fetchImpl);
  if (!Array.isArray(sports)) throw new Error('provider_invalid_response');
  const allFootball = sports.filter(footballSport);
  const football = prioritizeFootballSports(allFootball, targetEvents).slice(0, scanLimit);
  const eventRows = await mapWithConcurrency(football, discoveryConcurrency, async sport => {
    try {
      const events = await fetchJson(withQuery(`/sports/${encodeURIComponent(sport.key)}/events`, { apiKey }), fetchImpl);
      const eligible = Array.isArray(events) ? events.filter(event => withinWindow(event, nowMs)) : [];
      return { sport, events:eligible, overlap:overlapCount(eligible, targetEvents), error:null };
    } catch (error) {
      return { sport, events:[], overlap:0, error:clean(error?.message || error) };
    }
  });
  const eligibleRows = eventRows.filter(row => row.events.length);
  const overlappingRows = eligibleRows.filter(row => row.overlap > 0);
  const candidateRows = overlappingRows.length ? overlappingRows : eligibleRows;
  const selected = candidateRows.sort((a,b) => b.overlap - a.overlap || b.events.length - a.events.length || a.sport.key.localeCompare(b.sport.key)).slice(0, oddsSportLimit);
  if (!selected.length) return { source:'the-odds-api', fetchedAt:new Date(nowMs).toISOString(), events:[], eventCandidates:[], discovery:{ activeFootballSports:allFootball.length, sportsScanned:eventRows.length, sportsInside24h:0, oddsSportsRequested:0, eventCandidates:0, targetEvents:Array.isArray(targetEvents)?targetEvents.length:0, overlappingSports:0, overlappingEvents:0, prioritizedSportKeys:football.slice(0,5).map(row=>row.key), eventRequestFailures:eventRows.filter(row=>row.error).map(row=>({ sportKey:row.sport.key,error:row.error })), discoveryConcurrency, scanLimit, oddsSportLimit, guidedByBet365Catalog } };
  const eventCandidates = selected.flatMap(({ sport, events }) => events.map(event => normalizeEventCandidate(event, sport))).filter(event => event.id && event.homeTeam && event.awayTeam && event.startsAt);
  const oddsPayloads = [], successfulSportKeys = [], oddsRequestFailures = [], oddsWindowFallbackSportKeys = [];
  for (let index = 0; index < selected.length; index++) {
    if (index > 0) await sleep(discoveryDelayMs);
    const { sport } = selected[index];
    try {
      const result = await fetchOddsForSport({ sportKey:sport.key, apiKey, env, from, to, fetchImpl });
      oddsPayloads.push(result.rows);
      successfulSportKeys.push(sport.key);
      if (result.fallbackWithoutRemoteWindow) oddsWindowFallbackSportKeys.push(sport.key);
    } catch (error) {
      oddsRequestFailures.push({ sportKey:sport.key, error:clean(error?.message || error) });
    }
  }
  const combined = oddsPayloads.flatMap(rows => Array.isArray(rows) ? rows : []).filter(event => clean(event.sport_key).startsWith('soccer_') && withinWindow(event, nowMs));
  const normalized = fromTheOddsApi(combined, { provider:'the-odds-api' });
  return {
    ...normalized,
    events: normalized.events.map(event => ({ ...event, sport:'football' })),
    eventCandidates,
    discovery:{ activeFootballSports:allFootball.length, sportsScanned:eventRows.length, sportsInside24h:eligibleRows.length, oddsSportsRequested:selected.length, eventCandidates:eventCandidates.length, selectedSportKeys:selected.map(row=>row.sport.key), prioritizedSportKeys:football.slice(0,5).map(row=>row.key), successfulSportKeys, oddsRequestFailures, oddsWindowFallbackSportKeys, eventRequestFailures:eventRows.filter(row=>row.error).map(row=>({ sportKey:row.sport.key,error:row.error })), targetEvents:Array.isArray(targetEvents)?targetEvents.length:0, overlappingSports:overlappingRows.length, overlappingEvents:selected.reduce((sum,row)=>sum+row.overlap,0), guidedByBet365:overlappingRows.length>0, guidedByBet365Catalog, requestMode:'bounded_parallel_event_discovery_sequential_odds_window_fallback', discoveryDelayMs, discoveryConcurrency, scanLimit, oddsSportLimit }
  };
}

module.exports = { BASE_URL, MAX_PREMATCH_HORIZON_MS, MAX_KICKOFF_SKEW_MS, DEFAULT_SPORT_SCAN_LIMIT, DEFAULT_ODDS_SPORT_LIMIT, DEFAULT_DISCOVERY_DELAY_MS, DEFAULT_DISCOVERY_CONCURRENCY, MAX_EXPLICIT_BOOKMAKERS, CLUB_NOISE, footballSport, withinWindow, normalizeEventCandidate, canonicalTeam, distinctiveTokens, teamCompatible, competitionTokens, targetSportScore, prioritizeFootballSports, sameFixture, overlapCount, resolveDiscoveryLimits, mapWithConcurrency, oddsSourceParams, fetchOddsForSport, fetchActiveTheOddsApiFootball };
