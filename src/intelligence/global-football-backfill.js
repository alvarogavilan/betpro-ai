import { memoryStore } from '../services/memory-service.js';
import { upsertLibraryEntity } from './football-library.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';

const MODEL = 'global-football-backfill-v1';
const PROVIDER = 'api-football';
const MIN_SEASONS = 2;
const DEFAULT_PAGE_SIZE = 20;
const DEFAULT_MAX_REQUESTS = 25;
const BET365_NAMES = new Set(['bet365', 'bet 365']);

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function bool(value) { return value === true || String(value || '').toLowerCase() === 'true'; }
function nowIso() { return new Date().toISOString(); }
// 2026-08-09 (issue #837, CEO architectural directive): BETPRO_API_FOOTBALL_PROXY_BASE_URL is the
// one, unified control the CEO configures to route every real API-Football consumer through a
// dedicated fixed egress IP -- it always wins when set; this file's existing
// BETPRO_API_FOOTBALL_BASE_URL override keeps working unchanged as a fallback.
function apiBase(env = {}) { return resolveApiFootballBaseUrl(env, text(env.BETPRO_API_FOOTBALL_BASE_URL) || 'https://v3.football.api-sports.io'); }
function apiKey(env = {}) { return text(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY); }
function cursorKey(competitionId, season) { return `library:v1:backfill:${encodeURIComponent(competitionId)}:${encodeURIComponent(season)}`; }
function catalogKey() { return 'library:v1:competition-catalog'; }
function coverageKey(competitionId) { return `library:v1:competition-coverage:${encodeURIComponent(competitionId)}`; }

async function readJson(store, key, fallback = null) {
  const raw = await store.get(key);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

async function writeJson(store, key, value) {
  await store.put(key, JSON.stringify(value));
}

async function fetchJson(env, path, params = {}, fetchImpl = fetch) {
  const key = apiKey(env);
  if (!key) throw new Error('provider_missing_env_BETPRO_API_FOOTBALL_KEY');
  const url = new URL(path, apiBase(env));
  for (const [name, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(name, String(value));
  const response = await fetchImpl(url.toString(), { headers: { accept: 'application/json', 'x-apisports-key': key } });
  if (!response?.ok) throw new Error(`provider_http_${response?.status || 'unknown'}`);
  const payload = await response.json();
  if (!Array.isArray(payload?.response)) throw new Error('provider_invalid_response');
  return payload;
}

function seasonYears(row = {}) {
  return list(row.seasons).map(item => Number(item?.year)).filter(Number.isFinite).sort((a, b) => b - a);
}

function coverageCapabilities(row = {}) {
  const seasons = list(row.seasons);
  const latest = seasons[0]?.coverage || seasons.find(item => item?.coverage)?.coverage || {};
  const fixtures = object(latest.fixtures);
  return {
    fixtures: fixtures.events === true || fixtures.statistics_fixtures === true,
    lineups: fixtures.lineups === true,
    fixtureStatistics: fixtures.statistics_fixtures === true,
    playerStatistics: fixtures.statistics_players === true,
    players: latest.players === true,
    injuries: latest.injuries === true,
    standings: latest.standings === true,
    predictions: latest.predictions === true,
    odds: latest.odds === true
  };
}

function bookmakerNames(evidence = []) {
  return list(evidence).map(item => text(item?.bookmaker || item?.name || item)).filter(Boolean);
}

function hasBet365(evidence = []) {
  return bookmakerNames(evidence).some(name => BET365_NAMES.has(name.toLowerCase()));
}

function competitionPriority(entry = {}) {
  const capabilities = object(entry.capabilities);
  const depth = Number(entry.availableSeasons || 0);
  const coverageScore = ['fixtures', 'lineups', 'fixtureStatistics', 'playerStatistics', 'players', 'injuries', 'standings', 'odds']
    .reduce((score, key) => score + (capabilities[key] ? 1 : 0), 0);
  const minorLeagueBonus = entry.tier === 'minor' ? 20 : 0;
  const bet365Bonus = entry.bet365?.verified ? 40 : 0;
  return bet365Bonus + minorLeagueBonus + Math.min(20, depth * 2) + coverageScore * 3;
}

export function normalizeCompetition(row = {}, options = {}) {
  const league = object(row.league);
  const country = object(row.country);
  const seasons = seasonYears(row);
  const competitionId = `${PROVIDER}:league:${text(league.id)}`;
  const majorIds = new Set(list(options.majorLeagueIds).map(String));
  const tier = majorIds.has(String(league.id)) ? 'major' : 'minor';
  const bookmakerEvidence = list(options.bookmakerEvidence?.[league.id] || options.bookmakerEvidence?.[String(league.id)]);
  const entry = {
    model: MODEL,
    provider: PROVIDER,
    competitionId,
    externalId: text(league.id),
    name: text(league.name),
    type: text(league.type),
    country: text(country.name),
    countryCode: text(country.code) || null,
    logo: text(league.logo) || null,
    flag: text(country.flag) || null,
    tier,
    seasons,
    availableSeasons: seasons.length,
    baselineSeasons: seasons.slice(0, Math.max(MIN_SEASONS, Number(options.targetSeasons || MIN_SEASONS))),
    capabilities: coverageCapabilities(row),
    bet365: {
      verified: hasBet365(bookmakerEvidence),
      evidence: bookmakerNames(bookmakerEvidence),
      observedAt: bookmakerEvidence.length ? text(options.observedAt) || nowIso() : null
    },
    discoveredAt: text(options.discoveredAt) || nowIso()
  };
  entry.priorityScore = competitionPriority(entry);
  entry.eligible = entry.availableSeasons >= MIN_SEASONS && entry.capabilities.fixtures;
  entry.blockers = [
    ...(entry.availableSeasons < MIN_SEASONS ? ['INSUFFICIENT_SEASON_DEPTH'] : []),
    ...(!entry.capabilities.fixtures ? ['FIXTURE_COVERAGE_MISSING'] : []),
    ...(!entry.bet365.verified ? ['BET365_COVERAGE_UNVERIFIED'] : [])
  ];
  return entry;
}

export async function buildCompetitionCatalog(env = {}, options = {}) {
  const store = memoryStore(env);
  if (!store) throw new Error('football_library_kv_missing');
  const payload = options.payload || await fetchJson(env, '/leagues', {}, options.fetchImpl);
  const entries = payload.response.map(row => normalizeCompetition(row, options))
    .filter(entry => entry.externalId && entry.name)
    .sort((a, b) => b.priorityScore - a.priorityScore || a.name.localeCompare(b.name));
  const catalog = {
    model: MODEL,
    provider: PROVIDER,
    generatedAt: nowIso(),
    policy: {
      minimumSeasons: MIN_SEASONS,
      prioritizeMinorLeagues: true,
      requireObservedBet365Evidence: true,
      noMajorLeagueOnlyBias: true
    },
    metrics: {
      competitions: entries.length,
      eligibleForHistoricalBackfill: entries.filter(item => item.eligible).length,
      bet365Verified: entries.filter(item => item.bet365.verified).length,
      minorLeagues: entries.filter(item => item.tier === 'minor').length
    },
    competitions: entries
  };
  await writeJson(store, catalogKey(), catalog);
  for (const entry of entries) {
    await upsertLibraryEntity(env, {
      type: 'competition', provider: PROVIDER, externalId: entry.externalId,
      canonicalId: entry.competitionId, name: entry.name,
      data: entry, quality: entry.eligible ? 100 : 60, fetchedAt: catalog.generatedAt
    });
    for (const season of entry.seasons) await upsertLibraryEntity(env, {
      type: 'season', provider: PROVIDER, externalId: `${entry.externalId}:${season}`,
      canonicalId: `${entry.competitionId}:season:${season}`, competitionId: entry.competitionId,
      season: String(season), name: `${entry.name} ${season}`, data: { year: season }
    });
  }
  return catalog;
}

function fixtureEntity(row = {}, competitionId, season) {
  const fixture = object(row.fixture); const teams = object(row.teams); const goals = object(row.goals); const score = object(row.score);
  const homeId = `${PROVIDER}:team:${text(teams.home?.id)}`;
  const awayId = `${PROVIDER}:team:${text(teams.away?.id)}`;
  const refereeName = text(fixture.referee);
  const refereeId = refereeName ? `${PROVIDER}:referee-name:${refereeName.toLowerCase()}` : null;
  return {
    type: 'fixture', provider: PROVIDER, externalId: text(fixture.id),
    canonicalId: `${PROVIDER}:fixture:${text(fixture.id)}`, competitionId, season: String(season),
    name: `${text(teams.home?.name)} vs ${text(teams.away?.name)}`,
    observedAt: text(fixture.date) || nowIso(),
    data: {
      date: text(fixture.date), timestamp: fixture.timestamp ?? null, timezone: text(fixture.timezone) || null,
      venue: object(fixture.venue), status: object(fixture.status), refereeId, refereeName: refereeName || null,
      teamIds: [homeId, awayId], homeTeamId: homeId, awayTeamId: awayId,
      goals, score, round: text(row.league?.round) || null
    }
  };
}

async function persistFixtureBundle(env, row, competitionId, season) {
  const teams = object(row.teams);
  for (const side of ['home', 'away']) {
    const team = object(teams[side]);
    if (team.id) await upsertLibraryEntity(env, {
      type: 'team', provider: PROVIDER, externalId: text(team.id), canonicalId: `${PROVIDER}:team:${text(team.id)}`,
      competitionId, season: String(season), name: text(team.name), data: { logo: text(team.logo) || null, winner: team.winner ?? null }
    });
  }
  const fixture = fixtureEntity(row, competitionId, season);
  if (fixture.data.refereeId) await upsertLibraryEntity(env, {
    type: 'referee', provider: PROVIDER, externalId: fixture.data.refereeName,
    canonicalId: fixture.data.refereeId, name: fixture.data.refereeName,
    competitionId, season: String(season), data: { sourceIdentity: 'normalized_name' }
  });
  await upsertLibraryEntity(env, fixture);
  return fixture;
}

export async function runCompetitionBackfill(env = {}, input = {}, options = {}) {
  const store = memoryStore(env);
  if (!store) throw new Error('football_library_kv_missing');
  const competitionId = text(input.competitionId);
  const leagueId = text(input.leagueId || competitionId.split(':').pop());
  const seasons = list(input.seasons).map(Number).filter(Number.isFinite).slice(0, Number(input.targetSeasons || MIN_SEASONS));
  if (!competitionId || !leagueId || seasons.length < MIN_SEASONS) throw new Error('competition_and_two_seasons_required');
  const maxRequests = Math.max(1, Math.min(100, Number(input.maxRequests || DEFAULT_MAX_REQUESTS)));
  const pageSize = Math.max(1, Math.min(100, Number(input.pageSize || DEFAULT_PAGE_SIZE)));
  let requests = 0; let stored = 0; const progress = [];

  for (const season of seasons) {
    if (requests >= maxRequests) break;
    const key = cursorKey(competitionId, season);
    const cursor = await readJson(store, key, { page: 1, complete: false, stored: 0 });
    if (cursor.complete) { progress.push({ season, ...cursor }); continue; }
    const payload = await fetchJson(env, '/fixtures', { league: leagueId, season }, options.fetchImpl);
    requests++;
    const rows = payload.response.slice((cursor.page - 1) * pageSize, cursor.page * pageSize);
    for (const row of rows) { await persistFixtureBundle(env, row, competitionId, season); stored++; }
    const total = payload.response.length;
    const processed = Math.min(total, cursor.page * pageSize);
    const next = {
      model: MODEL, competitionId, leagueId, season, page: cursor.page + 1,
      total, processed, stored: Number(cursor.stored || 0) + rows.length,
      complete: processed >= total, updatedAt: nowIso(), lastError: null
    };
    await writeJson(store, key, next);
    progress.push(next);
  }

  const coverage = {
    model: MODEL, competitionId, leagueId, seasons, requests, stored,
    complete: progress.length === seasons.length && progress.every(item => item.complete),
    progress, updatedAt: nowIso(), safety: { telegram: false, x: false, betting: false, payments: false }
  };
  await writeJson(store, coverageKey(competitionId), coverage);
  return coverage;
}

export async function getCompetitionCatalog(env = {}) {
  const store = memoryStore(env);
  return store ? readJson(store, catalogKey(), null) : null;
}

export async function getBackfillProgress(env = {}, competitionId) {
  const store = memoryStore(env);
  return store ? readJson(store, coverageKey(competitionId), null) : null;
}

export const GLOBAL_BACKFILL = Object.freeze({ MODEL, PROVIDER, MIN_SEASONS, DEFAULT_PAGE_SIZE, DEFAULT_MAX_REQUESTS });
