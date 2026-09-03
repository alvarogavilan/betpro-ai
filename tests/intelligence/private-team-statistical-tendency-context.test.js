import test from 'node:test';
import assert from 'node:assert/strict';
import { getTeamStatisticalTendencyContext } from '../../src/intelligence/private-team-statistical-tendency-context.js';
import { ingestSeasonFixtures, ingestFixtureStatistics, ingestFixtureEvents } from '../../src/intelligence/private-football-warehouse.js';

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

function fixtureRow(id, date, homeId, awayId, { leagueId = 1, season = 2026 } = {}) {
  return {
    fixture: { id, date, status: { short: 'FT' } },
    league: { id: leagueId, name: 'La Liga', country: 'Spain', season },
    teams: { home: { id: homeId, name: 'Real Sociedad' }, away: { id: awayId, name: 'Rival' } },
    goals: { home: 2, away: 1 }, score: { fulltime: { home: 2, away: 1 } }
  };
}

test('real corners/shots/cards tendency is aggregated from real ingested fixture statistics, split by home/away venue', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [
    fixtureRow(501, '2026-01-01T20:00:00Z', 1, 9),
    fixtureRow(502, '2026-01-08T20:00:00Z', 9, 1)
  ], { leagueId: 1, season: 2026 });
  await ingestFixtureStatistics(env, 501, [
    { team: { id: 1 }, statistics: [{ type: 'Corner Kicks', value: 6 }, { type: 'Total Shots', value: 14 }, { type: 'Shots on Goal', value: 5 }, { type: 'Yellow Cards', value: 2 }, { type: 'Red Cards', value: 0 }] },
    { team: { id: 9 }, statistics: [{ type: 'Corner Kicks', value: 3 }, { type: 'Total Shots', value: 8 }, { type: 'Shots on Goal', value: 2 }, { type: 'Yellow Cards', value: 1 }, { type: 'Red Cards', value: 0 }] }
  ], { source: 'test' });
  await ingestFixtureStatistics(env, 502, [
    { team: { id: 1 }, statistics: [{ type: 'Corner Kicks', value: 4 }, { type: 'Total Shots', value: 10 }, { type: 'Shots on Goal', value: 3 }, { type: 'Yellow Cards', value: 1 }, { type: 'Red Cards', value: 1 }] },
    { team: { id: 9 }, statistics: [{ type: 'Corner Kicks', value: 5 }, { type: 'Total Shots', value: 11 }, { type: 'Shots on Goal', value: 4 }, { type: 'Yellow Cards', value: 0 }, { type: 'Red Cards', value: 0 }] }
  ], { source: 'test' });

  const context = await getTeamStatisticalTendencyContext(env, 1);
  assert.equal(context.available, true);
  assert.equal(context.fixturesScanned, 2);
  assert.equal(context.matchesWithRealStatisticsData, 2);
  assert.equal(context.corners.perMatch, 5);
  assert.equal(context.corners.matches, 2);
  assert.equal(context.corners.home.perMatch, 6);
  assert.equal(context.corners.home.matches, 1);
  assert.equal(context.corners.away.perMatch, 4);
  assert.equal(context.corners.away.matches, 1);
  assert.equal(context.shots.total.perMatch, 12);
  assert.equal(context.shots.onTarget.perMatch, 4);
  assert.equal(context.cards.yellow.perMatch, 1.5);
  assert.equal(context.cards.red.perMatch, 0.5);
  assert.equal(context.cards.total.perMatch, 2);
});

test('honest degradation: team id required', async () => {
  const context = await getTeamStatisticalTendencyContext({}, null);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'TEAM_ID_REQUIRED');
});

test('honest degradation: no KV binding', async () => {
  const context = await getTeamStatisticalTendencyContext({}, 1);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'TEAM_STATISTICAL_TENDENCY_KV_MISSING');
});

test('honest degradation: team not yet indexed at all', async () => {
  const context = await getTeamStatisticalTendencyContext({ LIVE_KV: kv() }, 9999);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'NOT_ENOUGH_DATA');
  assert.equal(context.fixturesScanned, 0);
});

test('honest degradation: indexed fixtures exist but no real statistics/events have been ingested yet -- never a fabricated zero', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [fixtureRow(601, '2026-01-01T20:00:00Z', 1, 9)], { leagueId: 1, season: 2026 });
  // No ingestFixtureStatistics/ingestFixtureEvents call -- no real detail data exists yet.
  const context = await getTeamStatisticalTendencyContext(env, 1);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'NOT_ENOUGH_DATA');
  assert.equal(context.matchesWithRealStatisticsData, 0);
  assert.equal(context.matchesWithRealEventsData, 0);
});

test('a field with no real reported statistic stays null, never a fabricated 0, even when the team-fixture pair otherwise has real data', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [fixtureRow(701, '2026-01-01T20:00:00Z', 1, 9)], { leagueId: 1, season: 2026 });
  // Real statistics row exists for this team, but it never reports Corner Kicks or Red Cards at
  // all (a real, if incomplete, provider response) -- must stay null, not 0.
  await ingestFixtureStatistics(env, 701, [
    { team: { id: 1 }, statistics: [{ type: 'Total Shots', value: 9 }, { type: 'Yellow Cards', value: 1 }] },
    { team: { id: 9 }, statistics: [{ type: 'Total Shots', value: 7 }] }
  ], { source: 'test' });

  const context = await getTeamStatisticalTendencyContext(env, 1);
  assert.equal(context.available, true);
  assert.equal(context.corners.perMatch, null);
  assert.equal(context.corners.matches, 0);
  assert.equal(context.shots.total.perMatch, 9);
  // Yellow present, Red absent -> team card total stays null (never yellow + assumed-0 red).
  assert.equal(context.cards.yellow.perMatch, 1);
  assert.equal(context.cards.red.perMatch, null);
  assert.equal(context.cards.total.perMatch, null);
});

test('cards fall back to real /fixtures/events counting only when the statistics row has neither card field at all', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [fixtureRow(801, '2026-01-01T20:00:00Z', 1, 9)], { leagueId: 1, season: 2026 });
  // Statistics row exists (so corners/shots are real) but never mentions cards for this team --
  // real per-team events are used instead, since they ARE present for this team in this match.
  await ingestFixtureStatistics(env, 801, [
    { team: { id: 1 }, statistics: [{ type: 'Corner Kicks', value: 5 }, { type: 'Total Shots', value: 10 }] }
  ], { source: 'test' });
  await ingestFixtureEvents(env, 801, [
    { type: 'Goal', detail: 'Normal Goal', team: { id: 1 } },
    { type: 'Card', detail: 'Yellow Card', team: { id: 1 } },
    { type: 'Card', detail: 'Second Yellow card', team: { id: 1 } },
    { type: 'Card', detail: 'Yellow Card', team: { id: 9 } }
  ], { source: 'test' });

  const context = await getTeamStatisticalTendencyContext(env, 1);
  assert.equal(context.available, true);
  assert.equal(context.corners.perMatch, 5);
  // 2 real "yellow" detail events (first yellow + the second-yellow event itself) and 1 real red
  // (the second yellow triggering it) -- mirrors intelligence-evidence-join.js's own
  // refereeCardTally exactly.
  assert.equal(context.cards.yellow.perMatch, 2);
  assert.equal(context.cards.red.perMatch, 1);
  assert.equal(context.cards.total.perMatch, 3);
});

test('penalties are counted only from this team\'s own real events, and stay null (not 0) when this team has no events at all for a match', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [fixtureRow(901, '2026-01-01T20:00:00Z', 1, 9)], { leagueId: 1, season: 2026 });
  await ingestFixtureEvents(env, 901, [
    { type: 'Goal', detail: 'Penalty', team: { id: 1 } },
    { type: 'Goal', detail: 'Normal Goal', team: { id: 9 } }
  ], { source: 'test' });

  const contextTeam1 = await getTeamStatisticalTendencyContext(env, 1);
  assert.equal(contextTeam1.penaltiesWon.perMatch, 1);

  const contextTeam9 = await getTeamStatisticalTendencyContext(env, 9);
  // Team 9 has a real event in this match (its own goal), so a real 0 penalties is legitimate.
  assert.equal(contextTeam9.penaltiesWon.perMatch, 0);
});

test('explicit competitionId scoping restricts the aggregation to that real competition only', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [fixtureRow(1001, '2026-01-01T20:00:00Z', 1, 9, { leagueId: 2 })], { leagueId: 2, season: 2026 });
  await ingestFixtureStatistics(env, 1001, [{ team: { id: 1 }, statistics: [{ type: 'Corner Kicks', value: 10 }] }], { source: 'test' });
  await ingestSeasonFixtures(env, [fixtureRow(1002, '2026-01-08T20:00:00Z', 1, 9, { leagueId: 1 })], { leagueId: 1, season: 2026 });
  await ingestFixtureStatistics(env, 1002, [{ team: { id: 1 }, statistics: [{ type: 'Corner Kicks', value: 2 }] }], { source: 'test' });

  const cupOnly = await getTeamStatisticalTendencyContext(env, 1, { competitionId: 2 });
  assert.equal(cupOnly.available, true);
  assert.equal(cupOnly.corners.perMatch, 10);
  assert.equal(cupOnly.scope, 'competitionId');
});

test('maxFixtures bounds how many of the most recent real fixtures get scanned', async () => {
  const env = { LIVE_KV: kv() };
  const rows = [];
  for (let i = 0; i < 5; i += 1) rows.push(fixtureRow(1100 + i, `2026-01-${String(i + 1).padStart(2, '0')}T20:00:00Z`, 1, 9));
  await ingestSeasonFixtures(env, rows, { leagueId: 1, season: 2026 });
  for (let i = 0; i < 5; i += 1) await ingestFixtureStatistics(env, 1100 + i, [{ team: { id: 1 }, statistics: [{ type: 'Corner Kicks', value: i + 1 }] }], { source: 'test' });

  const context = await getTeamStatisticalTendencyContext(env, 1, { maxFixtures: 2 });
  assert.equal(context.fixturesScanned, 2);
  // The two most recent (by date) fixtures are 1103 (value 4) and 1104 (value 5) -> average 4.5.
  assert.equal(context.corners.perMatch, 4.5);
});
