// Closes the real gap this PR exists for: live-first-half-stat-archive.js records what a fixture
// LOOKED LIKE at a moment (minute, score, shots, xg, corners, cards) but never recorded what
// happened AFTER that moment, within the same first half -- the label a supervised model would
// need. This module adds that label, from real, already-ingested data only:
//
//   - did the snapshot's own team score again before half-time?
//   - did the opponent score before half-time?
//   - was there at least one more goal (either team) before half-time?
//   - (best-effort, real, never fabricated) the minute that next goal was first observed by
//   - the real half-time scoreline
//   - an honest "observation status" -- RESOLVED / TERMINATED_BEFORE_RESOLUTION / PENDING_UNRESOLVED
//
// Zero new API calls. The one real signal this module treats as authoritative for "what actually
// happened" is the fixture's own compactFixtureRow (private-football-warehouse.js), specifically
// its real `status` and `score.halftime` fields -- the exact same fields and the exact same
// COMPLETED_STATUSES vocabulary league-first-half-aggregate-context.js and
// private-team-statistical-tendency-context.js already trust for "this match is really over".
// That row only exists once the normal season-fixtures/backfill ingestion lanes have reached this
// fixture; until then this module reports PENDING_UNRESOLVED and labels nothing -- it never
// second-guesses a live scoreline string into a fabricated final score.
//
// This module intentionally does NOT itself discover which fixtures need checking by listing KV
// keys -- the KV binding this codebase uses is never enumerated anywhere in this repo (no
// `store.list(...)` call exists), so live-first-half-stat-archive.js instead maintains a small,
// explicit PENDING_LABEL_INDEX_KEY of real fixtureIds awaiting a label (see its own comment). This
// module owns resolving and shrinking that index.
import { readInternalTeamContext } from './private-football-warehouse.js';
import { FIXTURE_PREFIX, PENDING_LABEL_INDEX_KEY, MAX_PENDING_LABEL_FIXTURES } from './live-first-half-stat-archive.js';

const MODEL = 'live-first-half-outcome-labeling-v1';
// Real API-Football fixture status short codes. Duplicated (not imported) from
// league-first-half-aggregate-context.js's own COMPLETED_STATUSES for the same reason that module
// itself already documents duplicating MIN_LEAGUE_PRIOR_SAMPLE: this module needs its own
// defense-in-depth copy of "what counts as genuinely over", independent of any other module ever
// changing its own copy.
const COMPLETED_STATUSES = new Set(['FT', 'AET', 'PEN']);
// Real, provider-documented terminal statuses that mean a fixture will NEVER produce a real
// half-time score: postponed, cancelled, abandoned, awarded (technical result) or walkover. A
// fixture parked in these statuses is deliberately never labeled -- there is no real half-time to
// observe, and guessing one would be exactly the fabrication this whole feature exists to avoid.
// SUSP (suspended) and INT (interrupted) are deliberately excluded: both are real but transient --
// a suspended/interrupted match can still resume and reach a real half-time/full-time later, so a
// fixture parked there is honestly PENDING_UNRESOLVED, not terminated.
const TERMINATED_STATUSES = new Set(['PST', 'CANC', 'ABD', 'AWD', 'WO']);
// A first half cannot run longer than this in real football (normal 45' plus any plausible
// stoppage/suspension); a fixture still pending a real label this long after its first snapshot
// was archived is presumed to have fallen out of the LIVE feed (disconnection, provider gap, or a
// fixture the warehouse backfill will simply never reach) rather than genuinely still be mid-half.
const MAX_PENDING_AGE_MS = 6 * 60 * 60 * 1000;
const MAX_LABEL_ATTEMPTS_PER_RUN = 40;
// A durable, per-team, cross-fixture accumulator of REAL labeled first-half observations --
// distinct from live-first-half-stat-archive.js's own TEAM_PREFIX (which keeps only the single
// latest snapshot per fixture, for pace-normalized averages). This module's mandate is
// per-situation conditional statistics ("given this exact minute/score/shots situation, how often
// did a goal follow"), which needs every individually labeled snapshot, across many real matches,
// not just one row per match -- so it gets its own bounded per-team history.
// first-half-conditional-outcome-stats.js is the sole real reader of this key.
const OUTCOME_TEAM_PREFIX = 'betpro:live-first-half-outcome-labels:v1:team:';
const MAX_TEAM_OUTCOME_RECORDS = 2000;
// Exact bracket boundaries the CEO's mandate specifies for minute-conditioned statistics.
const MINUTE_BRACKETS = Object.freeze([[0, 10, '0-10'], [11, 20, '11-20'], [21, 30, '21-30'], [31, 40, '31-40'], [41, 45, '41-HT']]);

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function rawId(value) { const v = text(value); return v.includes(':') ? v.split(':').pop() : v; }
function canonicalFixtureId(value) { const raw = rawId(value); return raw ? `api-football:fixture:${raw}` : ''; }
async function readJson(store, key, fallback = null) { try { const raw = await store?.get?.(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
async function writeJson(store, key, value, ttlSeconds) { await store.put(key, JSON.stringify(value), ttlSeconds ? { expirationTtl: ttlSeconds } : undefined); }

// Real "H-A" scoreline string -> {home,away}. Same shape/parsing discipline as
// live-radar-verified-scan.js's own scoreGoals() -- null (never a guessed 0-0) whenever the string
// itself is missing or malformed, so a snapshot with no captured scoreline never gets labeled off
// an invented baseline.
export function parseScoreline(value) {
  const match = String(value ?? '').match(/^\s*(\d+)\s*-\s*(\d+)\s*$/);
  return match ? { home: Number(match[1]), away: Number(match[2]) } : null;
}

// The real half-time score off one fixture's compactFixtureRow (private-football-warehouse.js).
// Null (never 0) unless BOTH sides' halftime goals were actually ingested -- a missing field is
// not a verified 0-0, exactly the same discipline league-first-half-aggregate-context.js's own
// halfTimeGoals() already applies to this identical field.
function halfTimeScoreFrom(fixtureRow = {}) {
  const half = fixtureRow?.score?.halftime || {};
  const home = finite(half.home), away = finite(half.away);
  return home === null || away === null ? null : { home, away };
}

// Honest classification of what we really know about this fixture's outcome, straight off its
// real ingested status. Never infers "probably finished" from silence -- only a real status short
// code (or its real absence) decides the answer.
export function observationStatusFor(fixtureRow) {
  if (!fixtureRow) return { status: 'PENDING_UNRESOLVED', reason: 'FIXTURE_NOT_YET_INGESTED_INTO_WAREHOUSE' };
  const status = text(fixtureRow.status).toUpperCase();
  if (TERMINATED_STATUSES.has(status)) return { status: 'TERMINATED_BEFORE_RESOLUTION', reason: `FIXTURE_STATUS_${status}`, halfTimeScore: null };
  if (!COMPLETED_STATUSES.has(status)) return { status: 'PENDING_UNRESOLVED', reason: `FIXTURE_STATUS_${status || 'UNKNOWN'}_NOT_YET_TERMINAL`, halfTimeScore: null };
  const halfTimeScore = halfTimeScoreFrom(fixtureRow);
  if (!halfTimeScore) return { status: 'PENDING_UNRESOLVED', reason: 'HALF_TIME_SCORE_NOT_YET_INGESTED', halfTimeScore: null };
  return { status: 'RESOLVED', reason: null, halfTimeScore };
}

// Real, non-fabricated "minute of the next goal" -- the minute of the EARLIEST later archived
// snapshot whose scoreline already reflects the goal. This is a genuine real observation (an
// honest upper bound on the true goal minute, bounded by this fixture's own scan cadence), never a
// reconstructed/estimated exact minute -- getting the exact minute would require a real
// /fixtures/events call, which is out of scope (zero new API calls). When the archived tape itself
// never captured a later snapshot showing the change (the goal happened between the last archived
// snapshot and half-time), this honestly reports null with a real reason rather than guessing.
function nextGoalObservation(sortedSnapshots, index, at) {
  for (let i = index + 1; i < sortedSnapshots.length; i++) {
    const later = parseScoreline(sortedSnapshots[i].scoreline);
    if (later && (later.home > at.home || later.away > at.away)) {
      return { minute: finite(sortedSnapshots[i].minute), basis: 'EARLIEST_LATER_ARCHIVED_SNAPSHOT_WITH_INCREASED_SCORE' };
    }
  }
  return { minute: null, basis: 'GOAL_CONFIRMED_BY_HALF_TIME_SCORE_BUT_NOT_OBSERVED_WITHIN_ARCHIVED_TAPE' };
}

// Pure core: given one fixture's already-archived snapshot tape (live-first-half-stat-archive.js's
// FIXTURE_PREFIX record) and its real resolved fixture row (or null/pending/terminated), returns
// every snapshot labeled honestly. Exported standalone specifically so the labeling logic itself
// can be unit-tested without touching KV at all.
export function labelFirstHalfSnapshots(tape = {}, fixtureRow = null) {
  const snapshots = list(tape.snapshots);
  const observation = observationStatusFor(fixtureRow);
  const sorted = snapshots.slice().sort((a, b) => (finite(a.minute) ?? 0) - (finite(b.minute) ?? 0));
  if (observation.status !== 'RESOLVED') {
    return {
      model: MODEL, fixtureId: tape.fixtureId, observationStatus: observation.status, reason: observation.reason,
      halfTimeScore: null,
      labeledSnapshots: sorted.map(snapshot => ({ ...snapshot, outcome: { available: false, reason: observation.reason } }))
    };
  }
  const halfTimeScore = observation.halfTimeScore;
  const labeledSnapshots = sorted.map((snapshot, index) => {
    const at = parseScoreline(snapshot.scoreline);
    if (!at) return { ...snapshot, outcome: { available: false, reason: 'SNAPSHOT_SCORELINE_NOT_CAPTURED' } };
    const homeScoredAfter = halfTimeScore.home > at.home;
    const awayScoredAfter = halfTimeScore.away > at.away;
    const anotherGoalAfter = homeScoredAfter || awayScoredAfter;
    const nextGoal = anotherGoalAfter ? nextGoalObservation(sorted, index, at) : { minute: null, basis: 'NO_FURTHER_GOAL_BEFORE_HALF_TIME' };
    return {
      ...snapshot,
      outcome: {
        available: true, scoreAtSnapshot: at, halfTimeScore,
        homeScoredAfter, awayScoredAfter, anotherGoalAfter,
        nextGoalMinute: nextGoal.minute, nextGoalMinuteBasis: nextGoal.basis
      }
    };
  });
  return { model: MODEL, fixtureId: tape.fixtureId, observationStatus: 'RESOLVED', reason: null, halfTimeScore, labeledSnapshots };
}

// Projects a home/away-labeled outcome onto one team's own perspective (own team scored / opponent
// scored) -- the exact framing the CEO's mandate asks for. `side` is 'home' or 'away', matching
// teamRecord()'s own convention in live-first-half-stat-archive.js.
export function sideOutcome(outcome = {}, side = 'home') {
  if (!outcome?.available) return outcome;
  const ownScoredAfter = side === 'home' ? outcome.homeScoredAfter : outcome.awayScoredAfter;
  const opponentScoredAfter = side === 'home' ? outcome.awayScoredAfter : outcome.homeScoredAfter;
  return { ...outcome, side, ownScoredAfter, opponentScoredAfter };
}

// Real fixture row lookup -- zero new API calls. ingestSeasonFixtures() (private-football-
// warehouse.js) already pushes every ingested fixture into BOTH its home and away team's own
// team-history collection, so either side's real history can carry the authoritative row; checked
// home-first then away as a resilience fallback (ingestion of the two sides is not guaranteed to
// land in the exact same tick).
export async function resolveFixtureRow(env = {}, { fixtureId, homeTeamId, awayTeamId } = {}) {
  const canonicalId = canonicalFixtureId(fixtureId);
  if (!canonicalId) return null;
  for (const teamId of [homeTeamId, awayTeamId]) {
    if (!text(teamId)) continue;
    const context = await readInternalTeamContext(env, teamId, {});
    const match = list(context?.history?.items).find(item => text(item?.canonicalId) === canonicalId);
    if (match) return match;
  }
  return null;
}

export function minuteBracket(minute) {
  const m = finite(minute);
  if (m === null) return null;
  for (const [low, high, label] of MINUTE_BRACKETS) if (m >= low && m <= high) return label;
  return null;
}

// Projects one labeled fixture-tape snapshot into one team's own compact, durable observation
// record. Returns null when this snapshot has no usable label (outcome unavailable) or no real
// shot/xg/corner/card evidence at all for this side -- never a padded/zeroed record.
function compactObservation(labeledSnapshot = {}, side = 'home') {
  const outcome = labeledSnapshot.outcome;
  if (!outcome?.available) return null;
  const own = side === 'home' ? labeledSnapshot.home : labeledSnapshot.away;
  if (!own) return null;
  const sided = sideOutcome(outcome, side);
  return {
    fixtureId: labeledSnapshot.fixtureId,
    teamId: side === 'home' ? labeledSnapshot.homeTeamId : labeledSnapshot.awayTeamId,
    opponentTeamId: side === 'home' ? labeledSnapshot.awayTeamId : labeledSnapshot.homeTeamId,
    side, leagueId: labeledSnapshot.leagueId || null, season: labeledSnapshot.season || null,
    minute: labeledSnapshot.minute, minuteBracket: minuteBracket(labeledSnapshot.minute),
    scoreOwn: side === 'home' ? outcome.scoreAtSnapshot?.home ?? null : outcome.scoreAtSnapshot?.away ?? null,
    scoreOpponent: side === 'home' ? outcome.scoreAtSnapshot?.away ?? null : outcome.scoreAtSnapshot?.home ?? null,
    shotsOnTarget: own.shotsOnTarget ?? null, totalShots: own.totalShots ?? null, xg: own.xg ?? null,
    corners: own.corners ?? null, dangerousAttacks: own.dangerousAttacks ?? null, redCards: own.redCards ?? null,
    ownScoredAfter: sided.ownScoredAfter, opponentScoredAfter: sided.opponentScoredAfter, anotherGoalAfter: sided.anotherGoalAfter,
    observedAt: labeledSnapshot.observedAt
  };
}

async function appendTeamOutcomeRecords(store, teamId, records = []) {
  if (!text(teamId) || !records.length) return;
  const key = `${OUTCOME_TEAM_PREFIX}${encodeURIComponent(rawId(teamId))}`;
  const current = await readJson(store, key, { model: 'live-first-half-outcome-labels-team-v1', teamId: text(teamId), records: [] });
  const byIdentity = new Map(list(current.records).map(row => [`${row.fixtureId}:${row.minute}:${row.observedAt}`, row]));
  for (const record of records) byIdentity.set(`${record.fixtureId}:${record.minute}:${record.observedAt}`, record);
  const merged = [...byIdentity.values()].sort((a, b) => Date.parse(b.observedAt || '') - Date.parse(a.observedAt || '')).slice(0, MAX_TEAM_OUTCOME_RECORDS);
  await writeJson(store, key, { ...current, model: 'live-first-half-outcome-labels-team-v1', teamId: text(teamId), records: merged, updatedAt: new Date().toISOString() }, 60 * 60 * 24 * 400);
}

// Persists every real, individually-labeled snapshot of a RESOLVED fixture into both teams' own
// durable outcome histories. Only ever called for observationStatus RESOLVED -- a
// terminated/unresolved fixture has no real outcome to teach a conditional statistic, so it
// contributes nothing here (it is still recorded on the fixture tape itself for auditability).
export async function persistLabeledObservations(env = {}, tape = {}, labeledSnapshots = []) {
  const store = env.LIVE_KV;
  if (!store?.get || !store?.put) return { ok: false, reason: 'LIVE_KV_REQUIRED' };
  const homeRecords = labeledSnapshots.map(snapshot => compactObservation(snapshot, 'home')).filter(Boolean);
  const awayRecords = labeledSnapshots.map(snapshot => compactObservation(snapshot, 'away')).filter(Boolean);
  const homeTeamId = tape?.snapshots?.[0]?.homeTeamId || labeledSnapshots?.[0]?.homeTeamId;
  const awayTeamId = tape?.snapshots?.[0]?.awayTeamId || labeledSnapshots?.[0]?.awayTeamId;
  await Promise.all([appendTeamOutcomeRecords(store, homeTeamId, homeRecords), appendTeamOutcomeRecords(store, awayTeamId, awayRecords)]);
  return { ok: true, homeRecords: homeRecords.length, awayRecords: awayRecords.length };
}

export async function loadTeamFirstHalfOutcomeHistory(env = {}, teamId) {
  const store = env.LIVE_KV;
  if (!store?.get) return null;
  return readJson(store, `${OUTCOME_TEAM_PREFIX}${encodeURIComponent(rawId(teamId))}`, null);
}

async function readTape(store, fixtureId) { return readJson(store, `${FIXTURE_PREFIX}${encodeURIComponent(fixtureId)}`, null); }
async function writeTape(store, fixtureId, tape) { await store.put(`${FIXTURE_PREFIX}${encodeURIComponent(fixtureId)}`, JSON.stringify(tape), { expirationTtl: 60 * 60 * 24 * 400 }); }
async function readPendingIndex(store) { return readJson(store, PENDING_LABEL_INDEX_KEY, { model: 'live-first-half-outcome-labels-pending-index-v1', fixtures: [] }); }
async function writePendingIndex(store, index) { await writeJson(store, PENDING_LABEL_INDEX_KEY, { ...index, fixtures: list(index.fixtures).slice(-MAX_PENDING_LABEL_FIXTURES) }); }

// Attempts to resolve every pending fixture (bounded per run) into a real label, writes the
// labeled tape back in place (adding `outcome` per snapshot plus a fixture-level summary), and
// shrinks the pending index by exactly the fixtures that reached a real terminal answer --
// RESOLVED, TERMINATED_BEFORE_RESOLUTION, or (after MAX_PENDING_AGE_MS of never resolving) an
// honestly-reported UNRESOLVED_STALE giveup. A fixture that is still genuinely PENDING_UNRESOLVED
// and not yet stale is left in the index untouched for the next run -- never labeled early, never
// dropped early.
export async function labelPendingFirstHalfOutcomes(env = {}, options = {}) {
  const store = env.LIVE_KV;
  if (!store?.get || !store?.put) return { ok: false, skipped: true, reason: 'LIVE_KV_REQUIRED', model: MODEL };
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const index = await readPendingIndex(store);
  const pending = list(index.fixtures);
  if (!pending.length) return { ok: true, skipped: true, reason: 'NO_PENDING_FIRST_HALF_FIXTURES', model: MODEL, labeled: 0 };

  const attempted = pending.slice(0, Math.max(1, Math.min(MAX_LABEL_ATTEMPTS_PER_RUN, Number(options.maxAttempts) || MAX_LABEL_ATTEMPTS_PER_RUN)));
  const remaining = pending.slice(attempted.length);
  const results = [];
  for (const entry of attempted) {
    const tape = await readTape(store, entry.fixtureId);
    if (!tape) { results.push({ fixtureId: entry.fixtureId, outcome: 'DROPPED_NO_ARCHIVED_TAPE' }); continue; }
    const fixtureRow = await resolveFixtureRow(env, entry);
    const labeled = labelFirstHalfSnapshots(tape, fixtureRow);
    const stale = (nowMs - (Date.parse(entry.firstObservedAt) || nowMs)) > MAX_PENDING_AGE_MS;
    if (labeled.observationStatus === 'PENDING_UNRESOLVED' && !stale) {
      // Still genuinely unresolved and not yet stale -- keep it pending, label nothing yet.
      remaining.push(entry);
      results.push({ fixtureId: entry.fixtureId, outcome: 'STILL_PENDING' });
      continue;
    }
    const finalLabeled = labeled.observationStatus === 'PENDING_UNRESOLVED' && stale
      ? { ...labeled, observationStatus: 'UNRESOLVED_STALE', reason: 'NO_REAL_TERMINAL_STATUS_OBSERVED_WITHIN_MAX_PENDING_AGE' }
      : labeled;
    await writeTape(store, entry.fixtureId, { ...tape, snapshots: finalLabeled.labeledSnapshots, firstHalfOutcome: { observationStatus: finalLabeled.observationStatus, reason: finalLabeled.reason, halfTimeScore: finalLabeled.halfTimeScore, labeledAt: new Date(nowMs).toISOString() } });
    if (finalLabeled.observationStatus === 'RESOLVED') await persistLabeledObservations(env, tape, finalLabeled.labeledSnapshots);
    results.push({ fixtureId: entry.fixtureId, outcome: finalLabeled.observationStatus });
  }
  await writePendingIndex(store, { ...index, fixtures: remaining });
  return {
    ok: true, skipped: false, model: MODEL, attempted: attempted.length, remainingPending: remaining.length,
    resolved: results.filter(r => r.outcome === 'RESOLVED').length,
    terminated: results.filter(r => r.outcome === 'TERMINATED_BEFORE_RESOLUTION').length,
    stillPending: results.filter(r => r.outcome === 'STILL_PENDING').length,
    unresolvedStale: results.filter(r => r.outcome === 'UNRESOLVED_STALE').length,
    droppedNoTape: results.filter(r => r.outcome === 'DROPPED_NO_ARCHIVED_TAPE').length,
    results
  };
}

export { MODEL, COMPLETED_STATUSES, TERMINATED_STATUSES, MAX_PENDING_AGE_MS, MAX_LABEL_ATTEMPTS_PER_RUN, OUTCOME_TEAM_PREFIX, MAX_TEAM_OUTCOME_RECORDS, MINUTE_BRACKETS };
export default { labelFirstHalfSnapshots, labelPendingFirstHalfOutcomes, observationStatusFor, resolveFixtureRow, sideOutcome, parseScoreline, minuteBracket, persistLabeledObservations, loadTeamFirstHalfOutcomeHistory };
