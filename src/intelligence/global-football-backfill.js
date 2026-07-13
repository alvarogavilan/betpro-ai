import { memoryStore } from '../services/memory-service.js';
import { upsertLibraryEntity } from './football-library.js';

const MODEL = 'global-football-backfill-v1';
const CATALOG_KEY = 'library:v1:competition-catalog';
const PROGRESS_PREFIX = 'library:v1:backfill:progress:';
const BET365_NAMES = new Set(['bet365', 'bet 365']);
const DEFAULT_MIN_SEASONS = 2;

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function bool(value) { return value === true || String(value || '').toLowerCase() === 'true'; }
function nowIso() { return new Date().toISOString(); }
function slug(value) {
  return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
function unique(values) { return [...new Set(values.filter(Boolean))]; }

async function readJson(store, key, fallback) {
  const raw = await store.get(key);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}
async function writeJson(store, key, value) { await store.put(key, JSON.stringify(value)); }

export function isBet365(value) { return BET365_NAMES.has(text(value).toLowerCase()); }

export function normalizeCompetitionCoverage(input = {}) {
  const provider = text(input.provider || 'api-football');
  const externalId = text(input.externalId ?? input.id ?? input.league?.id);
  if (!provider || !externalId) throw new Error('competition_provider_identity_required');
  const coverage = object(input.coverage || input.league?.coverage);
  const seasons = unique(list(input.seasons || input.league?.seasons).map(item => {
    if (typeof item === 'string' || typeof item === 'number') return text(item);
    return text(item?.year ?? item?.season);
  })).sort();
  const bookmakers = unique(list(input.bookmakers).map(item => text(item?.name ?? item)));
  const bet365Observed = bool(input.bet365Observed) || bookmakers.some(isBet365);
  const country = text(input.country || input.countryName || input.league?.country?.name);
  const name = text(input.name || input.league?.name);
  const competitionId = text(input.canonicalId) || `competition:${slug(provider)}:${externalId}`;
  const playerCoverage = bool(coverage.players) || bool(coverage.player_statistics) || bool(coverage.playerStats);
  const fixtureStatsCoverage = bool(coverage.fixtures?.statistics_fixtures) || bool(coverage.statistics) || bool(coverage.fixtureStatistics);
  const lineupsCoverage = bool(coverage.fixtures?.lineups) || bool(coverage.lineups);
  const injuriesCoverage = bool(coverage.injuries);
  const predictionsCoverage = bool(coverage.predictions);
  const oddsCoverage = bool(coverage.odds) || bookmakers.length > 0;
  const dataSignals = [playerCoverage, fixtureStatsCoverage, lineupsCoverage, injuriesCoverage, predictionsCoverage, oddsCoverage];
  const dataCoverageScore = Math.round(dataSignals.filter(Boolean).length / dataSignals.length * 100);

  return {
    model: MODEL,
    competitionId,
    provider,
    externalId,
    name: name || null,
    country: country || null,
    type: text(input.type || input.league?.type) || null,
    majorLeague: bool(input.majorLeague),
    seasons,
    coverage: {
      players: playerCoverage,
      fixtureStatistics: fixtureStatsCoverage,
      lineups: lineupsCoverage,
      injuries: injuriesCoverage,
      predictions: predictionsCoverage,
      odds: oddsCoverage,
      dataCoverageScore
    },
    bookmakers,
    bet365: {
      observed: bet365Observed,
      firstObservedAt: text(input.bet365FirstObservedAt) || (bet365Observed ? text(input.observedAt) || nowIso() : null),
      lastObservedAt: text(input.bet365LastObservedAt) || (bet365Observed ? text(input.observedAt) || nowIso() : null)
    },
    source: {
      fetchedAt: text(input.fetchedAt) || nowIso(),
      observedAt: text(input.observedAt) || text(input.fetchedAt) || nowIso()
    },
    updatedAt: nowIso()
  };
}

export function mergeCompetitionCoverage(existing = {}, incoming = {}) {
  if (!existing.competitionId) return incoming;
  if (existing.competitionId !== incoming.competitionId) throw new Error('competition_identity_mismatch');
  return {
    ...existing,
    ...incoming,
    name: incoming.name || existing.name,
    country: incoming.country || existing.country,
    majorLeague: bool(existing.majorLeague) || bool(incoming.majorLeague),
    seasons: unique([...list(existing.seasons), ...list(incoming.seasons)]).sort(),
    coverage: Object.fromEntries(unique([...Object.keys(object(existing.coverage)), ...Object.keys(object(incoming.coverage))])
      .map(key => [key, key === 'dataCoverageScore'
        ? Math.max(Number(existing.coverage?.[key] || 0), Number(incoming.coverage?.[key] || 0))
        : bool(existing.coverage?.[key]) || bool(incoming.coverage?.[key])])),
    bookmakers: unique([...list(existing.bookmakers), ...list(incoming.bookmakers)]).sort(),
    bet365: {
      observed: bool(existing.bet365?.observed) || bool(incoming.bet365?.observed),
      firstObservedAt: existing.bet365?.firstObservedAt || incoming.bet365?.firstObservedAt || null,
      lastObservedAt: incoming.bet365?.lastObservedAt || existing.bet365?.lastObservedAt || null
    },
    source: incoming.source,
    updatedAt: incoming.updatedAt
  };
}

export async function upsertCompetitionCoverage(env, input = {}) {
  const store = memoryStore(env);
  if (!store) throw new Error('football_library_kv_missing');
  const incoming = normalizeCompetitionCoverage(input);
  const catalog = await readJson(store, CATALOG_KEY, { model: MODEL, competitions: {}, updatedAt: null });
  const merged = mergeCompetitionCoverage(catalog.competitions[incoming.competitionId] || {}, incoming);
  catalog.competitions[incoming.competitionId] = merged;
  catalog.updatedAt = nowIso();
  await writeJson(store, CATALOG_KEY, catalog);
  await upsertLibraryEntity(env, {
    type: 'competition', provider: merged.provider, externalId: merged.externalId,
    canonicalId: merged.competitionId, name: merged.name, aliases: [merged.country, merged.name].filter(Boolean),
    fetchedAt: merged.source.fetchedAt, observedAt: merged.source.observedAt,
    quality: merged.coverage.dataCoverageScore,
    data: { country: merged.country, type: merged.type, seasons: merged.seasons, coverage: merged.coverage, bet365: merged.bet365 }
  });
  return merged;
}

function seasonNumber(value) {
  const match = text(value).match(/\d{4}/);
  return match ? Number(match[0]) : Number.NaN;
}

export function targetSeasons(competition = {}, minimum = DEFAULT_MIN_SEASONS) {
  const seasons = unique(list(competition.seasons).map(text)).sort((a, b) => {
    const an = seasonNumber(a); const bn = seasonNumber(b);
    if (Number.isFinite(an) && Number.isFinite(bn)) return bn - an;
    return b.localeCompare(a);
  });
  return seasons.slice(0, Math.max(DEFAULT_MIN_SEASONS, Number(minimum) || DEFAULT_MIN_SEASONS));
}

function exclusionReasons(competition, minimumSeasons) {
  const reasons = [];
  if (competition.bet365?.observed !== true) reasons.push('BET365_NOT_OBSERVED');
  if (competition.coverage?.fixtureStatistics !== true) reasons.push('FIXTURE_STATISTICS_UNAVAILABLE');
  if (targetSeasons(competition, minimumSeasons).length < minimumSeasons) reasons.push('HISTORICAL_SEASONS_INSUFFICIENT');
  return reasons;
}

export function buildGlobalBackfillPlan(catalog = {}, options = {}) {
  const minimumSeasons = Math.max(DEFAULT_MIN_SEASONS, Number(options.minimumSeasons || DEFAULT_MIN_SEASONS));
  const competitions = Object.values(object(catalog.competitions));
  const evaluated = competitions.map(competition => ({ competition, reasons: exclusionReasons(competition, minimumSeasons) }));
  const eligible = evaluated.filter(item => item.reasons.length === 0).map(item => item.competition);
  const excluded = evaluated.filter(item => item.reasons.length > 0).map(item => ({
    competitionId: item.competition.competitionId,
    competition: item.competition.name,
    country: item.competition.country,
    reasons: item.reasons
  }));
  const tasks = eligible.flatMap(competition => targetSeasons(competition, minimumSeasons).map(season => ({
    taskId: `${competition.competitionId}:${season}`,
    competitionId: competition.competitionId,
    provider: competition.provider,
    externalCompetitionId: competition.externalId,
    competition: competition.name,
    country: competition.country,
    season,
    priority: {
      bet365Observed: true,
      dataCoverageScore: Number(competition.coverage?.dataCoverageScore || 0),
      minorLeagueBoost: bool(options.prioritizeMinorLeagues) && !bool(competition.majorLeague),
      reason: 'BET365_OBSERVED_AND_SPORTS_DATA_AVAILABLE'
    },
    resources: ['fixtures', 'fixture-statistics', 'teams', 'players', 'lineups', 'injuries', 'standings', 'coaches', 'referees-when-available'],
    status: 'PENDING'
  })));
  tasks.sort((a, b) => Number(b.priority.minorLeagueBoost) - Number(a.priority.minorLeagueBoost)
    || b.priority.dataCoverageScore - a.priority.dataCoverageScore
    || a.country?.localeCompare(b.country || '')
    || a.competition?.localeCompare(b.competition || ''));
  return {
    model: MODEL,
    generatedAt: nowIso(),
    policy: {
      minimumSeasons,
      requireBet365Observed: true,
      requireFixtureStatistics: true,
      majorLeagueAutomaticPriority: false,
      prioritizeMinorLeagues: bool(options.prioritizeMinorLeagues)
    },
    eligibleCompetitions: eligible.length,
    excludedCompetitions: excluded.length,
    exclusions: excluded,
    tasks
  };
}

export async function getCompetitionCatalog(env) {
  const store = memoryStore(env);
  if (!store) return { model: MODEL, available: false, competitions: {} };
  return readJson(store, CATALOG_KEY, { model: MODEL, available: true, competitions: {}, updatedAt: null });
}

export async function saveBackfillProgress(env, taskId, update = {}) {
  const store = memoryStore(env);
  if (!store) throw new Error('football_library_kv_missing');
  const key = `${PROGRESS_PREFIX}${encodeURIComponent(text(taskId))}`;
  const current = await readJson(store, key, { model: MODEL, taskId: text(taskId), status: 'PENDING', cursors: {}, counts: {}, errors: [] });
  const next = {
    ...current,
    ...update,
    cursors: { ...object(current.cursors), ...object(update.cursors) },
    counts: { ...object(current.counts), ...object(update.counts) },
    errors: [...list(current.errors), ...list(update.errors)].slice(-100),
    updatedAt: nowIso()
  };
  await writeJson(store, key, next);
  return next;
}

export async function getBackfillProgress(env, taskId) {
  const store = memoryStore(env);
  if (!store) return null;
  return readJson(store, `${PROGRESS_PREFIX}${encodeURIComponent(text(taskId))}`, null);
}

export const GLOBAL_BACKFILL = Object.freeze({ MODEL, CATALOG_KEY, DEFAULT_MIN_SEASONS });
