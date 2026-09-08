import backpressure from '../intelligence/api-football-backpressure.js';
import radarAdapter from '../intelligence/api-football-live-radar-adapter.js';
import liveAdapter from '../ingestion/odds-api-io-live-consensus-prefetch-v85.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';

const { requestApiFootballRows, apiFootballRateSnapshot } = backpressure;
const { buildApiFootballLiveRadar } = radarAdapter;
const { matchLiveEvent, fixtureSquadIdentityCompatible } = liveAdapter;

const LIVE_STATUS_SHORTS = new Set(['1H','HT','2H','ET','BT','P','SUSP','INT','LIVE']);
const MAX_RECOVERY_DATES = 2;
const MAX_RECOVERED_EVENTS = 20;
const MAX_COVERAGE_DIAGNOSTICS = 20;
const RATE_STATE_HOLD_MS = 60_250;

function apiFootballKey(env = {}) {
  return String(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY || '').trim();
}

function utcDateKey(value) {
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value || ''));
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().slice(0,10);
}

function catalogRecoveryDates(catalogEvents = [], nowMs = Date.now()) {
  const dates = [];
  const seen = new Set();
  const push = value => {
    const key = utcDateKey(value);
    if (!key || seen.has(key) || dates.length >= MAX_RECOVERY_DATES) return;
    seen.add(key);
    dates.push(key);
  };
  push(new Date(nowMs));
  for (const event of Array.isArray(catalogEvents) ? catalogEvents : []) {
    push(event?.startsAt || event?.date || event?.kickoff || event?.startTime);
  }
  return dates;
}

function fixtureStatusShort(fixture = {}) {
  return String(fixture?.fixture?.status?.short || '').trim().toUpperCase();
}

function liveFixtureRow(fixture = {}) {
  return LIVE_STATUS_SHORTS.has(fixtureStatusShort(fixture));
}

function activeRateLimitState(nowMs = Date.now(), snapshot = apiFootballRateSnapshot()) {
  const remaining = Number(snapshot?.remaining);
  const windowStartedAt = Number(snapshot?.windowStartedAt);
  return Number.isFinite(remaining)
    && remaining <= 0
    && Number.isFinite(windowStartedAt)
    && windowStartedAt > 0
    && nowMs - windowStartedAt < RATE_STATE_HOLD_MS;
}

function fixtureToRadarEvent(fixture = {}) {
  return {
    fixtureId: fixture?.fixture?.id ?? null,
    competitionId: fixture?.league?.id ?? null,
    homeTeamId: fixture?.teams?.home?.id ?? null,
    awayTeamId: fixture?.teams?.away?.id ?? null,
    status: fixture?.fixture?.status?.short ?? null,
    minute: fixture?.fixture?.status?.elapsed ?? null,
    competition: fixture?.league?.name ?? null,
    homeTeam: fixture?.teams?.home?.name ?? null,
    awayTeam: fixture?.teams?.away?.name ?? null,
    scoreline: `${fixture?.goals?.home ?? 0}-${fixture?.goals?.away ?? 0}`,
    statisticsError: 'LIVE_STATS_DEFERRED',
    radar: buildApiFootballLiveRadar({ fixture, statistics: [] })
  };
}

function liveDateCandidateEvents(rows = [], limit = MAX_RECOVERED_EVENTS) {
  const events = [];
  const seenFixtures = new Set();
  const boundedLimit = Math.max(1, Math.min(MAX_RECOVERED_EVENTS, Number(limit) || MAX_RECOVERED_EVENTS));
  for (const fixture of Array.isArray(rows) ? rows : []) {
    if (!liveFixtureRow(fixture)) continue;
    const event = fixtureToRadarEvent(fixture);
    if (!event.fixtureId || seenFixtures.has(String(event.fixtureId))) continue;
    seenFixtures.add(String(event.fixtureId));
    events.push(event);
    if (events.length >= boundedLimit) break;
  }
  return events;
}

function squadCompatibleCatalog(event = {}, catalogEvents = []) {
  return (Array.isArray(catalogEvents) ? catalogEvents : []).filter(catalogEvent => fixtureSquadIdentityCompatible(event, catalogEvent));
}

function matchCatalogCoverageAcrossDateRows(rows = [], catalogEvents = [], limit = MAX_COVERAGE_DIAGNOSTICS) {
  const diagnostics = [];
  const seenFixtures = new Set();
  const max = Math.max(1, Math.min(MAX_COVERAGE_DIAGNOSTICS, Number(limit) || MAX_COVERAGE_DIAGNOSTICS));
  for (const fixture of Array.isArray(rows) ? rows : []) {
    const event = fixtureToRadarEvent(fixture);
    if (!event.fixtureId || seenFixtures.has(String(event.fixtureId))) continue;
    const compatibleCatalog = squadCompatibleCatalog(event, catalogEvents);
    if (!compatibleCatalog.length) continue;
    const match = matchLiveEvent(event, compatibleCatalog);
    if (match?.matched !== true) continue;
    seenFixtures.add(String(event.fixtureId));
    diagnostics.push({
      fixtureId: event.fixtureId,
      homeTeam: event.homeTeam,
      awayTeam: event.awayTeam,
      competition: event.competition,
      status: fixtureStatusShort(fixture) || null,
      minute: event.minute,
      liveEligible: liveFixtureRow(fixture),
      eventId: String(match?.event?.id || ''),
      strategy: match?.strategy || null,
      score: Number.isFinite(match?.score) ? match.score : null
    });
    if (diagnostics.length >= max) break;
  }
  return diagnostics;
}

function matchCatalogBackedFixtures(rows = [], catalogEvents = [], limit = MAX_RECOVERED_EVENTS) {
  const matched = [];
  const seenFixtures = new Set();
  const diagnostics = [];
  for (const fixture of Array.isArray(rows) ? rows : []) {
    if (!liveFixtureRow(fixture)) continue;
    const event = fixtureToRadarEvent(fixture);
    if (!event.fixtureId || seenFixtures.has(String(event.fixtureId))) continue;
    const compatibleCatalog = squadCompatibleCatalog(event, catalogEvents);
    if (!compatibleCatalog.length) {
      diagnostics.push({ fixtureId:event.fixtureId,homeTeam:event.homeTeam,awayTeam:event.awayTeam,matched:false,eventId:null,reason:'BET365_LIVE_SQUAD_IDENTITY_MISMATCH',strategy:null,score:null });
      continue;
    }
    const match = matchLiveEvent(event, compatibleCatalog);
    diagnostics.push({
      fixtureId: event.fixtureId,
      homeTeam: event.homeTeam,
      awayTeam: event.awayTeam,
      matched: match?.matched === true,
      eventId: match?.matched === true ? String(match?.event?.id || '') : null,
      reason: match?.reason || null,
      strategy: match?.strategy || null,
      score: Number.isFinite(match?.score) ? match.score : null
    });
    if (match?.matched !== true) continue;
    seenFixtures.add(String(event.fixtureId));
    matched.push(event);
    if (matched.length >= Math.max(1, Math.min(MAX_RECOVERED_EVENTS, Number(limit) || MAX_RECOVERED_EVENTS))) break;
  }
  return { events: matched, matches: diagnostics };
}

async function recoverApiFootballLiveEventsFromBet365Catalog(env = {}, catalogEvents = [], options = {}) {
  const catalog = Array.isArray(catalogEvents) ? catalogEvents : [];
  const limit = Math.max(1, Math.min(MAX_RECOVERED_EVENTS, Number(options.limit) || MAX_RECOVERED_EVENTS));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const diagnostics = {
    attempted: false,
    source: 'bet365_live_catalog_to_api_football_date_fixtures_v3',
    catalogEvents: catalog.length,
    dates: [],
    requests: 0,
    rowsReceived: 0,
    liveRowsReceived: 0,
    dateRowCatalogMatches: [],
    dateRowCatalogMatchedEvents: 0,
    recoveredEvents: 0,
    downstreamBet365VerificationRequired: true,
    failed: [],
    matches: [],
    failClosed: true
  };
  if (!catalog.length) return { events: [], diagnostics: { ...diagnostics, reason: 'BET365_LIVE_CATALOG_EMPTY' } };
  const key = apiFootballKey(env);
  if (!key) return { events: [], diagnostics: { ...diagnostics, reason: 'API_FOOTBALL_KEY_MISSING' } };
  if (activeRateLimitState(nowMs)) return { events: [], diagnostics: { ...diagnostics, reason: 'API_FOOTBALL_RATE_LIMIT_STATE_ACTIVE' } };
  const fetchImpl = options.fetchImpl || fetch;
  const requestRows = options.requestRows || requestApiFootballRows;
  const apiBase = resolveApiFootballBaseUrl(env);
  const dates = catalogRecoveryDates(catalog, nowMs);
  diagnostics.attempted = true;
  diagnostics.dates = dates;
  const rows = [];
  for (const date of dates) {
    try {
      const responseRows = await requestRows({
        url: `${apiBase}/fixtures?date=${encodeURIComponent(date)}`,
        headers: { 'x-apisports-key': key },
        fetchImpl,
        store: env?.LIVE_KV,
        lane: 'live'
      });
      diagnostics.requests += 1;
      diagnostics.rowsReceived += Array.isArray(responseRows) ? responseRows.length : 0;
      rows.push(...(Array.isArray(responseRows) ? responseRows : []));
    } catch (error) {
      diagnostics.failed.push({ date, error: String(error?.message || error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]') });
      if (/too many requests|rate.?limit|requests per minute/i.test(String(error?.message || error))) break;
    }
  }
  const liveCandidates = liveDateCandidateEvents(rows, limit);
  diagnostics.liveRowsReceived = rows.filter(liveFixtureRow).length;
  diagnostics.dateRowCatalogMatches = matchCatalogCoverageAcrossDateRows(rows, catalog, MAX_COVERAGE_DIAGNOSTICS);
  diagnostics.dateRowCatalogMatchedEvents = new Set(diagnostics.dateRowCatalogMatches.map(item => item.eventId).filter(Boolean)).size;
  const matched = matchCatalogBackedFixtures(rows, catalog, limit);
  diagnostics.matches = matched.matches;
  diagnostics.recoveredEvents = liveCandidates.length;
  if (liveCandidates.length) {
    diagnostics.reason = matched.events.length ? null : 'API_FOOTBALL_LIVE_DATE_CANDIDATES_REQUIRE_DOWNSTREAM_BET365_VERIFY';
  } else if (diagnostics.dateRowCatalogMatches.length) {
    diagnostics.reason = 'BET365_CATALOG_FIXTURE_FOUND_BUT_NOT_LIVE_IN_API_FOOTBALL';
  } else {
    diagnostics.reason = 'BET365_CATALOG_FIXTURE_NOT_COVERED_IN_API_FOOTBALL_DATE_ROWS';
  }
  return { events: liveCandidates, diagnostics };
}

export { LIVE_STATUS_SHORTS, MAX_RECOVERY_DATES, MAX_RECOVERED_EVENTS, MAX_COVERAGE_DIAGNOSTICS, RATE_STATE_HOLD_MS, utcDateKey, catalogRecoveryDates, fixtureStatusShort, liveFixtureRow, activeRateLimitState, fixtureToRadarEvent, liveDateCandidateEvents, squadCompatibleCatalog, matchCatalogCoverageAcrossDateRows, matchCatalogBackedFixtures, recoverApiFootballLiveEventsFromBet365Catalog };
export default { recoverApiFootballLiveEventsFromBet365Catalog };
