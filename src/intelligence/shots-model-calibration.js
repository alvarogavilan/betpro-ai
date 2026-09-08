// Real, as-of-time-correct calibration harness for the shots/SoT independent model
// (sporting-probability-model-v3.js). Answers the CTO's P0 calibration ask using data that
// genuinely exists today: real, already-ingested API-Football fixture statistics (Total
// Shots / Shots on Goal) for completed historical matches, NOT fabricated bet outcomes --
// no historical Bet365 shots-market odds/lines exist anywhere in this codebase yet, so a real
// ROI-at-historical-prices backtest is NOT possible today and this module says so explicitly
// rather than inventing prices. What IS possible, and what this computes: for each real
// completed fixture, derive the model's opponent-adjusted expected-shots prediction using ONLY
// data that existed strictly before that fixture's own kickoff (asOfMs, see
// intelligence-evidence-join.js's fetchTeamStatisticalTendencyContext), then compare that
// prediction against the REAL observed shot count from the same already-ingested fixture
// statistics. This is genuine out-of-sample evaluation of the model's own calibration -- it
// cannot leak future information because every input fixture is filtered to date < kickoff.
const sporting = require('./sporting-probability-model.js');
const { readFixtureDetail } = require('./private-football-warehouse.js');
const { fetchTeamStatisticalTendencyContext, canonicalWarehouseTeamId } = require('./intelligence-evidence-join.js');

const CALIBRATION_KV_KEY = 'intelligence:shots-model:calibration:v1';
const COMPLETED_STATUSES = new Set(['FT', 'AET', 'PEN']);
const DEFAULT_MAX_FIXTURES_PER_TEAM = 60;
const MAX_FIXTURES_PER_TEAM_CAP = 200;
// Real historical Bet365 shots lines are not available, so calibration is evaluated at a fixed,
// reasonable spread of round-number reference lines per family instead of one market-specific
// line -- this measures whether the model's predicted DISTRIBUTION shape is calibrated across
// the range a real line would plausibly sit in, not just at one arbitrary point.
const REFERENCE_LINES = { total_shots: [18.5, 20.5, 22.5, 24.5, 26.5], shots_on_target: [6.5, 7.5, 8.5, 9.5, 10.5] };
// A family is not even eligible for a promotion *review* below this many real (fixture x line)
// evaluations -- this is not itself a promotion threshold, just a floor below which the numbers
// are too noisy to draw any conclusion at all.
const MIN_HOLDOUT_EVALUATIONS = 100;

function text(value) { return String(value ?? '').trim(); }
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function round(value, digits = 4) { const factor = 10 ** digits; return Math.round(Number(value || 0) * factor) / factor; }
function factorial(value) { let result = 1; for (let i = 2; i <= value; i++) result *= i; return result; }
// Lanczos approximation of ln(Gamma(x)) -- standard, well-known numerical method, needed because
// the negative-binomial PMF requires Gamma at a non-integer shape parameter (method-of-moments r
// is not generally an integer). No external dependency; this is the only place log-gamma is used.
const LANCZOS_G = 7, LANCZOS_COEFFICIENTS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function logGamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const xShifted = x - 1; let a = LANCZOS_COEFFICIENTS[0]; const t = xShifted + LANCZOS_G + 0.5;
  for (let i = 1; i < LANCZOS_G + 2; i++) a += LANCZOS_COEFFICIENTS[i] / (xShifted + i);
  return 0.5 * Math.log(2 * Math.PI) + (xShifted + 0.5) * Math.log(t) - t + Math.log(a);
}
function negativeBinomialLogPmf(k, r, p) { return logGamma(k + r) - logGamma(k + 1) - logGamma(r) + r * Math.log(p) + k * Math.log(1 - p); }
function negativeBinomialOverProb(mean, dispersionPhi, line, maxK = 80) {
  if (!(mean > 0) || !(dispersionPhi > 0)) return null;
  const r = 1 / dispersionPhi, p = r / (r + mean);
  let under = 0, total = 0;
  for (let count = 0; count <= maxK; count++) { const prob = Math.exp(negativeBinomialLogPmf(count, r, p)); total += prob; if (count < line) under += prob; }
  if (total <= 0) return null; return 1 - (under / total);
}
// Method-of-moments dispersion (phi such that variance = mean + phi*mean^2), fitted ONCE across
// all real evaluated fixtures for a family -- a real, honest, minimal-assumption estimate of
// whether observed shot counts are overdispersed relative to the Poisson model's own predicted
// means, not a fabricated or per-fixture-tuned value. phi<=0 (variance <= mean) means the data
// does not show overdispersion and there is no case to prefer negative binomial.
function fitOverdispersion(perFixtureRows) {
  if (perFixtureRows.length < 10) return { sample: perFixtureRows.length, meanActual: null, varianceActual: null, meanPredicted: null, dispersionPhi: null, overdispersed: false, reason: 'INSUFFICIENT_SAMPLE_FOR_DISPERSION_ESTIMATE' };
  const residuals = perFixtureRows.map(row => row.actual - row.predictedLambda);
  const meanResidual = residuals.reduce((sum, value) => sum + value, 0) / residuals.length;
  const meanPredicted = perFixtureRows.reduce((sum, row) => sum + row.predictedLambda, 0) / perFixtureRows.length;
  const meanActual = perFixtureRows.reduce((sum, row) => sum + row.actual, 0) / perFixtureRows.length;
  const varianceOfResiduals = residuals.reduce((sum, value) => sum + (value - meanResidual) ** 2, 0) / (residuals.length - 1);
  // variance = mean + phi*mean^2 (NB2 parametrization) -> phi = (variance - mean) / mean^2, using
  // the model's own predicted mean as the reference mean (this is what the model would actually
  // use at prediction time, not a look-ahead-only empirical mean).
  const dispersionPhi = meanPredicted > 0 ? Math.max(0, (varianceOfResiduals - meanPredicted) / (meanPredicted ** 2)) : 0;
  return { sample: perFixtureRows.length, meanActual: round(meanActual, 3), varianceActual: round(varianceOfResiduals, 3), meanPredicted: round(meanPredicted, 3), dispersionPhi: round(dispersionPhi, 5), overdispersed: dispersionPhi > 0.01 };
}
// Re-scores the SAME real (fixture, line) pairs already evaluated for Poisson, but with the
// negative-binomial probability instead, so the two distributions are compared on identical
// real holdout data -- never a separate, cherry-picked sample.
function reEvaluateWithNegativeBinomial(perFixtureRows, dispersionPhi) {
  const perLineRows = [];
  for (const row of perFixtureRows) for (const line of row.lines) {
    const predictedProb = negativeBinomialOverProb(row.predictedLambda, dispersionPhi, line.line);
    if (predictedProb !== null) perLineRows.push({ line: line.line, predictedProb, outcomeOver: line.outcomeOver });
  }
  return perLineRows;
}
const TRAIN_FRACTION = 0.7;
const MIN_FIXTURES_FOR_TRAIN_TEST_SPLIT = 20;
// A REAL held-out comparison: dispersion is fitted ONLY on the chronologically earlier train
// slice, then both Poisson and negative binomial are scored on the later, genuinely unseen test
// slice. This is the evidence-worthy comparison (fitOverdispersion+reEvaluateWithNegativeBinomial
// on the full sample elsewhere in this file is a same-sample DIAGNOSTIC only -- fitting the
// dispersion parameter and then scoring the improvement on the identical data overstates NB's
// apparent gain, so that result alone must never be treated as promotion evidence).
function chronologicalTrainTestSplit(perFixtureRows) {
  const sorted = [...perFixtureRows].filter(row => Number.isFinite(Date.parse(row.kickoff || ''))).sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  const splitIndex = Math.floor(sorted.length * TRAIN_FRACTION);
  return { train: sorted.slice(0, splitIndex), test: sorted.slice(splitIndex) };
}
function trainTestNegativeBinomialComparison(perFixtureRows) {
  if (perFixtureRows.length < MIN_FIXTURES_FOR_TRAIN_TEST_SPLIT) return { attempted: false, evidenceLevel: 'HELD_OUT_TEST_SPLIT', reason: 'INSUFFICIENT_SAMPLE_FOR_TRAIN_TEST_SPLIT', trainSample: 0, testSample: 0 };
  const { train, test } = chronologicalTrainTestSplit(perFixtureRows);
  if (!test.length) return { attempted: false, evidenceLevel: 'HELD_OUT_TEST_SPLIT', reason: 'INSUFFICIENT_SAMPLE_FOR_TRAIN_TEST_SPLIT', trainSample: train.length, testSample: test.length };
  const trainOverdispersion = fitOverdispersion(train);
  if (!trainOverdispersion.overdispersed) return { attempted: false, evidenceLevel: 'HELD_OUT_TEST_SPLIT', reason: trainOverdispersion.reason || 'NOT_OVERDISPERSED_ON_TRAIN', trainSample: train.length, testSample: test.length };
  const testLineRowsPoisson = test.flatMap(row => row.lines.map(line => ({ line: line.line, predictedProb: line.predictedProb, outcomeOver: line.outcomeOver })));
  const testLineRowsNegativeBinomial = reEvaluateWithNegativeBinomial(test, trainOverdispersion.dispersionPhi);
  const poissonTestScore = brierAndLogLoss(testLineRowsPoisson), nbTestScore = brierAndLogLoss(testLineRowsNegativeBinomial);
  const nbBetter = nbTestScore.brierScore !== null && poissonTestScore.brierScore !== null && nbTestScore.brierScore < poissonTestScore.brierScore;
  return {
    attempted: true, evidenceLevel: 'HELD_OUT_TEST_SPLIT', trainSample: train.length, testSample: test.length, dispersionPhiFitOnTrain: trainOverdispersion.dispersionPhi,
    poissonTestBrierScore: poissonTestScore.brierScore, poissonTestLogLoss: poissonTestScore.logLoss,
    negativeBinomialTestBrierScore: nbTestScore.brierScore, negativeBinomialTestLogLoss: nbTestScore.logLoss,
    recommendedDistribution: nbBetter ? 'negative_binomial' : 'poisson',
    note: nbBetter ? 'Negative binomial improved Brier on a genuinely held-out test slice (dispersion fit only on the earlier train slice) -- this is real model-selection evidence, but promotion still requires a deliberate follow-up PR, never an automatic switch.' : 'No real held-out improvement from negative binomial -- keeping Poisson.'
  };
}
function poisson(lambda, k) { return Math.exp(-lambda) * (lambda ** k) / factorial(k); }
function poissonOverProb(lambda, line, maxK = 80) { let under = 0, total = 0; for (let count = 0; count <= maxK; count++) { const p = poisson(lambda, count); total += p; if (count < line) under += p; } if (total <= 0) return null; return 1 - (under / total); }

function statValue(block, label) { if (!block) return null; const entry = (Array.isArray(block?.statistics) ? block.statistics : []).find(item => text(item?.type).toLowerCase() === label.toLowerCase()); return entry ? finite(entry.value) : null; }
function findTeamBlock(statisticsRows, teamId) { const canonicalId = canonicalWarehouseTeamId(teamId); return (Array.isArray(statisticsRows) ? statisticsRows : []).find(block => canonicalWarehouseTeamId(block?.team?.id) === canonicalId) || null; }

// One real (fixture, family) evaluation: as-of-correct opponent-adjusted prediction vs the real
// observed outcome for that exact match. Returns null (never a fabricated row) whenever either
// side lacks sufficient real as-of evidence, or the real observed statistic itself is missing.
async function evaluateFixture(env, fixture, family, maxFixturesPerTeam) {
  const kickoffMs = Date.parse(fixture?.date || '');
  if (!Number.isFinite(kickoffMs)) return null;
  const homeId = text(fixture.homeTeamId), awayId = text(fixture.awayTeamId);
  if (!homeId || !awayId) return null;
  const [homeCtx, awayCtx] = await Promise.all([
    fetchTeamStatisticalTendencyContext(env, homeId, maxFixturesPerTeam, kickoffMs),
    fetchTeamStatisticalTendencyContext(env, awayId, maxFixturesPerTeam, kickoffMs)
  ]);
  const fakeEvent = { sportingAnalysis: { homeStatisticalTendency: homeCtx, awayStatisticalTendency: awayCtx } };
  const lambdas = sporting.deriveShotLambdas(fakeEvent, family);
  if (!lambdas) return null;
  const detail = await readFixtureDetail(env, fixture.canonicalId);
  const statLabel = family === 'shots_on_target' ? 'Shots on Goal' : 'Total Shots';
  const homeBlock = findTeamBlock(detail?.statistics, homeId), awayBlock = findTeamBlock(detail?.statistics, awayId);
  const homeActual = statValue(homeBlock, statLabel), awayActual = statValue(awayBlock, statLabel);
  if (homeActual === null || awayActual === null) return null;
  const actual = homeActual + awayActual, predictedLambda = lambdas.homeLambda + lambdas.awayLambda;
  const lines = REFERENCE_LINES[family].map(line => { const predictedProb = poissonOverProb(predictedLambda, line); return predictedProb === null ? null : { line, predictedProb, outcomeOver: actual > line ? 1 : 0 }; }).filter(Boolean);
  return { fixtureId: fixture.canonicalId, competitionId: fixture.competitionId || null, kickoff: fixture.date, predictedLambda, actual, lines };
}

function brierAndLogLoss(rows) {
  if (!rows.length) return { brierScore: null, logLoss: null, sample: 0 };
  let brierSum = 0, logLossSum = 0, logLossSample = 0;
  for (const row of rows) {
    const p = Math.min(0.999999, Math.max(0.000001, row.predictedProb));
    brierSum += (p - row.outcomeOver) ** 2;
    logLossSum += -(row.outcomeOver * Math.log(p) + (1 - row.outcomeOver) * Math.log(1 - p));
    logLossSample += 1;
  }
  return { brierScore: round(brierSum / rows.length, 5), logLoss: round(logLossSum / logLossSample, 5), sample: rows.length };
}
function calibrationBins(rows, binCount = 10) {
  const bins = Array.from({ length: binCount }, (_, index) => ({ rangeLow: round(index / binCount, 2), rangeHigh: round((index + 1) / binCount, 2), predictedSum: 0, outcomeSum: 0, count: 0 }));
  for (const row of rows) { const index = Math.min(binCount - 1, Math.max(0, Math.floor(row.predictedProb * binCount))); const bin = bins[index]; bin.predictedSum += row.predictedProb; bin.outcomeSum += row.outcomeOver; bin.count += 1; }
  return bins.filter(bin => bin.count > 0).map(bin => ({ rangeLow: bin.rangeLow, rangeHigh: bin.rangeHigh, count: bin.count, meanPredictedProb: round(bin.predictedSum / bin.count, 4), realOverRate: round(bin.outcomeSum / bin.count, 4) }));
}
function hitRateByLine(rows) {
  const byLine = new Map();
  for (const row of rows) { const key = row.line; if (!byLine.has(key)) byLine.set(key, { line: key, count: 0, correct: 0 }); const entry = byLine.get(key); entry.count += 1; const predictedOver = row.predictedProb >= 0.5 ? 1 : 0; if (predictedOver === row.outcomeOver) entry.correct += 1; }
  return [...byLine.values()].sort((a, b) => a.line - b.line).map(entry => ({ line: entry.line, count: entry.count, hitRate: round(entry.correct / entry.count, 4) }));
}
function maeRmse(fixtureRows) {
  if (!fixtureRows.length) return { mae: null, rmse: null, sample: 0 };
  let absSum = 0, sqSum = 0;
  for (const row of fixtureRows) { const error = row.predictedLambda - row.actual; absSum += Math.abs(error); sqSum += error * error; }
  return { mae: round(absSum / fixtureRows.length, 3), rmse: round(Math.sqrt(sqSum / fixtureRows.length), 3), sample: fixtureRows.length };
}
function byCompetition(fixtureRows) {
  const map = new Map();
  for (const row of fixtureRows) { const key = row.competitionId || 'UNKNOWN'; if (!map.has(key)) map.set(key, { competitionId: key, fixtures: 0 }); map.get(key).fixtures += 1; }
  return [...map.values()].sort((a, b) => b.fixtures - a.fixtures);
}

const DEFAULT_MAX_AUTO_SEED_TEAMS = 300;
const MAX_AUTO_SEED_TEAMS_CAP = 1000;

// teamIds: an explicit caller-supplied list of canonical warehouse team ids. When omitted (or
// empty), this auto-seeds from the real team directory private-football-warehouse.js maintains
// incrementally on every real ingest (readTeamDirectory) -- never a fabricated or guessed list,
// only teams this warehouse has actually ingested real fixtures for. Pass teamIds explicitly to
// evaluate a specific subset instead.
async function runShotsModelCalibration(env = {}, { teamIds = [], maxFixturesPerTeam = DEFAULT_MAX_FIXTURES_PER_TEAM, maxAutoSeedTeams = DEFAULT_MAX_AUTO_SEED_TEAMS, nowMs = Date.now() } = {}) {
  const boundedMaxFixtures = Math.max(5, Math.min(MAX_FIXTURES_PER_TEAM_CAP, Number(maxFixturesPerTeam) || DEFAULT_MAX_FIXTURES_PER_TEAM));
  const { readInternalTeamContext, readTeamDirectory } = require('./private-football-warehouse.js');
  let resolvedTeamIds = teamIds, seedSource = 'explicit';
  if (!resolvedTeamIds.length) {
    const directory = await readTeamDirectory(env).catch(() => null);
    const boundedSeed = Math.max(1, Math.min(MAX_AUTO_SEED_TEAMS_CAP, Number(maxAutoSeedTeams) || DEFAULT_MAX_AUTO_SEED_TEAMS));
    resolvedTeamIds = (Array.isArray(directory?.items) ? directory.items : []).slice(0, boundedSeed).map(item => item.teamId).filter(Boolean);
    seedSource = 'team_directory_auto_seed';
  }
  const seenFixtures = new Map();
  for (const rawTeamId of resolvedTeamIds) {
    const teamId = text(rawTeamId); if (!teamId) continue;
    let ctx; try { ctx = await readInternalTeamContext(env, teamId); } catch { ctx = null; }
    const items = Array.isArray(ctx?.history?.items) ? ctx.history.items : [];
    for (const fixture of items) {
      if (!COMPLETED_STATUSES.has(text(fixture?.status).toUpperCase())) continue;
      const key = text(fixture?.canonicalId); if (!key || seenFixtures.has(key)) continue;
      seenFixtures.set(key, fixture);
    }
  }
  const fixtures = [...seenFixtures.values()];
  const families = ['total_shots', 'shots_on_target'], byFamily = {};
  for (const family of families) {
    const perFixtureRows = [], perLineRows = [];
    for (const fixture of fixtures) {
      const evaluated = await evaluateFixture(env, fixture, family, boundedMaxFixtures).catch(() => null);
      if (!evaluated) continue;
      perFixtureRows.push(evaluated);
      for (const line of evaluated.lines) perLineRows.push({ line: line.line, predictedProb: line.predictedProb, outcomeOver: line.outcomeOver, competitionId: evaluated.competitionId });
    }
    const { brierScore, logLoss, sample: lineSample } = brierAndLogLoss(perLineRows);
    const overdispersion = fitOverdispersion(perFixtureRows);
    // DIAGNOSTIC ONLY: dispersion fitted and scored on the SAME sample -- overstates NB's
    // apparent improvement (no true out-of-sample evaluation). Never sufficient alone as
    // promotion evidence; see trainTestNegativeBinomialComparison below for the real held-out
    // comparison, which is what any model-selection decision must actually be based on.
    let sameSampleDiagnostic = { attempted: false, evidenceLevel: 'DIAGNOSTIC_ONLY_SAME_SAMPLE', reason: overdispersion.reason || 'NOT_OVERDISPERSED', recommendedDistribution: 'poisson' };
    if (overdispersion.overdispersed) {
      const nbLineRows = reEvaluateWithNegativeBinomial(perFixtureRows, overdispersion.dispersionPhi);
      const nbScore = brierAndLogLoss(nbLineRows);
      const nbBetter = nbScore.brierScore !== null && brierScore !== null && nbScore.brierScore < brierScore;
      sameSampleDiagnostic = { attempted: true, evidenceLevel: 'DIAGNOSTIC_ONLY_SAME_SAMPLE', dispersionPhi: overdispersion.dispersionPhi, sample: nbScore.sample, brierScore: nbScore.brierScore, logLoss: nbScore.logLoss, poissonBrierScore: brierScore, poissonLogLoss: logLoss, recommendedDistribution: nbBetter ? 'negative_binomial' : 'poisson', note: 'DIAGNOSTIC ONLY (same-sample fit+score) -- not promotion evidence by itself. See trainTestComparison for the real held-out result.' };
    }
    const trainTestComparison = trainTestNegativeBinomialComparison(perFixtureRows);
    byFamily[family] = {
      family, fixturesScanned: fixtures.length, fixturesEvaluated: perFixtureRows.length, lineEvaluations: lineSample,
      meetsMinimumHoldoutSample: lineSample >= MIN_HOLDOUT_EVALUATIONS,
      brierScore, logLoss, calibrationBins: calibrationBins(perLineRows), hitRateByLine: hitRateByLine(perLineRows),
      expectedShotsError: maeRmse(perFixtureRows), byCompetition: byCompetition(perFixtureRows),
      overdispersion, sameSampleDiagnostic, trainTestComparison,
      roiSimulation: { available: false, reason: 'NO_REAL_HISTORICAL_BET365_SHOTS_ODDS_AVAILABLE' }
    };
  }
  const record = { schemaVersion: 2, generatedAt: new Date(nowMs).toISOString(), seedSource, teamIdsSupplied: teamIds.length, teamIdsEvaluated: resolvedTeamIds.length, uniqueFixturesConsidered: fixtures.length, families: byFamily, modelState: sporting.SHOTS_MODEL_STATE, note: 'Real as-of-time evaluation against already-ingested API-Football fixture statistics. No fabricated data; a family with fixturesEvaluated:0 simply has no real evidence yet.' };
  return record;
}

async function writeShotsModelCalibration(env, record) { const kv = env?.LIVE_KV; if (!kv?.put) return false; await kv.put(CALIBRATION_KV_KEY, JSON.stringify(record), { expirationTtl: 90 * 24 * 60 * 60 }); return true; }
async function readShotsModelCalibration(env) { const kv = env?.LIVE_KV; if (!kv?.get) return null; try { const raw = await kv.get(CALIBRATION_KV_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; } }

const DAILY_LAST_RUN_KEY = 'intelligence:shots-model:calibration:last-run:v1';
const DAILY_MIN_INTERVAL_MS = 24 * 60 * 60 * 1000;
// Real Cloudflare-native scheduling for calibration -- no GitHub Actions dependency (Actions is
// not a reliable execution lane in this repo). Wired into an existing hourly cron hook
// (see live-prematch-entrypoint-v52.js); this function's own last-run KV guard is what actually
// limits it to roughly once per day, so it stays cheap regardless of how often the caller ticks.
// The admin endpoint (POST /api/admin/shots-model/calibrate) remains available for an on-demand,
// immediate run outside this daily cadence.
async function runShotsModelCalibrationDaily(env = {}, { nowMs = Date.now(), minIntervalMs = DAILY_MIN_INTERVAL_MS } = {}) {
  const kv = env?.LIVE_KV; if (!kv?.get || !kv?.put) return { ok: false, skipped: true, reason: 'STORE_UNAVAILABLE' };
  let lastRunMs = 0; try { lastRunMs = Number(await kv.get(DAILY_LAST_RUN_KEY)) || 0; } catch { lastRunMs = 0; }
  if (nowMs - lastRunMs < minIntervalMs) return { ok: true, skipped: true, reason: 'MIN_INTERVAL_NOT_ELAPSED', lastRunAt: lastRunMs ? new Date(lastRunMs).toISOString() : null };
  await kv.put(DAILY_LAST_RUN_KEY, String(nowMs));
  const record = await runShotsModelCalibration(env, { nowMs });
  await writeShotsModelCalibration(env, record);
  return { ok: true, skipped: false, record };
}

module.exports = { CALIBRATION_KV_KEY, DAILY_LAST_RUN_KEY, DAILY_MIN_INTERVAL_MS, REFERENCE_LINES, MIN_HOLDOUT_EVALUATIONS, poissonOverProb, negativeBinomialOverProb, fitOverdispersion, reEvaluateWithNegativeBinomial, chronologicalTrainTestSplit, trainTestNegativeBinomialComparison, evaluateFixture, brierAndLogLoss, calibrationBins, hitRateByLine, maeRmse, runShotsModelCalibration, runShotsModelCalibrationDaily, writeShotsModelCalibration, readShotsModelCalibration };
