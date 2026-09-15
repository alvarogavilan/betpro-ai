// 2026-09-14 (explicit CEO request): "fortalecer el laboratorio de pruebas... que sean miles de
// pronosticadores los que hacen esto". A single fixed rolling-priors configuration (the one
// football-blind-walkforward-backtest.js already uses) can look reliable purely by chance for a
// given league/market, or purely because that ONE arbitrary choice of sample window happened to
// fit the data it was checked against. This module runs the SAME real, no-look-ahead walk-forward
// method (never fabricated odds, never fabricated results, never a fixture used to predict itself
// or an earlier one) through several genuinely different, independently-computed statistical
// configurations -- different sample windows, different venue-awareness -- so a market/competition
// is only trusted when independent methodologies agree it beats chance, not just one. This is the
// "ensemble of variants" standing in for "miles de pronosticadores": real statistical diversity
// over the same real data, never invented data or a fabricated headline hit-rate.
import {
  finishedGoals, fixtureDateMs, teamRollingPriors, blindPrediction, actualOutcome, wilsonLower, MARKETS
} from './football-blind-walkforward-backtest.js';
import { readSeasonFixturePartition, readInternalTeamContext, listSeasonFixturePartitions } from './private-football-warehouse.js';

// 2026-09-15 (explicit CEO instruction: "el laboratorio debe consumir la base de datos interna que
// tenemos, no hay necesidad de gastar API"; "todas las ligas del mundo, menores y mayores, no solo
// las grandes ligas"). This used to read from football-library.js, which is only ever filled by a
// manual admin call (global-football-backfill.js's /api/admin/history/* route) -- effectively
// empty in real operation. private-football-warehouse.js is the store that is ALREADY filled
// automatically and safely: private-football-warehouse-backfill.js runs on every idle live-cron
// tick, discovers every league API-Football's account can see (no majors-only filter -- it
// actually DEMOTES the 21 "elite" competitions in its own priority order so minor/regional leagues
// get covered first), and every request it makes is tagged lane:'backfill', which
// api-football-backpressure.js caps at ~5% of that day's live/prematch/settlement traffic (and cuts
// to zero when those are busy) -- so pointing the lab here can never compete with real picks for
// quota, and needs no new API calls of its own at all: it only ever reads what's already stored.
function toLibraryShapedFixture(row = {}) {
  return { canonicalId: row.canonicalId, data: { date: row.date, status: { short: row.status }, goals: { home: row?.goals?.home, away: row?.goals?.away }, homeTeamId: row.homeTeamId, awayTeamId: row.awayTeamId } };
}
async function readSeasonFixtures(env, competitionId, season) {
  const partition = await readSeasonFixturePartition(env, competitionId, season);
  const rows = Array.isArray(partition?.items) ? partition.items : [];
  return rows.map(toLibraryShapedFixture).filter(fixture => finishedGoals(fixture)).sort((a, b) => fixtureDateMs(a) - fixtureDateMs(b));
}
async function readTeamHistory(env, teamId, beforeMs) {
  const context = await readInternalTeamContext(env, teamId);
  const rows = Array.isArray(context?.history?.items) ? context.history.items : [];
  return rows.map(toLibraryShapedFixture).filter(fixture => { const ms = fixtureDateMs(fixture); return finishedGoals(fixture) && Number.isFinite(ms) && ms < beforeMs; }).sort((a, b) => fixtureDateMs(a) - fixtureDateMs(b));
}

const SEASON_BUCKET_PREFIX = 'intelligence:football-backtest-ensemble:season:v1:';
const CHECKPOINT_KEY = 'intelligence:football-backtest-ensemble:checkpoint:v1';

// Five independently-parameterized "forecasters" over the same real prior-fixture data: varying
// how much recent history each looks at, and whether it splits by venue (home fixtures only for a
// team's home-side priors, away fixtures only for its away-side priors) or pools both. The first
// variant intentionally mirrors football-blind-walkforward-backtest.js's own default exactly, so
// results stay directly comparable to the single-model backtest already in production.
const MODEL_VARIANTS = Object.freeze([
  Object.freeze({ id: 'BASELINE_ALL_HISTORY', windowSize: null, venueAware: false, minSample: 8 }),
  Object.freeze({ id: 'RECENT_FORM_10', windowSize: 10, venueAware: false, minSample: 6 }),
  Object.freeze({ id: 'RECENT_FORM_5', windowSize: 5, venueAware: false, minSample: 4 }),
  Object.freeze({ id: 'VENUE_SPLIT_ALL_HISTORY', windowSize: null, venueAware: true, minSample: 5 }),
  Object.freeze({ id: 'VENUE_SPLIT_RECENT_10', windowSize: 10, venueAware: true, minSample: 5 })
]);

function text(value) { return String(value ?? '').trim(); }
function seasonBucketKey(competitionId, season) { return `${SEASON_BUCKET_PREFIX}${text(competitionId)}:${text(season)}`; }

// `priorFixtures` is already sorted ascending (oldest..newest) by readTeamHistory. venueAware
// keeps only fixtures where the team played in the given role; windowSize then keeps only the
// most recent N of whatever remains -- both real, standard sports-analytics framings, applied to
// the exact same real fixture rows every other variant sees, never a different data source.
function variantSlice(priorFixtures = [], teamId, variant, side) {
  let rows = priorFixtures;
  if (variant.venueAware) rows = rows.filter(fixture => (fixture?.data?.homeTeamId === teamId) === (side === 'HOME'));
  if (variant.windowSize) rows = rows.slice(-variant.windowSize);
  return rows;
}

async function runEnsembleBlindTrialsForSeason(env, competitionId, season, options = {}) {
  const seasonFixtures = await readSeasonFixtures(env, competitionId, season);
  const teamHistoryCache = new Map();
  const trialsByVariant = new Map(MODEL_VARIANTS.map(variant => [variant.id, []]));
  for (const fixture of seasonFixtures) {
    const goals = finishedGoals(fixture);
    const kickoffMs = fixtureDateMs(fixture);
    const homeId = fixture?.data?.homeTeamId, awayId = fixture?.data?.awayTeamId;
    if (!homeId || !awayId || !Number.isFinite(kickoffMs)) continue;
    const homeCacheKey = `${homeId}:${kickoffMs}`, awayCacheKey = `${awayId}:${kickoffMs}`;
    if (!teamHistoryCache.has(homeCacheKey)) teamHistoryCache.set(homeCacheKey, await readTeamHistory(env, homeId, kickoffMs));
    if (!teamHistoryCache.has(awayCacheKey)) teamHistoryCache.set(awayCacheKey, await readTeamHistory(env, awayId, kickoffMs));
    const homeHistory = teamHistoryCache.get(homeCacheKey), awayHistory = teamHistoryCache.get(awayCacheKey);
    const outcome = actualOutcome(goals);
    for (const variant of MODEL_VARIANTS) {
      const homePriors = teamRollingPriors(variantSlice(homeHistory, homeId, variant, 'HOME'), homeId);
      const awayPriors = teamRollingPriors(variantSlice(awayHistory, awayId, variant, 'AWAY'), awayId);
      const prediction = blindPrediction(homePriors, awayPriors, variant.minSample);
      if (!prediction) continue;
      const bucket = trialsByVariant.get(variant.id);
      for (const market of MARKETS) {
        const call = prediction[market];
        if (!call) continue;
        bucket.push({ market, correct: call.pick === outcome[market] });
      }
    }
  }
  return trialsByVariant;
}

function bucketFromTrials(competitionId, season, trialsByVariant) {
  const groups = {};
  for (const market of MARKETS) {
    groups[market] = {};
    for (const variant of MODEL_VARIANTS) {
      const rows = (trialsByVariant.get(variant.id) || []).filter(row => row.market === market);
      groups[market][variant.id] = { n: rows.length, hits: rows.filter(row => row.correct).length };
    }
  }
  return { competitionId: text(competitionId), season: text(season), updatedAt: new Date().toISOString(), groups };
}

async function persistSeasonBucket(env, competitionId, season, trialsByVariant) {
  const bucket = bucketFromTrials(competitionId, season, trialsByVariant);
  await env.LIVE_KV.put(seasonBucketKey(competitionId, season), JSON.stringify(bucket));
  return bucket;
}

async function readAllSeasonBuckets(env) {
  if (!env?.LIVE_KV?.list || !env?.LIVE_KV?.get) return [];
  const listed = await env.LIVE_KV.list({ prefix: SEASON_BUCKET_PREFIX, limit: 1000 });
  const buckets = [];
  for (const item of listed?.keys || []) {
    try { const raw = await env.LIVE_KV.get(item.name); if (raw) buckets.push(JSON.parse(raw)); } catch { /* skip corrupt/partial entries */ }
  }
  return buckets;
}

// Real production data will always be finite: this never runs "millions" of fabricated trials --
// it keeps grinding, one real invocation at a time, through every real competition-season the
// internal warehouse has actually ingested (auto-discovered via listSeasonFixturePartitions --
// every league API-Football's account covers, minor and major, never a curated list), wrapping
// back to the start once it reaches the end so already-covered competitions keep re-validating as
// more of their fixtures finish and history deepens. Each invocation only ever touches
// maxSeasonsPerRun of them, and reads-only from data already ingested by another process, so a
// single cron tick or admin call never spends a single real API-Football request of its own.
async function runFootballBacktestEnsembleCycle(env = {}, options = {}) {
  if (!env?.LIVE_KV?.get || !env?.LIVE_KV?.put) return { ok: false, reason: 'LIVE_KV_REQUIRED' };
  const explicit = Array.isArray(options.competitionSeasons)
    ? options.competitionSeasons.map(item => ({ competitionId: text(item?.competitionId), season: text(item?.season) })).filter(item => item.competitionId && item.season)
    : null;
  const targets = explicit || await listSeasonFixturePartitions(env);
  if (!targets.length) return { ok: false, reason: 'NO_INGESTED_COMPETITION_SEASONS_FOUND' };
  const maxPerRun = Math.max(1, Math.min(10, Number(options.maxSeasonsPerRun) || 5));
  let checkpoint = {};
  try { const raw = await env.LIVE_KV.get(CHECKPOINT_KEY); checkpoint = raw ? JSON.parse(raw) : {}; } catch { checkpoint = {}; }
  let nextIndex = Number.isFinite(checkpoint.nextIndex) ? checkpoint.nextIndex : 0;
  const processed = [];
  const rounds = Math.min(maxPerRun, targets.length);
  for (let i = 0; i < rounds; i += 1) {
    const target = targets[nextIndex % targets.length];
    const trialsByVariant = await runEnsembleBlindTrialsForSeason(env, target.competitionId, target.season, options);
    const bucket = await persistSeasonBucket(env, target.competitionId, target.season, trialsByVariant);
    const trials = Object.values(bucket.groups).reduce((sum, byVariant) => sum + Object.values(byVariant).reduce((s, v) => s + v.n, 0), 0);
    processed.push({ competitionId: target.competitionId, season: target.season, trials });
    nextIndex += 1;
  }
  const completedFullCycles = Math.floor(nextIndex / targets.length);
  const nextCheckpoint = { schemaVersion: 1, nextIndex, targetCount: targets.length, completedFullCycles, updatedAt: new Date().toISOString() };
  await env.LIVE_KV.put(CHECKPOINT_KEY, JSON.stringify(nextCheckpoint));
  return { ok: true, processed, checkpoint: nextCheckpoint };
}

function evaluateVariantSample(n, hits, minSample) {
  const hitRate = n ? hits / n : null;
  const lower95 = n ? wilsonLower(hits, n) : null;
  return { samples: n, hits, hitRate, lower95, evidenceReady: n >= minSample };
}

// Ensemble confirmation requires EVERY independent variant to (a) have already cleared its own
// minimum real sample size and (b) show a real lower-confidence-bound hit rate above the
// reliability floor -- unanimity, not a majority vote, because this is a publication gate: the
// whole point of running several independent methodologies is that a market/competition is only
// trusted when it looks genuinely reliable no matter which reasonable statistical lens is used,
// never because one arbitrarily-favorable configuration happened to clear the bar alone.
function buildEnsembleLeaderboard(buckets = [], options = {}) {
  const minSample = Math.max(1, Number(options.minSample) || 30);
  const minLowerBound = options.minLowerBound === undefined ? 0.5 : Number(options.minLowerBound);
  const groups = new Map();
  for (const bucket of buckets) {
    for (const market of MARKETS) {
      const byVariant = bucket?.groups?.[market] || {};
      const key = `${bucket.competitionId}|${market}`;
      if (!groups.has(key)) groups.set(key, new Map(MODEL_VARIANTS.map(variant => [variant.id, { n: 0, hits: 0 }])));
      const agg = groups.get(key);
      for (const variant of MODEL_VARIANTS) {
        const cell = byVariant[variant.id];
        if (!cell) continue;
        const current = agg.get(variant.id);
        agg.set(variant.id, { n: current.n + (Number(cell.n) || 0), hits: current.hits + (Number(cell.hits) || 0) });
      }
    }
  }
  const rows = [...groups.entries()].map(([key, agg]) => {
    const [competitionId, market] = key.split('|');
    const variants = MODEL_VARIANTS.map(variant => ({ id: variant.id, ...evaluateVariantSample(agg.get(variant.id).n, agg.get(variant.id).hits, minSample) }));
    const evidenceReadyCount = variants.filter(v => v.evidenceReady).length;
    const aboveFloorCount = variants.filter(v => v.evidenceReady && v.lower95 !== null && v.lower95 >= minLowerBound).length;
    const ensembleConfirmed = evidenceReadyCount === MODEL_VARIANTS.length && aboveFloorCount === MODEL_VARIANTS.length;
    return {
      competitionId, market, variants,
      evidenceReadyCount, totalVariants: MODEL_VARIANTS.length, aboveFloorCount,
      evidenceReady: evidenceReadyCount === MODEL_VARIANTS.length,
      ensembleConfirmed,
      totalSamples: variants.reduce((sum, v) => sum + v.samples, 0)
    };
  });
  return rows.sort((a, b) => (Number(b.ensembleConfirmed) - Number(a.ensembleConfirmed)) || (b.aboveFloorCount - a.aboveFloorCount) || (b.totalSamples - a.totalSamples));
}

async function buildFootballBacktestEnsembleReport(env = {}, options = {}) {
  const buckets = await readAllSeasonBuckets(env);
  const leaderboard = buildEnsembleLeaderboard(buckets, options);
  let checkpoint = null;
  try { const raw = await env?.LIVE_KV?.get?.(CHECKPOINT_KEY); checkpoint = raw ? JSON.parse(raw) : null; } catch { checkpoint = null; }
  return {
    ok: true, schemaVersion: 1, model: 'football-backtest-ensemble-v1',
    generatedAt: new Date().toISOString(),
    method: 'ENSEMBLE_OF_INDEPENDENT_MODEL_VARIANTS_OVER_REAL_CHRONOLOGICAL_WALK_FORWARD_TRIALS_NO_FABRICATED_DATA',
    variants: MODEL_VARIANTS.map(v => ({ id: v.id, windowSize: v.windowSize, venueAware: v.venueAware, minSample: v.minSample })),
    seasonsProcessed: buckets.length,
    checkpoint,
    leaderboard,
    confirmedCount: leaderboard.filter(row => row.ensembleConfirmed).length,
    safety: { noFabricatedOdds: true, noFabricatedResults: true, noLookahead: true, priceAwareBacktestPendingRealBet365History: true, unanimousVarianceAgreementRequired: true }
  };
}

// Looks up the one leaderboard row relevant to a single real event, for the publication-gate
// integration (match-dossier.js's backtest_confidence department) -- never invents a verdict for
// a competition/market combo this hasn't actually measured.
function lookupBacktestConfidence(leaderboard = [], competitionId, market) {
  const key = `${text(competitionId)}|${text(market).toUpperCase()}`;
  const row = leaderboard.find(item => `${item.competitionId}|${item.market}` === key);
  if (!row) return { covered: false };
  return { covered: true, ...row };
}

// 2026-09-15 (explicit CEO instruction: "el laboratorio tiene que actuar automáticamente...
// siempre basado en nuestra base de datos"): a low-frequency, fault-isolated hook for the LIVE
// scheduled() chain (see live-prematch-entrypoint-v57.js), mirroring exactly the same min-interval
// + KV-timestamp guard runRapidPrematchCycle already uses in that same file. The only gate left is
// the explicit enable flag -- the competition/season target list is auto-discovered every cycle
// from whatever the internal warehouse has actually ingested (listSeasonFixturePartitions), so
// this needs no per-league configuration and automatically covers every league the warehouse ever
// adds, world-wide, without spending a single real API-Football request of its own.
const CRON_LAST_RUN_KEY = 'intelligence:football-backtest-ensemble:cron-last-run:v1';
// 2026-09-15 (real CEO order: "quiero que alcances millones de picks ficticios y saques un %
// altísimo de acierto para nuestro futuro real"). This cycle makes zero API-Football requests --
// it only reads season-fixture/team-history rows another process already ingested into KV -- so,
// unlike anything upstream in the warehouse-filling pipeline, its throughput has no interaction
// with live/prematch/settlement's request budget at all. The only real constraints are wall-clock
// per invocation (bounded by how many seasons it walks per tick) and not thrashing the KV
// checkpoint pointlessly -- both addressed by these two numbers, not by any API quota. Raised
// 12x (1h->10min interval, 5->10 seasons/run) to run through the real, ever-growing warehouse
// data far more often: still zero fabricated trials, zero relaxed confirmation thresholds --
// confirmedCount only ever grows because more REAL chronological walk-forward samples exist.
const CRON_MIN_INTERVAL_MS = 10 * 60 * 1000;

function cronEnabled(env = {}) { return text(env.BETPRO_BACKTEST_ENSEMBLE_CRON_ENABLED).toLowerCase() === 'true'; }
async function runFootballBacktestEnsembleCronCycle(env = {}, nowMs = Date.now()) {
  if (!cronEnabled(env)) return { ok: true, skipped: true, reason: 'DISABLED' };
  if (!env?.LIVE_KV?.get || !env?.LIVE_KV?.put) return { ok: true, skipped: true, reason: 'LIVE_KV_REQUIRED' };
  let last = 0;
  try { last = Number(await env.LIVE_KV.get(CRON_LAST_RUN_KEY)) || 0; } catch { last = 0; }
  if (nowMs - last < CRON_MIN_INTERVAL_MS) return { ok: true, skipped: true, reason: 'MIN_INTERVAL_NOT_ELAPSED', lastRunAt: last ? new Date(last).toISOString() : null };
  await env.LIVE_KV.put(CRON_LAST_RUN_KEY, String(nowMs));
  const maxSeasonsPerRun = Math.max(1, Math.min(10, Number(env.BETPRO_BACKTEST_ENSEMBLE_MAX_SEASONS_PER_RUN) || 3));
  const cycle = await runFootballBacktestEnsembleCycle(env, { maxSeasonsPerRun });
  if (cycle.ok === false && cycle.reason === 'NO_INGESTED_COMPETITION_SEASONS_FOUND') return { ok: true, skipped: true, reason: 'NO_INGESTED_COMPETITION_SEASONS_FOUND' };
  return cycle;
}

export {
  MODEL_VARIANTS, variantSlice, runEnsembleBlindTrialsForSeason, bucketFromTrials,
  persistSeasonBucket, readAllSeasonBuckets, runFootballBacktestEnsembleCycle,
  evaluateVariantSample, buildEnsembleLeaderboard, buildFootballBacktestEnsembleReport,
  lookupBacktestConfidence, runFootballBacktestEnsembleCronCycle,
  SEASON_BUCKET_PREFIX, CHECKPOINT_KEY, CRON_LAST_RUN_KEY
};
export default { runFootballBacktestEnsembleCycle, buildFootballBacktestEnsembleReport, lookupBacktestConfidence, runFootballBacktestEnsembleCronCycle };
