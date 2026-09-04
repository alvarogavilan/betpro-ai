// Named-export static detection (cjs-module-lexer) for a brand-new CommonJS export has proven
// unreliable for this exact module in this repo's real ESM/CJS interop (confirmed empirically:
// `import { requestApiFootballObject } from './api-football-backpressure.js'` threw "Named
// export not found" even though the export is genuinely present on module.exports) -- every
// OTHER real named import of this module in this codebase only ever uses
// `requestApiFootballRows` or `createApiFootballBackpressure`, which do resolve reliably; nothing
// in-repo has ever imported `requestApiFootballStatus`/`apiFootballRateSnapshot` by name either.
// Importing the CommonJS default export and destructuring at runtime (Node's own suggested
// workaround) sidesteps the static-detection heuristic entirely and is guaranteed correct.
import apiFootballBackpressure from './api-football-backpressure.js';
const { requestApiFootballObject } = apiFootballBackpressure;
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { memoryStore } from '../services/memory-service.js';
import { readSeasonFixturePartition, PRIVATE_FOOTBALL_WAREHOUSE } from './private-football-warehouse.js';
import { upsertTeamSeasonStatisticsContext, getTeamSeasonStatisticsContext } from './private-team-season-statistics-context.js';
import { CATALOG_KEY } from './private-football-warehouse-backfill.js';

const MODEL = 'private-team-season-statistics-backfill-v1';
const STATE_KEY = `${PRIVATE_FOOTBALL_WAREHOUSE.PREFIX}team-season-statistics-backfill:state`;
// 2026-09-03 (issue #837, API-Football's real daily quota exhausted the same day this lane was
// written, causing zero LIVE picks during peak hours): every other real backfill lane in this
// file already keeps its own independently-budgeted, small per-cycle request ceiling so a single
// new lane can never itself repeat that incident -- this one is deliberately the most
// conservative of them (default 2, hard ceiling 4, both well below
// private-venue-altitude-backfill.js's 3/6 and private-fixture-weather-backfill.js's 5/10)
// because /teams/statistics is a brand-new call site this session added with NO live-key
// verification of its real behavior/cost from this sandbox -- a small blast radius until a real
// production cycle confirms the endpoint behaves as documented.
const DEFAULT_MAX_REQUESTS_PER_CYCLE = 2;
const MAX_MAX_REQUESTS_PER_CYCLE = 4;
// How many already-known league/season targets get scanned per cycle for newly-discovered
// team/league/season triples. Zero real HTTP cost (readSeasonFixturePartition is a plain KV read
// of data the season-fixtures lane already ingested for free) -- bounded purely to keep a single
// cron tick's CPU/latency small, matching private-venue-altitude-backfill.js's own
// DISCOVERY_BATCH/private-fixture-weather-backfill.js's own DISCOVERY_BATCH.
const DISCOVERY_BATCH = 15;
// A completed (non-current) season's official aggregates are a fixed real fact once fetched --
// never refetched, same "historical facts never change" discipline as
// private-fixture-weather-backfill.js's `mode === 'historical'` short-circuit. A season still in
// progress (`current === true` on the catalog target) has genuinely evolving aggregates (every
// new completed match changes clean-sheet/failed-to-score/card counts), so it is allowed to
// refresh on this bounded cadence -- and the SAME cadence also bounds how often a persistently
// malformed/unexpected real response (available:false) gets retried, so a real shape surprise
// cannot silently re-burn this lane's tiny per-cycle budget forever.
const REFRESH_INTERVAL_MS = 24 * 3600 * 1000;

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function bool(value) { return text(value).toLowerCase() === 'true'; }
function apiKey(env = {}) { return text(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY); }
function enabled(env = {}) { return bool(env.BETPRO_PRIVATE_TEAM_SEASON_STATISTICS_BACKFILL_ENABLED); }
function boundedBudget(value, fallback = DEFAULT_MAX_REQUESTS_PER_CYCLE) { const n = Math.floor(Number(value)); return Math.max(1, Math.min(MAX_MAX_REQUESTS_PER_CYCLE, Number.isFinite(n) ? n : fallback)); }
function maxRequests(env = {}) { return boundedBudget(env.BETPRO_PRIVATE_TEAM_SEASON_STATISTICS_BACKFILL_MAX_REQUESTS_PER_CYCLE, DEFAULT_MAX_REQUESTS_PER_CYCLE); }
async function readJson(store, keyValue, fallback = null) { if (!store?.get) return fallback; try { const raw = await store.get(keyValue); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
async function writeJson(store, keyValue, value) { if (!store?.put) return false; await store.put(keyValue, JSON.stringify(value)); return true; }
function initialState() { return { model: MODEL, discoveryCursor: 0, queue: [], completed: 0, totalRequests: 0, lastRunAt: null, lastError: null }; }
function externalId(canonicalOrRaw, prefix) { const raw = text(canonicalOrRaw); const marker = `api-football:${prefix}:`; return raw.startsWith(marker) ? raw.slice(marker.length) : raw; }

async function apiCall(env, params = {}, options = {}) {
  const key = apiKey(env); if (!key) { const error = new Error('API_FOOTBALL_KEY_REQUIRED'); error.configuration = true; throw error; }
  const url = new URL('/teams/statistics', resolveApiFootballBaseUrl(env));
  for (const [name, value] of Object.entries(params)) if (value !== null && value !== undefined && text(value) !== '') url.searchParams.set(name, text(value));
  const requestObject = options.requestObject || requestApiFootballObject;
  // 2026-09-04 (P0, real production evidence: the account's real daily quota was observed fully
  // exhausted mid-day): this lane exists purely to grow the historical team-season-statistics
  // warehouse -- it never produces a pick by itself -- so it is tagged 'backfill' and routed
  // through api-football-backpressure.js's new lane-aware daily reservation. A refused call
  // throws BEFORE any real HTTP request (see requestObject/admitOrThrow there); the existing
  // rate-limit/cooldown catch below already treats any thrown error generically, so a budget
  // refusal correctly stops this cycle's queue just like a real provider rate limit would.
  return requestObject({ url: url.toString(), headers: { accept: 'application/json', 'x-apisports-key': key }, fetchImpl: options.fetchImpl || fetch, store: memoryStore(env), lane: 'backfill' });
}

// Zero-cost discovery: `flatCatalogTargets`-shaped, but keeping the catalog's own real
// `season.current` flag (needed for the refresh policy above) rather than discarding it the way
// private-venue-altitude-backfill.js's own flatCatalogTargets does for its own, simpler need (a
// venue is a fixed physical property with no "current season" concept at all).
function flatCatalogTargetsWithCurrent(catalog = {}) {
  const targets = [];
  for (const competition of list(catalog?.competitions)) {
    if (competition?.id === undefined || competition?.id === null) continue;
    for (const season of list(competition?.seasons)) {
      if (season?.year === undefined || season?.year === null) continue;
      targets.push({ leagueId: competition.id, season: season.year, current: season.current === true });
    }
  }
  return targets;
}
// Every distinct real team id observed in this league/season's already-ingested season-fixtures
// partition -- zero new API calls, same "discovery is free" discipline as every other backfill
// lane here.
function discoverTeamsFromPartition(partition) {
  const seen = new Map();
  for (const item of list(partition?.items)) {
    if (item?.homeTeamId && !seen.has(item.homeTeamId)) seen.set(item.homeTeamId, item.homeTeamId);
    if (item?.awayTeamId && !seen.has(item.awayTeamId)) seen.set(item.awayTeamId, item.awayTeamId);
  }
  return [...seen.values()];
}
function needsStatisticsFetch(existing, isCurrentSeason, nowMs) {
  if (!existing || existing.reason === 'NOT_YET_BACKFILLED' || existing.reason === 'TEAM_SEASON_STATISTICS_KV_MISSING') return true;
  const fetchedAtMs = Date.parse(text(existing.fetchedAt));
  if (!Number.isFinite(fetchedAtMs)) return true;
  if (existing.available === true && !isCurrentSeason) return false;
  return nowMs - fetchedAtMs >= REFRESH_INTERVAL_MS;
}

export async function runPrivateTeamSeasonStatisticsBackfillStep(env = {}, options = {}) {
  if (!enabled(env)) return { ok: true, skipped: true, reason: 'PRIVATE_TEAM_SEASON_STATISTICS_BACKFILL_DISABLED', requests: 0 };
  const store = memoryStore(env); if (!store?.get || !store?.put) return { ok: false, skipped: true, reason: 'WAREHOUSE_KV_MISSING', requests: 0 };
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const budget = options.maxRequests === undefined ? maxRequests(env) : boundedBudget(options.maxRequests, DEFAULT_MAX_REQUESTS_PER_CYCLE);
  const catalog = await readJson(store, CATALOG_KEY, null);
  if (!catalog) return { ok: true, skipped: true, reason: 'WAREHOUSE_CATALOG_NOT_READY', requests: 0 };
  const targets = flatCatalogTargetsWithCurrent(catalog);
  const state = { ...initialState(), ...await readJson(store, STATE_KEY, {}) };
  const queue = list(state.queue);
  let requests = 0;

  if (targets.length) {
    let cursor = Math.max(0, Math.floor(Number(state.discoveryCursor)) || 0) % targets.length;
    const batch = Math.max(1, Math.min(DISCOVERY_BATCH, targets.length));
    const queuedKeys = new Set(queue.map(item => `${item.teamId}|${item.leagueId}|${item.season}`));
    for (let i = 0; i < batch; i += 1) {
      const target = targets[cursor];
      const partition = await readSeasonFixturePartition(env, target.leagueId, target.season);
      for (const canonicalTeamId of discoverTeamsFromPartition(partition)) {
        const queueKey = `${canonicalTeamId}|${target.leagueId}|${target.season}`;
        if (queuedKeys.has(queueKey)) continue;
        const existing = await getTeamSeasonStatisticsContext(env, canonicalTeamId, { leagueId: target.leagueId, season: target.season });
        if (!needsStatisticsFetch(existing, target.current, nowMs)) continue;
        queuedKeys.add(queueKey);
        queue.push({ teamId: canonicalTeamId, leagueId: target.leagueId, season: target.season, current: target.current });
      }
      cursor = (cursor + 1) % targets.length;
    }
    state.discoveryCursor = cursor;
  }

  const completedTasks = [];
  while (requests < budget && queue.length) {
    const task = queue[0];
    try {
      const externalTeamId = externalId(task.teamId, 'team');
      const payload = await apiCall(env, { league: task.leagueId, season: task.season, team: externalTeamId }, options);
      requests += 1;
      const upserted = await upsertTeamSeasonStatisticsContext(env, {
        teamId: task.teamId, leagueId: task.leagueId, season: task.season, raw: payload?.response,
        fetchedAt: new Date(nowMs).toISOString()
      });
      queue.shift();
      completedTasks.push({ teamId: task.teamId, leagueId: task.leagueId, season: task.season, outcome: upserted?.value?.available ? 'STATISTICS_RESOLVED' : 'UNEXPECTED_RESPONSE_SHAPE' });
    } catch (error) {
      requests += 1;
      queue.push(queue.shift());
      state.lastError = { message: text(error?.message || error), teamId: task.teamId, leagueId: task.leagueId, season: task.season, at: new Date(nowMs).toISOString() };
      if (error?.rateLimited || /rate.?limit|quota|cooldown/i.test(text(error?.message))) break;
    }
  }

  const next = { model: MODEL, discoveryCursor: state.discoveryCursor, queue, completed: Number(state.completed || 0) + completedTasks.length, totalRequests: Number(state.totalRequests || 0) + requests, lastRunAt: new Date(nowMs).toISOString(), lastError: state.lastError || null };
  await writeJson(store, STATE_KEY, next);
  return { ok: true, model: MODEL, requests, budget, pendingTasks: queue.length, completedTasks, discoveryCursor: next.discoveryCursor, totalCompleted: next.completed };
}

export async function getPrivateTeamSeasonStatisticsBackfillState(env = {}) { const store = memoryStore(env); if (!store) return { model: MODEL, available: false }; return readJson(store, STATE_KEY, { model: MODEL, available: true, ...initialState() }); }

export { MODEL, STATE_KEY, DEFAULT_MAX_REQUESTS_PER_CYCLE, MAX_MAX_REQUESTS_PER_CYCLE, DISCOVERY_BATCH, REFRESH_INTERVAL_MS, enabled, maxRequests, boundedBudget, externalId, flatCatalogTargetsWithCurrent, discoverTeamsFromPartition, needsStatisticsFetch };
export default { runPrivateTeamSeasonStatisticsBackfillStep, getPrivateTeamSeasonStatisticsBackfillState };
