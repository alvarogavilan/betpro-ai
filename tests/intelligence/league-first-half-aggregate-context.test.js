import test from 'node:test';
import assert from 'node:assert/strict';
import { getLeagueFirstHalfAggregateContext, MIN_LEAGUE_SAMPLE } from '../../src/intelligence/league-first-half-aggregate-context.js';
import { ingestSeasonFixtures } from '../../src/intelligence/private-football-warehouse.js';

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

// Mirrors the real API-Football /fixtures row shape (fixture.status, league.id/season,
// teams.home/away.id, goals.{home,away}, score.halftime.{home,away}) that
// private-football-warehouse.js's compactFixtureRow() reads -- same builder style as
// private-team-statistical-tendency-context.test.js's fixtureRow().
function fixtureRow(id, date, homeId, awayId, { leagueId = 1, season = 2026, ftHome, ftAway, htHome, htAway, status = 'FT' } = {}) {
  return {
    fixture: { id, date, status: { short: status } },
    league: { id: leagueId, name: 'Test League', country: 'Testland', season },
    teams: { home: { id: homeId, name: 'Home' }, away: { id: awayId, name: 'Away' } },
    goals: { home: ftHome, away: ftAway },
    score: { halftime: { home: htHome, away: htAway }, fulltime: { home: ftHome, away: ftAway } }
  };
}

// 30 real completed matches: 20 high-scoring (HT 1-0, FT 2-1 -- btts, over0.5/1.5/2.5 all true)
// and 10 low-scoring (HT 0-0, FT 1-0 -- only full-match over0.5 true, no btts, no first-half goal).
function buildSeason({ leagueId = 1, season = 2026, count = 30, highCount = 20 } = {}) {
  const rows = [];
  for (let i = 0; i < count; i += 1) {
    const id = 5000 + i, date = `2026-01-${String((i % 28) + 1).padStart(2, '0')}T20:00:00Z`;
    if (i < highCount) rows.push(fixtureRow(id, date, 100 + i, 200 + i, { leagueId, season, ftHome: 2, ftAway: 1, htHome: 1, htAway: 0 }));
    else rows.push(fixtureRow(id, date, 100 + i, 200 + i, { leagueId, season, ftHome: 1, ftAway: 0, htHome: 0, htAway: 0 }));
  }
  return rows;
}

test('real league-wide first-half and full-match base rates are aggregated from the real ingested season-fixtures partition', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, buildSeason({ leagueId: 1, season: 2026 }), { leagueId: 1, season: 2026 });

  const context = await getLeagueFirstHalfAggregateContext(env, 1, 2026);
  assert.equal(context.available, true);
  assert.equal(context.fixturesIndexed, 30);
  assert.equal(context.minimumSample, MIN_LEAGUE_SAMPLE);

  // First half: 20/30 matches had a first-half goal (over05), none reached 2 first-half goals.
  assert.equal(context.firstHalf.matches, 30);
  assert.equal(context.firstHalf.over05Pct, 66.7);
  assert.equal(context.firstHalf.over15Pct, 0);
  assert.equal(context.firstHalf.bttsPct, 0);

  // Full match: all 30 have >0.5 goals; 20/30 have >1.5 and >2.5; 20/30 are BTTS.
  assert.equal(context.fullMatch.matches, 30);
  assert.equal(context.fullMatch.over05Pct, 100);
  assert.equal(context.fullMatch.over15Pct, 66.7);
  assert.equal(context.fullMatch.over25Pct, 66.7);
  assert.equal(context.fullMatch.over35Pct, 0);
  assert.equal(context.fullMatch.bttsPct, 66.7);
  // Team-appearance base rate: 20 matches with both teams scoring (40 scoring appearances) plus
  // 10 matches with only the home team scoring (10 more) over 60 total team-appearances.
  assert.equal(context.fullMatch.teamAppearances, 60);
  assert.equal(context.fullMatch.scoredPct, 83.3);
});

test('honest degradation: a league+season with real matches below MIN_LEAGUE_SAMPLE never fabricates a rate', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, buildSeason({ leagueId: 2, season: 2026, count: 10, highCount: 10 }), { leagueId: 2, season: 2026 });

  const context = await getLeagueFirstHalfAggregateContext(env, 2, 2026);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'LEAGUE_SAMPLE_BELOW_MINIMUM');
  assert.equal(context.fixturesIndexed, 10);
  assert.equal(context.fullMatchesWithGoals, 10);
});

test('honest degradation: an un-ingested league+season returns NOT_ENOUGH_DATA, not a guess', async () => {
  const env = { LIVE_KV: kv() };
  const context = await getLeagueFirstHalfAggregateContext(env, 999, 2099);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'NOT_ENOUGH_DATA');
  assert.equal(context.fixturesIndexed, 0);
});

test('honest degradation: leagueId or season missing is refused up front', async () => {
  const env = { LIVE_KV: kv() };
  const missingLeague = await getLeagueFirstHalfAggregateContext(env, '', 2026);
  assert.equal(missingLeague.available, false);
  assert.equal(missingLeague.reason, 'LEAGUE_AND_SEASON_REQUIRED');
  const missingSeason = await getLeagueFirstHalfAggregateContext(env, 1, '');
  assert.equal(missingSeason.available, false);
  assert.equal(missingSeason.reason, 'LEAGUE_AND_SEASON_REQUIRED');
});

test('only real completed fixtures count -- a scheduled (not-yet-played) fixture never contributes a fabricated result', async () => {
  const env = { LIVE_KV: kv() };
  const rows = buildSeason({ leagueId: 3, season: 2026, count: 30, highCount: 20 });
  rows.push(fixtureRow(6000, '2026-02-01T20:00:00Z', 500, 600, { leagueId: 3, season: 2026, status: 'NS', ftHome: null, ftAway: null, htHome: null, htAway: null }));
  await ingestSeasonFixtures(env, rows, { leagueId: 3, season: 2026 });

  const context = await getLeagueFirstHalfAggregateContext(env, 3, 2026);
  assert.equal(context.available, true);
  assert.equal(context.fixturesIndexed, 30);
});

test('a fully indexed league+season with real goals but no real halftime-score ingestion yet still exposes a valid full-match bucket and an honest null first-half bucket', async () => {
  const env = { LIVE_KV: kv() };
  const rows = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({
      fixture: { id: 7000 + i, date: `2026-03-${String((i % 28) + 1).padStart(2, '0')}T20:00:00Z`, status: { short: 'FT' } },
      league: { id: 4, name: 'No Halftime League', country: 'Testland', season: 2026 },
      teams: { home: { id: 300 + i, name: 'Home' }, away: { id: 400 + i, name: 'Away' } },
      goals: { home: 1, away: 1 }
      // No score.halftime block at all -- a real, if incomplete, ingested row.
    });
  }
  await ingestSeasonFixtures(env, rows, { leagueId: 4, season: 2026 });

  const context = await getLeagueFirstHalfAggregateContext(env, 4, 2026);
  assert.equal(context.available, true);
  assert.equal(context.fullMatch.matches, 30);
  assert.equal(context.fullMatch.bttsPct, 100);
  assert.equal(context.firstHalf, null);
});
