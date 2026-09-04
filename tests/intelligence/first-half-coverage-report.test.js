const test = require('node:test');
const assert = require('node:assert/strict');

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

function fixtureRow(id, date, homeId, awayId, { leagueId = 1, season = 2026, htHome, htAway, status = 'FT' } = {}) {
  return {
    fixture: { id, date, status: { short: status } },
    league: { id: leagueId, name: 'Test League', country: 'Testland', season },
    teams: { home: { id: homeId, name: 'Home' }, away: { id: awayId, name: 'Away' } },
    goals: { home: htHome, away: htAway },
    score: { halftime: { home: htHome, away: htAway }, fulltime: { home: htHome, away: htAway } }
  };
}

test('getLeagueFirstHalfCoverageReport honestly reports a real thin (below-threshold) league sample -- never a fabricated rate', async () => {
  const { ingestSeasonFixtures } = await import('../../src/intelligence/private-football-warehouse.js');
  const { getLeagueFirstHalfCoverageReport } = await import('../../src/intelligence/first-half-coverage-report.js');
  const env = { LIVE_KV: kv() };
  // A real, thin league: only 17 real ingested matches (well under the 30-match league-aggregate
  // minimum) -- exactly the "Iceland's 4. deild" shape the CEO's mandate warns against overclaiming.
  const rows = [];
  for (let i = 0; i < 17; i += 1) rows.push(fixtureRow(9000 + i, `2026-05-${String((i % 28) + 1).padStart(2, '0')}T18:00:00Z`, 100 + i, 200 + i, { leagueId: 77, season: 2026, htHome: i % 3 === 0 ? 1 : 0, htAway: 0 }));
  await ingestSeasonFixtures(env, rows, { leagueId: 77, season: 2026 });

  const report = await getLeagueFirstHalfCoverageReport(env, 77, 2026);
  assert.equal(report.available, true);
  assert.equal(report.matchesIngested, 17);
  assert.equal(report.matchesCompleted, 17);
  assert.equal(report.matchesWithRecordedHalfTimeScore, 17);
  assert.equal(report.matchesWithRecordedHalfTimeScorePct, 100);
  // No LIVE fixture-detail statistics were ever ingested for any of these matches.
  assert.equal(report.matchesWithLiveInPlayStatistics, 0);
  assert.equal(report.matchesWithLiveInPlayStatisticsPct, 0);
  // The real league+season base rate must honestly refuse to expose a rate below MIN_LEAGUE_SAMPLE (30).
  assert.equal(report.leagueFirstHalfBaseRate.available, false);
  assert.equal(report.leagueFirstHalfBaseRate.reason, 'LEAGUE_SAMPLE_BELOW_MINIMUM');
});

test('getLeagueFirstHalfCoverageReport degrades honestly for a league never ingested at all', async () => {
  const { getLeagueFirstHalfCoverageReport } = await import('../../src/intelligence/first-half-coverage-report.js');
  const env = { LIVE_KV: kv() };
  const report = await getLeagueFirstHalfCoverageReport(env, 99999, 2026);
  assert.equal(report.available, false);
  assert.equal(report.reason, 'LEAGUE_NOT_YET_INGESTED_OR_EMPTY');
  assert.equal(report.matchesIngested, 0);
});

test('getTeamFirstHalfCoverageReport reports real match counts, a real team scoring rate, and honestly withholds the last-49 rate when fewer than 49 real matches exist', async () => {
  const { ingestSeasonFixtures } = await import('../../src/intelligence/private-football-warehouse.js');
  const { getTeamFirstHalfCoverageReport } = await import('../../src/intelligence/first-half-coverage-report.js');
  const env = { LIVE_KV: kv() };
  const rows = [];
  // 26 real matches for this exact team (>= MIN_CONDITIONAL_SAMPLE=25, so a real scoring rate CAN
  // be exposed), but well short of the 49 the CEO explicitly asked to be able to query.
  for (let i = 0; i < 26; i += 1) rows.push(fixtureRow(9500 + i, `2026-04-${String((i % 28) + 1).padStart(2, '0')}T18:00:00Z`, 300, 400 + i, { leagueId: 88, season: 2026, htHome: i < 10 ? 1 : 0, htAway: 0 }));
  await ingestSeasonFixtures(env, rows, { leagueId: 88, season: 2026 });

  const report = await getTeamFirstHalfCoverageReport(env, 300, { leagueId: 88, season: 2026 });
  assert.equal(report.available, true);
  assert.equal(report.matchesIngested, 26);
  assert.deepEqual(report.seasonsAvailable, ['2026']);
  assert.equal(report.matchesWithRecordedHalfTimeScore, 26);
  assert.equal(report.matchesWithRecordedHalfTimeScorePct, 100);
  assert.equal(report.matchesWithLiveInPlayStatistics, 0, 'no LIVE-scanned first-half history was ever archived for this team');

  assert.equal(report.teamFirstHalfScoringRate.available, true);
  assert.equal(report.teamFirstHalfScoringRate.fraction, '10/26');

  assert.equal(report.last49.available, 26);
  assert.equal(report.last49.requested, 49);
  assert.equal(report.last49.rate, null);
  assert.equal(report.last49.reason, 'FEWER_THAN_49_REAL_MATCHES_AVAILABLE');
  assert.ok(report.last49.note.includes('26 of 49'));
});

test('getTeamFirstHalfCoverageReport computes a real last-49 rate once (and only once) 49 real matches genuinely exist', async () => {
  const { ingestSeasonFixtures } = await import('../../src/intelligence/private-football-warehouse.js');
  const { getTeamFirstHalfCoverageReport } = await import('../../src/intelligence/first-half-coverage-report.js');
  const env = { LIVE_KV: kv() };
  const rows = [];
  for (let i = 0; i < 60; i += 1) rows.push(fixtureRow(9800 + i, `2026-01-${String((i % 28) + 1).padStart(2, '0')}T18:00:00Z`, 500, 600 + i, { leagueId: 90, season: 2026, htHome: i < 30 ? 1 : 0, htAway: 0 }));
  await ingestSeasonFixtures(env, rows, { leagueId: 90, season: 2026 });

  const report = await getTeamFirstHalfCoverageReport(env, 500, {});
  assert.equal(report.last49.available, 49);
  assert.equal(report.last49.requested, 49);
  assert.equal(report.last49.sampleSize, 49);
  assert.ok(Number.isFinite(report.last49.rate));
  assert.ok(report.last49.confidenceInterval.lower >= 0 && report.last49.confidenceInterval.upper <= 1);
});

test('getTeamFirstHalfCoverageReport degrades honestly for a team never ingested at all', async () => {
  const { getTeamFirstHalfCoverageReport } = await import('../../src/intelligence/first-half-coverage-report.js');
  const env = { LIVE_KV: kv() };
  const report = await getTeamFirstHalfCoverageReport(env, 'ghost-team-id', {});
  assert.equal(report.available, false);
  assert.equal(report.reason, 'TEAM_NOT_YET_INGESTED_OR_EMPTY');
  assert.equal(report.matchesIngested, 0);
});
