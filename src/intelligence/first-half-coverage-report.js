// Honest, real per-league/team coverage reporting for the first-half historical/statistical
// capability this PR builds. Zero new API calls -- everything here is read straight off data this
// codebase has already ingested/persisted (private-football-warehouse.js's season-fixtures and
// team-history partitions, plus live-first-half-stat-archive.js's own LIVE-scanned team history).
//
// This module makes no attempt to make coverage look better than it really is: a thin league (the
// CEO named Iceland's 4. deild as a real test case -- this module does not special-case it, it
// simply reports whatever the real ingested data says) reports real small numbers, real missing-
// data counts, and an honest "N of 49 requested" for the last-49-matches query rather than ever
// computing or implying a 49-match rate off fewer than 49 real matches.
import { readSeasonFixturePartition, readInternalTeamContext, readFixtureDetail } from './private-football-warehouse.js';
import { getLeagueFirstHalfAggregateContext } from './league-first-half-aggregate-context.js';
import { loadFirstHalfTeamHistory } from './live-first-half-stat-archive.js';
import { wilsonInterval, MIN_CONDITIONAL_SAMPLE } from './first-half-conditional-outcome-stats.js';

const MODEL = 'first-half-coverage-report-v1';
// Same real API-Football "genuinely finished" vocabulary this whole PR already standardizes on
// (league-first-half-aggregate-context.js, private-team-statistical-tendency-context.js,
// live-first-half-outcome-labeling.js) -- duplicated locally per this codebase's own established
// convention for small defense-in-depth threshold/vocabulary constants.
const COMPLETED_STATUSES = new Set(['FT', 'AET', 'PEN']);
const LAST_N_REQUESTED = 49;
// Checking "does this fixture have real LIVE in-play statistics ingested" costs one KV read per
// fixture (readFixtureDetail) -- cheap individually, but unbounded over an entire season/team
// history would not be. Bounded the same way private-team-statistical-tendency-context.js already
// bounds its own per-fixture detail scan (MAX_FIXTURES_SCANNED_CAP=100) -- kept here at a matching
// order of magnitude.
const MAX_FIXTURES_SCANNED_FOR_LIVE_STATS = 100;

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function pct(count, total) { return total > 0 ? Math.round((count / total) * 1000) / 10 : null; }
function rawIdOf(canonicalId) { const v = text(canonicalId); return v.includes(':') ? v.split(':').pop() : v; }
function canonicalTeamId(value) { const raw = text(value); if (!raw) return ''; return raw.startsWith('api-football:team:') ? raw : `api-football:team:${raw}`; }

// Real half-time goals off a compactFixtureRow's score.halftime block. Null (never 0) unless both
// sides were actually ingested -- same discipline as every other reader of this field in this PR.
function halfTimeGoals(fixture = {}) {
  const half = fixture?.score?.halftime || {};
  const home = finite(half.home), away = finite(half.away);
  return home === null || away === null ? null : { home, away };
}
function isCompleted(fixture = {}) { return COMPLETED_STATUSES.has(text(fixture.status).toUpperCase()); }

function rateWithInterval(rows, minSample = MIN_CONDITIONAL_SAMPLE) {
  const n = rows.length;
  if (n < minSample) return { available: false, sampleSize: n, minimumSample: minSample, reason: 'SAMPLE_BELOW_MINIMUM' };
  const successes = rows.filter(Boolean).length;
  return { available: true, sampleSize: n, successes, fraction: `${successes}/${n}`, rate: Math.round((successes / n) * 1000) / 10, confidenceInterval: wilsonInterval(successes, n) };
}

// Real "did this fixture have any LIVE in-play statistics ingested" signal, scanned over at most
// MAX_FIXTURES_SCANNED_FOR_LIVE_STATS real fixtures. A fixture-detail row with no real
// /fixtures/statistics rows at all counts as NOT covered -- never assumed present.
async function countFixturesWithLiveStats(env, fixtures) {
  const scanned = fixtures.slice(0, MAX_FIXTURES_SCANNED_FOR_LIVE_STATS);
  let withStats = 0;
  for (const fixture of scanned) {
    const detail = await readFixtureDetail(env, fixture.canonicalId);
    if (list(detail?.statistics).length) withStats += 1;
  }
  return { scanned: scanned.length, withStats };
}

// Real coverage for one league+season: how many real matches are actually ingested, what real
// fraction of them carry a recorded half-time score, and what real fraction show real LIVE
// in-play statistics (shots, shots on target, etc). Never estimates a league not yet indexed --
// returns available:false with a real reason instead.
export async function getLeagueFirstHalfCoverageReport(env = {}, rawLeagueId, season) {
  const leagueId = text(rawLeagueId), seasonKey = text(season);
  if (!leagueId || !seasonKey) return { model: MODEL, available: false, reason: 'LEAGUE_AND_SEASON_REQUIRED' };
  const partition = await readSeasonFixturePartition(env, leagueId, seasonKey);
  const fixtures = list(partition?.items);
  if (!fixtures.length) return { model: MODEL, available: false, leagueId, season: seasonKey, reason: 'LEAGUE_NOT_YET_INGESTED_OR_EMPTY', matchesIngested: 0 };

  const completed = fixtures.filter(isCompleted);
  const withHalfTimeScore = completed.filter(fixture => halfTimeGoals(fixture) !== null);
  const liveStats = await countFixturesWithLiveStats(env, completed);
  const league = await getLeagueFirstHalfAggregateContext(env, leagueId, seasonKey);

  return {
    model: MODEL, available: true, leagueId, season: seasonKey,
    matchesIngested: fixtures.length, matchesCompleted: completed.length,
    matchesWithRecordedHalfTimeScore: withHalfTimeScore.length,
    matchesWithRecordedHalfTimeScorePct: pct(withHalfTimeScore.length, completed.length),
    matchesScannedForLiveInPlayStatistics: liveStats.scanned,
    matchesWithLiveInPlayStatistics: liveStats.withStats,
    matchesWithLiveInPlayStatisticsPct: pct(liveStats.withStats, liveStats.scanned),
    liveInPlayStatisticsScanCappedAt: MAX_FIXTURES_SCANNED_FOR_LIVE_STATS,
    leagueFirstHalfBaseRate: league,
    note: liveStats.scanned < completed.length ? `matchesWithLiveInPlayStatistics is scanned over only the first ${liveStats.scanned} of ${completed.length} completed matches (bounded to avoid an unbounded per-match KV read) -- its % is relative to that scanned subset, not the full completed count.` : null
  };
}

// Real coverage for one team, optionally scoped to a real league+season. Reports real ingested
// match counts, real seasons actually seen for this team (only ever the seasons this team's own
// ingested history really contains -- never an exhaustive provider-side season list, since this KV
// binding cannot be enumerated), the team's own real first-half scoring rate (with a Wilson
// interval, gated by MIN_CONDITIONAL_SAMPLE), the league's own real first-half base rate for
// comparison, and the CEO's explicit last-49-matches query -- computed ONLY when 49 real matches
// with a recorded half-time score genuinely exist in scope, otherwise reported as
// "N of 49 requested" with no implied rate.
export async function getTeamFirstHalfCoverageReport(env = {}, rawTeamId, { leagueId = null, season = null } = {}) {
  const canonicalId = canonicalTeamId(rawTeamId);
  if (!canonicalId) return { model: MODEL, available: false, reason: 'TEAM_ID_REQUIRED' };
  const context = await readInternalTeamContext(env, canonicalId, {});
  const items = list(context?.history?.items);
  if (!items.length) return { model: MODEL, available: false, teamId: canonicalId, reason: 'TEAM_NOT_YET_INGESTED_OR_EMPTY', matchesIngested: 0 };

  const seasonsAvailable = [...new Set(items.map(item => text(item.season)).filter(Boolean))].sort();
  let scoped = items;
  if (text(leagueId)) { const wantedLeague = text(leagueId).startsWith('api-football:league:') ? text(leagueId) : `api-football:league:${text(leagueId)}`; scoped = scoped.filter(item => text(item.competitionId) === wantedLeague); }
  if (text(season)) scoped = scoped.filter(item => text(item.season) === text(season));

  const completed = scoped.filter(isCompleted);
  const withHalfTimeScore = completed.filter(fixture => halfTimeGoals(fixture) !== null);

  const liveHistory = await loadFirstHalfTeamHistory(env, canonicalId);
  const liveFixtureIds = new Set(list(liveHistory?.fixtures).map(fixture => text(fixture.fixtureId)));
  const withLiveStats = completed.filter(fixture => liveFixtureIds.has(rawIdOf(fixture.canonicalId)));

  const scoredFlags = withHalfTimeScore.map(fixture => {
    const half = halfTimeGoals(fixture);
    const isHome = text(fixture.homeTeamId) === canonicalId;
    const own = isHome ? half.home : half.away;
    return own > 0;
  });
  const teamFirstHalfScoringRate = rateWithInterval(scoredFlags);

  const sortedByDateDesc = withHalfTimeScore.slice().sort((a, b) => (Date.parse(b.date || '') || 0) - (Date.parse(a.date || '') || 0));
  const last49Pool = sortedByDateDesc.slice(0, LAST_N_REQUESTED);
  const last49Flags = last49Pool.map(fixture => { const half = halfTimeGoals(fixture); const isHome = text(fixture.homeTeamId) === canonicalId; return (isHome ? half.home : half.away) > 0; });
  let last49;
  if (last49Pool.length >= LAST_N_REQUESTED) {
    const successes = last49Flags.filter(Boolean).length;
    last49 = { requested: LAST_N_REQUESTED, available: last49Pool.length, sampleSize: last49Pool.length, successes, fraction: `${successes}/${last49Pool.length}`, rate: Math.round((successes / last49Pool.length) * 1000) / 10, confidenceInterval: wilsonInterval(successes, last49Pool.length) };
  } else {
    last49 = { requested: LAST_N_REQUESTED, available: last49Pool.length, rate: null, reason: `FEWER_THAN_${LAST_N_REQUESTED}_REAL_MATCHES_AVAILABLE`, note: `${last49Pool.length} of ${LAST_N_REQUESTED} requested real matches available -- no 49-match rate is computed or implied.` };
  }

  const leagueBaseRate = text(leagueId) && text(season) ? await getLeagueFirstHalfAggregateContext(env, leagueId, season) : null;

  return {
    model: MODEL, available: true, teamId: canonicalId,
    leagueId: text(leagueId) || null, season: text(season) || null,
    matchesIngested: items.length, matchesInScope: scoped.length, seasonsAvailable,
    matchesCompletedInScope: completed.length,
    matchesWithRecordedHalfTimeScore: withHalfTimeScore.length,
    matchesWithRecordedHalfTimeScorePct: pct(withHalfTimeScore.length, completed.length),
    matchesWithLiveInPlayStatistics: withLiveStats.length,
    matchesWithLiveInPlayStatisticsPct: pct(withLiveStats.length, completed.length),
    teamFirstHalfScoringRate,
    leagueFirstHalfBaseRate: leagueBaseRate,
    last49: last49,
    minimumSample: MIN_CONDITIONAL_SAMPLE,
    uncertaintyMethod: 'WILSON_SCORE_95PCT',
    source: 'real ingested api-football season-fixtures / team-history partitions plus this team\'s own real LIVE-scanned first-half history; zero new API calls'
  };
}

export { MODEL, COMPLETED_STATUSES, LAST_N_REQUESTED, MAX_FIXTURES_SCANNED_FOR_LIVE_STATS };
export default { getLeagueFirstHalfCoverageReport, getTeamFirstHalfCoverageReport };
