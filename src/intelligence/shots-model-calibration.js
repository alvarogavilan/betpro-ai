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

// teamIds: an explicit, caller-supplied list of canonical warehouse team ids to evaluate --
// this module deliberately does not attempt to auto-discover "every team in the warehouse"
// (no such directory/index exists yet in private-football-warehouse.js), so the caller (an
// admin operation, or a future scheduled job once one is wired) is responsible for supplying a
// real, non-fabricated seed list (e.g. teams recently seen in real PREMATCH discovery).
async function runShotsModelCalibration(env = {}, { teamIds = [], maxFixturesPerTeam = DEFAULT_MAX_FIXTURES_PER_TEAM, nowMs = Date.now() } = {}) {
  const boundedMaxFixtures = Math.max(5, Math.min(MAX_FIXTURES_PER_TEAM_CAP, Number(maxFixturesPerTeam) || DEFAULT_MAX_FIXTURES_PER_TEAM));
  const { readInternalTeamContext } = require('./private-football-warehouse.js');
  const seenFixtures = new Map();
  for (const rawTeamId of teamIds) {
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
    byFamily[family] = {
      family, fixturesScanned: fixtures.length, fixturesEvaluated: perFixtureRows.length, lineEvaluations: lineSample,
      meetsMinimumHoldoutSample: lineSample >= MIN_HOLDOUT_EVALUATIONS,
      brierScore, logLoss, calibrationBins: calibrationBins(perLineRows), hitRateByLine: hitRateByLine(perLineRows),
      expectedShotsError: maeRmse(perFixtureRows), byCompetition: byCompetition(perFixtureRows),
      roiSimulation: { available: false, reason: 'NO_REAL_HISTORICAL_BET365_SHOTS_ODDS_AVAILABLE' }
    };
  }
  const record = { schemaVersion: 1, generatedAt: new Date(nowMs).toISOString(), teamIdsSupplied: teamIds.length, uniqueFixturesConsidered: fixtures.length, families: byFamily, modelState: sporting.SHOTS_MODEL_STATE, note: 'Real as-of-time evaluation against already-ingested API-Football fixture statistics. No fabricated data; a family with fixturesEvaluated:0 simply has no real evidence yet.' };
  return record;
}

async function writeShotsModelCalibration(env, record) { const kv = env?.LIVE_KV; if (!kv?.put) return false; await kv.put(CALIBRATION_KV_KEY, JSON.stringify(record), { expirationTtl: 90 * 24 * 60 * 60 }); return true; }
async function readShotsModelCalibration(env) { const kv = env?.LIVE_KV; if (!kv?.get) return null; try { const raw = await kv.get(CALIBRATION_KV_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; } }

module.exports = { CALIBRATION_KV_KEY, REFERENCE_LINES, MIN_HOLDOUT_EVALUATIONS, poissonOverProb, evaluateFixture, brierAndLogLoss, calibrationBins, hitRateByLine, maeRmse, runShotsModelCalibration, writeShotsModelCalibration, readShotsModelCalibration };
