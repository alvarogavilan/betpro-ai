import { readSeasonFixturePartition } from './private-football-warehouse.js';

const MODEL = 'league-first-half-aggregate-context-v1';

// Minimum real distinct completed matches required before a league-level base rate is trusted at
// all, per bucket (full-match / first-half), independently. A handful of matches makes a "league
// rate" indistinguishable from noise -- a single 3-goal first half already swings a 10-match
// average by more than 10 percentage points. 30 matches is roughly a third of a single
// round-robin season for an 18-20 team top-flight league (each team plays ~17-19 home-or-away
// fixtures across a season), and is the same order of magnitude this codebase already treats as
// "enough real signal" for a single team's own history (MIN_FULL_SAMPLE=25 in
// live-history-probability-calibrator.js) -- a league rate pools many teams' matches at once, so
// asking for a comparable real-match count keeps it honest rather than looser than the
// team-level bar it exists only to supplement.
const MIN_LEAGUE_SAMPLE = 30;
const COMPLETED_STATUSES = new Set(['FT', 'AET', 'PEN']);

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function finite(value) { if (value === null || value === undefined || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; }
function pct(count, total) { return total > 0 ? Math.round((count / total) * 1000) / 10 : null; }

// Real full-time goals off this league+season's already-ingested compactFixtureRow (private-
// football-warehouse.js). Null (never 0) whenever either side's real goal count was never
// ingested for this fixture -- a missing field is not a verified 0-0.
function fullTimeGoals(fixture = {}) {
  const home = finite(fixture?.goals?.home), away = finite(fixture?.goals?.away);
  return home === null || away === null ? null : { home, away };
}
// Real halftime score off the same real ingested row's score.halftime block (a standard
// API-Football /fixtures field). Same null-not-zero discipline as fullTimeGoals.
function halfTimeGoals(fixture = {}) {
  const half = fixture?.score?.halftime || {};
  const home = finite(half.home), away = finite(half.away);
  return home === null || away === null ? null : { home, away };
}

// Real, league-wide first-half (and full-match) goal-market base rate -- pure aggregation over
// this league+season's already-ingested /fixtures season partition (private-football-
// warehouse.js's ingestSeasonFixtures(), read back via readSeasonFixturePartition(); populated by
// existing backfill lanes such as private-football-warehouse-backfill.js and
// private-football-daily-refresh-v3.js). Zero new API calls.
//
// Closes a real gap in live-history-probability-calibrator.js: sampleReliability() drops a team's
// own historical weight straight to 0 the instant its sample is below MIN_FULL_SAMPLE, with no
// intermediate signal between "genuine team-specific history" and "raw live-model probability
// alone". A real league base rate -- e.g. "in this competition, first-half over 0.5 goals happens
// in X% of matches, over a real sample of N real matches" -- is legitimate statistical signal that
// belongs in exactly that gap, at a weight this module never controls (see
// MAX_LEAGUE_PRIOR_WEIGHT in the calibrator).
//
// Honest degradation: a league+season not yet indexed at all, or one with real ingested matches
// but under MIN_LEAGUE_SAMPLE of them, returns available:false (or a null bucket) rather than an
// estimated rate. `fullMatch` and `firstHalf` are gated on their own real sample independently --
// a season with plenty of full-time results but incomplete halftime-score ingestion (or vice
// versa) must not let one bucket borrow trust from the other.
export async function getLeagueFirstHalfAggregateContext(env = {}, rawLeagueId, season) {
  const leagueId = text(rawLeagueId), seasonKey = text(season);
  if (!leagueId || !seasonKey) return { model: MODEL, available: false, reason: 'LEAGUE_AND_SEASON_REQUIRED' };

  const partition = await readSeasonFixturePartition(env, leagueId, seasonKey);
  const fixtures = list(partition?.items).filter(item => COMPLETED_STATUSES.has(text(item?.status).toUpperCase()));
  if (!fixtures.length) return { model: MODEL, available: false, leagueId, season: seasonKey, reason: 'NOT_ENOUGH_DATA', fixturesIndexed: 0, minimumSample: MIN_LEAGUE_SAMPLE };

  let fullMatches = 0, bttsCount = 0, over05 = 0, over15 = 0, over25 = 0, over35 = 0, teamAppearances = 0, teamScoredCount = 0;
  let firstHalfMatches = 0, fhOver05 = 0, fhOver15 = 0, fhOver25 = 0, fhBtts = 0;

  for (const fixture of fixtures) {
    const full = fullTimeGoals(fixture);
    if (full) {
      fullMatches += 1;
      const total = full.home + full.away;
      if (full.home > 0 && full.away > 0) bttsCount += 1;
      if (total > 0.5) over05 += 1;
      if (total > 1.5) over15 += 1;
      if (total > 2.5) over25 += 1;
      if (total > 3.5) over35 += 1;
      teamAppearances += 2;
      if (full.home > 0) teamScoredCount += 1;
      if (full.away > 0) teamScoredCount += 1;
    }
    const half = halfTimeGoals(fixture);
    if (half) {
      firstHalfMatches += 1;
      const total = half.home + half.away;
      if (total > 0.5) fhOver05 += 1;
      if (total > 1.5) fhOver15 += 1;
      if (total > 2.5) fhOver25 += 1;
      if (half.home > 0 && half.away > 0) fhBtts += 1;
    }
  }

  const fullMatch = fullMatches >= MIN_LEAGUE_SAMPLE ? {
    matches: fullMatches, over05Pct: pct(over05, fullMatches), over15Pct: pct(over15, fullMatches), over25Pct: pct(over25, fullMatches), over35Pct: pct(over35, fullMatches),
    bttsPct: pct(bttsCount, fullMatches), scoredPct: pct(teamScoredCount, teamAppearances), teamAppearances
  } : null;
  const firstHalf = firstHalfMatches >= MIN_LEAGUE_SAMPLE ? {
    matches: firstHalfMatches, over05Pct: pct(fhOver05, firstHalfMatches), over15Pct: pct(fhOver15, firstHalfMatches), over25Pct: pct(fhOver25, firstHalfMatches), bttsPct: pct(fhBtts, firstHalfMatches)
  } : null;

  if (!fullMatch && !firstHalf) {
    return { model: MODEL, available: false, leagueId, season: seasonKey, reason: 'LEAGUE_SAMPLE_BELOW_MINIMUM', fixturesIndexed: fixtures.length, fullMatchesWithGoals: fullMatches, firstHalfMatchesWithHalftimeScore: firstHalfMatches, minimumSample: MIN_LEAGUE_SAMPLE };
  }

  return {
    model: MODEL, available: true, leagueId, season: seasonKey, minimumSample: MIN_LEAGUE_SAMPLE,
    fixturesIndexed: fixtures.length, fullMatchesWithGoals: fullMatches, firstHalfMatchesWithHalftimeScore: firstHalfMatches,
    fullMatch, firstHalf,
    source: 'real ingested api-football season-fixtures partition (private-football-warehouse.js readSeasonFixturePartition); zero new API calls'
  };
}

export { MODEL, MIN_LEAGUE_SAMPLE, COMPLETED_STATUSES };
export default { getLeagueFirstHalfAggregateContext };
