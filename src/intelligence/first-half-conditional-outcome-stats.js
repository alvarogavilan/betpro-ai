// Real conditional first-half statistics, segmented by situation -- built entirely on top of the
// real, individually-labeled LIVE snapshots live-first-half-outcome-labeling.js already persists
// per team (OUTCOME_TEAM_PREFIX). Zero new API calls; this is pure aggregation over already-
// labeled, already-ingested observations.
//
// Every exposed rate carries BOTH the raw fraction (e.g. "8/9") and a real, computed uncertainty
// interval (Wilson score interval, 95%) -- never a bare percentage presented as if it were
// precise. Any bucket whose real sample is below MIN_CONDITIONAL_SAMPLE returns
// available:false with the real sample size instead of a rate -- exactly the same
// available:false-plus-reason degradation this codebase already uses everywhere else (see
// league-first-half-aggregate-context.js, private-team-statistical-tendency-context.js).
//
// Dimensions segmented (CEO mandate, section 3): league+season, team, home vs away, opponent
// identity, minute bracket (0-10/11-20/21-30/31-40/41-HT), current scoreline, shots on target,
// total shots, real xG (only when actually present -- never derived/estimated), corners,
// dangerous attacks (this codebase's real pressure-equivalent LIVE metric), red cards, real
// squad-strength (confirmed absences, joined against live-fixture-team-context.js's real
// /injuries ingestion -- see squadStrengthBuckets() below), and a recent-(last
// 49)-vs-full-historical-sample split.
import { loadTeamFirstHalfOutcomeHistory } from './live-first-half-outcome-labeling.js';
import { readFixtureDetail } from './private-football-warehouse.js';

const MODEL = 'first-half-conditional-outcome-stats-v1';
// Same evidentiary bar this codebase already trusts for a single team's own full historical
// signal (live-history-probability-calibrator.js's MIN_FULL_SAMPLE). Duplicated rather than
// cross-module-imported -- that module is CommonJS and this one is ESM, and every other real
// threshold constant in this codebase is already independently duplicated per module with its own
// justification comment (see league-first-half-aggregate-context.js's MIN_LEAGUE_PRIOR_SAMPLE) --
// rather than risk one module's threshold silently drifting because of another module's own
// tuning, each conditional bucket here carries its own explicit, defense-in-depth copy.
const MIN_CONDITIONAL_SAMPLE = 25;
const RECENT_WINDOW = 49;
const Z_95 = 1.959963985;

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function round1(value) { return Math.round(value * 1000) / 10; }
function round3(value) { return Math.round(value * 1000) / 1000; }

// Wilson score interval (95%, z=1.96) -- picked over a naive normal-approximation interval
// specifically because it stays well-behaved (never dips below 0 or above 1, never collapses to a
// zero-width interval at k=0 or k=n) at the small real sample sizes this feature will spend most of
// its life reporting. Documented here as the single source of truth for "which interval, and why"
// so every dimension below stays consistent.
export function wilsonInterval(successes, n, z = Z_95) {
  const k = Math.max(0, finite(successes) || 0), total = Math.max(0, finite(n) || 0);
  if (total <= 0) return { lower: null, upper: null, z, method: 'WILSON_SCORE_95PCT' };
  const p = k / total, z2 = z * z;
  const denominator = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / denominator;
  return { lower: round3(Math.max(0, center - margin)), upper: round3(Math.min(1, center + margin)), z, method: 'WILSON_SCORE_95PCT' };
}

// Core honest-degradation primitive: given a set of already-evaluable records (each contributing a
// real true/false) and a boolean-returning predicate, returns the raw fraction plus a Wilson
// interval when the real sample clears MIN_CONDITIONAL_SAMPLE, or an explicit unavailable result
// (with the real sample size) otherwise. Never a rate built off fewer than the minimum.
export function conditionalRate(records = [], predicate = () => null, minSample = MIN_CONDITIONAL_SAMPLE) {
  const rows = list(records);
  const n = rows.length;
  if (n < minSample) return { available: false, reason: 'SAMPLE_BELOW_MINIMUM', sampleSize: n, minimumSample: minSample };
  const successes = rows.filter(row => predicate(row) === true).length;
  return {
    available: true, sampleSize: n, successes, fraction: `${successes}/${n}`,
    rate: round1(successes / n), confidenceInterval: wilsonInterval(successes, n), minimumSample: minSample
  };
}

function groupBy(records = [], keyFn) {
  const groups = new Map();
  for (const record of records) {
    const key = keyFn(record);
    if (key === null || key === undefined || key === '') continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return groups;
}

function bucketByGroup(records, keyFn, predicate, minSample = MIN_CONDITIONAL_SAMPLE) {
  const groups = groupBy(records, keyFn);
  const output = {};
  for (const [key, rows] of groups) output[key] = conditionalRate(rows, predicate, minSample);
  return output;
}

export function minuteBracketOf(minute) {
  const m = finite(minute);
  if (m === null) return null;
  if (m <= 10) return '0-10';
  if (m <= 20) return '11-20';
  if (m <= 30) return '21-30';
  if (m <= 40) return '31-40';
  return '41-HT';
}
function countBucket(value, edges) {
  const n = finite(value); if (n === null) return null;
  for (let i = 0; i < edges.length; i++) if (n <= edges[i]) return i === 0 ? `0-${edges[0]}` : `${edges[i - 1] + 1}-${edges[i]}`;
  return `${edges[edges.length - 1] + 1}+`;
}
const SOT_EDGES = [1, 2, 3, 4];
const SHOTS_EDGES = [3, 6, 9, 12];
const CORNERS_EDGES = [2, 4, 6, 8];
const DANGEROUS_ATTACKS_EDGES = [15, 25, 35, 45];
function rawId(value) { const v = text(value); return v.includes(':') ? v.split(':').pop() : v; }
function xgBucketOf(xg) { const n = finite(xg); if (n === null) return null; if (n < 0.25) return '0-0.25'; if (n < 0.5) return '0.25-0.5'; if (n < 0.75) return '0.5-0.75'; if (n < 1) return '0.75-1'; return '1+'; }
function scorelineKeyOf(record) { return record.scoreOwn === null || record.scoreOwn === undefined || record.scoreOpponent === null || record.scoreOpponent === undefined ? null : `${record.scoreOwn}-${record.scoreOpponent}`; }
function redCardsKeyOf(redCards) { const n = finite(redCards); if (n === null) return null; return n >= 2 ? '2+' : String(n); }
function sortRecentFirst(records) { return list(records).slice().sort((a, b) => Date.parse(b.observedAt || '') - Date.parse(a.observedAt || '')); }

const OWN_SCORED = record => record.ownScoredAfter;
const OPPONENT_SCORED = record => record.opponentScoredAfter;
const ANOTHER_GOAL = record => record.anotherGoalAfter;

// The three real outcome events this module reports a conditional rate for, matching section 1's
// labeling contract exactly: did the team's OWN side score again, did the OPPONENT score, was
// there ANY further goal before half-time.
const EVENTS = Object.freeze({ ownScores: OWN_SCORED, opponentScores: OPPONENT_SCORED, anotherGoal: ANOTHER_GOAL });

function allEventRates(records, minSample = MIN_CONDITIONAL_SAMPLE) {
  const output = {};
  for (const [name, predicate] of Object.entries(EVENTS)) output[name] = conditionalRate(records, predicate, minSample);
  return output;
}
function allEventBuckets(records, keyFn, minSample = MIN_CONDITIONAL_SAMPLE) {
  const output = {};
  for (const [name, predicate] of Object.entries(EVENTS)) output[name] = bucketByGroup(records, keyFn, predicate, minSample);
  return output;
}

// Real squad-strength dimension: joins each labeled snapshot against the real, already-ingested
// confirmed-absence data live-fixture-team-context.js archived for that exact fixture (real
// API-Football /injuries rows, written into the same fixture-detail warehouse record
// readFixtureDetail() already serves elsewhere in this codebase -- one KV read per DISTINCT
// fixture in this team's own record set, never per snapshot, and zero new API calls). A fixture
// whose real injuries were never ingested for it (LIVE lineup/injury enrichment only runs for the
// small set of already-Bet365-verified candidates -- see that module's own header comment) is
// honestly excluded from this dimension rather than assumed to have zero absences.
async function squadStrengthBuckets(env, records, minSample = MIN_CONDITIONAL_SAMPLE) {
  const uniqueFixtureIds = [...new Set(records.map(record => record.fixtureId).filter(Boolean))];
  const detailByFixture = new Map();
  for (const fixtureId of uniqueFixtureIds) {
    let detail = null;
    try { detail = await readFixtureDetail(env, fixtureId); } catch { detail = null; }
    detailByFixture.set(fixtureId, detail);
  }
  const withRealAbsenceCount = [];
  for (const record of records) {
    const injuries = detailByFixture.get(record.fixtureId)?.injuries;
    if (!Array.isArray(injuries)) continue;
    const ownTeamRaw = rawId(record.teamId);
    const confirmedAbsences = injuries.filter(injury => String(injury?.teamId ?? '') === ownTeamRaw).length;
    withRealAbsenceCount.push({ ...record, confirmedAbsences });
  }
  const bucketKey = row => row.confirmedAbsences === 0 ? '0' : row.confirmedAbsences <= 2 ? '1-2' : '3+';
  return {
    available: withRealAbsenceCount.length > 0,
    recordsWithRealAbsenceData: withRealAbsenceCount.length, totalRecords: records.length,
    buckets: allEventBuckets(withRealAbsenceCount, bucketKey, minSample),
    note: withRealAbsenceCount.length ? null : 'NO_REAL_LINEUP_OR_INJURY_DATA_INGESTED_FOR_THESE_FIXTURES_YET',
    source: 'real confirmed-absence rows ingested by live-fixture-team-context.js (/injuries); zero new API calls'
  };
}

// Real, per-team, situation-conditioned first-half statistics -- pure aggregation over this team's
// own real labeled LIVE snapshots (live-first-half-outcome-labeling.js's OUTCOME_TEAM_PREFIX
// accumulator). Honest degradation at every level: no labeled observations yet -> available:false;
// a real dimension with too few real records -> that one bucket reports available:false with its
// real sample size, every sibling bucket unaffected.
export async function getFirstHalfConditionalStats(env = {}, { teamId, opponentTeamId = null, leagueId = null, season = null, minSample = MIN_CONDITIONAL_SAMPLE } = {}) {
  if (!text(teamId)) return { model: MODEL, available: false, reason: 'TEAM_ID_REQUIRED' };
  const history = await loadTeamFirstHalfOutcomeHistory(env, teamId);
  const records = list(history?.records);
  if (!records.length) return { model: MODEL, available: false, teamId: text(teamId), reason: 'NO_LABELED_FIRST_HALF_OBSERVATIONS_YET', sampleSize: 0, minimumSample: minSample };

  const recent = sortRecentFirst(records).slice(0, RECENT_WINDOW);
  const xgRecords = records.filter(record => record.xg !== null && record.xg !== undefined);
  const redCardRecords = records.filter(record => record.redCards !== null && record.redCards !== undefined);

  const result = {
    model: MODEL, available: true, teamId: text(teamId), generatedAt: new Date().toISOString(),
    sampleSize: records.length, minimumSample: minSample, uncertaintyMethod: 'WILSON_SCORE_95PCT',
    overall: allEventRates(records, minSample),
    recentVsFull: {
      recent: {
        requested: RECENT_WINDOW, available: recent.length, rates: allEventRates(recent, minSample),
        note: recent.length < RECENT_WINDOW ? `${recent.length} of ${RECENT_WINDOW} requested real matches available -- each rate below is still independently gated by minimumSample, never upgraded to imply a full 49-match sample.` : null
      },
      full: { available: records.length, rates: allEventRates(records, minSample) }
    },
    byLeagueSeason: allEventBuckets(records, record => (record.leagueId && record.season) ? `${record.leagueId}:${record.season}` : null, minSample),
    byVenue: allEventBuckets(records, record => record.side, minSample),
    byOpponent: allEventBuckets(records, record => record.opponentTeamId, minSample),
    byMinuteBracket: allEventBuckets(records, record => record.minuteBracket || minuteBracketOf(record.minute), minSample),
    byScoreline: allEventBuckets(records, scorelineKeyOf, minSample),
    byShotsOnTarget: allEventBuckets(records.filter(record => record.shotsOnTarget !== null), record => countBucket(record.shotsOnTarget, SOT_EDGES), minSample),
    byTotalShots: allEventBuckets(records.filter(record => record.totalShots !== null), record => countBucket(record.totalShots, SHOTS_EDGES), minSample),
    byXg: { recordsWithRealXg: xgRecords.length, totalRecords: records.length, buckets: allEventBuckets(xgRecords, record => xgBucketOf(record.xg), minSample), note: xgRecords.length ? null : 'NO_REAL_XG_INGESTED_FOR_THIS_TEAM_YET' },
    byCorners: allEventBuckets(records.filter(record => record.corners !== null), record => countBucket(record.corners, CORNERS_EDGES), minSample),
    byDangerousAttacks: allEventBuckets(records.filter(record => record.dangerousAttacks !== null), record => countBucket(record.dangerousAttacks, DANGEROUS_ATTACKS_EDGES), minSample),
    byRedCards: { recordsWithRealRedCardData: redCardRecords.length, totalRecords: records.length, buckets: allEventBuckets(redCardRecords, record => redCardsKeyOf(record.redCards), minSample), note: redCardRecords.length ? null : 'NO_REAL_RED_CARD_DATA_CAPTURED_FOR_THIS_TEAM_YET' },
    squadStrength: await squadStrengthBuckets(env, records, minSample),
    source: 'real labeled LIVE first-half snapshots (live-first-half-outcome-labeling.js); zero new API calls'
  };
  if (leagueId && season) result.scopedToLeagueSeason = conditionalRate(records.filter(record => text(record.leagueId) === text(leagueId) && text(record.season) === text(season)), OWN_SCORED, minSample);
  if (opponentTeamId) result.scopedToOpponent = result.byOpponent[text(opponentTeamId)] || conditionalRate([], OWN_SCORED, minSample);
  return result;
}

export { MODEL, MIN_CONDITIONAL_SAMPLE, RECENT_WINDOW, Z_95 };
export default { getFirstHalfConditionalStats, conditionalRate, wilsonInterval, minuteBracketOf };
