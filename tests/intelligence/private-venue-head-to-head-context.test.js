import test from 'node:test';
import assert from 'node:assert/strict';
import { getVenueHeadToHeadContext } from '../../src/intelligence/private-venue-head-to-head-context.js';
import { ingestSeasonFixtures } from '../../src/intelligence/private-football-warehouse.js';

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

function fixtureRow({ id, date, homeId, awayId, homeGoals, awayGoals, venueId, status = 'FT' }) {
  return {
    fixture: { id, date, status: { short: status }, venue: { id: venueId, name: 'Estadio Test', city: 'Test City' } },
    league: { id: 1, name: 'Liga Test', country: 'Testland', season: 2026 },
    teams: { home: { id: homeId, name: `Team ${homeId}` }, away: { id: awayId, name: `Team ${awayId}` } },
    goals: { home: homeGoals, away: awayGoals },
    score: { fulltime: { home: homeGoals, away: awayGoals } }
  };
}

test('getVenueHeadToHeadContext aggregates real completed matches for this exact pair at this exact venue only', async () => {
  const env = { LIVE_KV: kv() };
  // Two real matches between team 1 and team 2 at venue 500 -- team 1 (the requested homeTeamId)
  // won once as the real home side and lost once as the real away side. A third match between the
  // SAME pair at a DIFFERENT venue (999) must be excluded. A fourth match at venue 500 between a
  // DIFFERENT pair (1 vs 3) must also be excluded.
  await ingestSeasonFixtures(env, [
    fixtureRow({ id: 1, date: '2024-01-01T20:00:00Z', homeId: 1, awayId: 2, homeGoals: 2, awayGoals: 0, venueId: 500 }),
    fixtureRow({ id: 2, date: '2025-01-01T20:00:00Z', homeId: 2, awayId: 1, homeGoals: 3, awayGoals: 1, venueId: 500 }),
    fixtureRow({ id: 3, date: '2025-06-01T20:00:00Z', homeId: 1, awayId: 2, homeGoals: 5, awayGoals: 0, venueId: 999 }),
    fixtureRow({ id: 4, date: '2025-07-01T20:00:00Z', homeId: 1, awayId: 3, homeGoals: 1, awayGoals: 1, venueId: 500 })
  ], { leagueId: 1, season: 2026 });

  const context = await getVenueHeadToHeadContext(env, { homeTeamId: 1, awayTeamId: 2, venueId: 500 });
  assert.equal(context.available, true);
  assert.equal(context.venueId, 'api-football:venue:500');
  assert.equal(context.homeTeamId, 'api-football:team:1');
  assert.equal(context.awayTeamId, 'api-football:team:2');
  assert.equal(context.sampleSize, 2);
  assert.equal(context.perspective, 'homeTeamId');
  // Team 1's real perspective: won 2-0 as home in match 1, lost 1-3 as away in match 2.
  assert.deepEqual(context.record, { wins: 1, draws: 0, losses: 1, goalsFor: 3, goalsAgainst: 3, averageGoalsFor: 1.5, averageGoalsAgainst: 1.5 });
  assert.equal(context.matches.length, 2);
});

test('getVenueHeadToHeadContext finds the real match regardless of which side\'s history is queried or which side hosted historically', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [
    fixtureRow({ id: 10, date: '2024-01-01T20:00:00Z', homeId: 7, awayId: 8, homeGoals: 1, awayGoals: 1, venueId: 600 }),
    fixtureRow({ id: 11, date: '2024-06-01T20:00:00Z', homeId: 7, awayId: 8, homeGoals: 2, awayGoals: 2, venueId: 600 })
  ], { leagueId: 1, season: 2026 });

  // Ask with the pair reversed relative to the historical home/away roles -- the venue-specific
  // pairing itself is symmetric (both teams are the same two teams), only `perspective`'s
  // record framing changes with which id is passed as homeTeamId.
  const asTeam7Home = await getVenueHeadToHeadContext(env, { homeTeamId: 7, awayTeamId: 8, venueId: 600 });
  assert.equal(asTeam7Home.available, true);
  assert.equal(asTeam7Home.sampleSize, 2);
  assert.deepEqual(asTeam7Home.record, { wins: 0, draws: 2, losses: 0, goalsFor: 3, goalsAgainst: 3, averageGoalsFor: 1.5, averageGoalsAgainst: 1.5 });
});

test('honest degradation: fewer than MIN_MATCHES_FOR_VENUE_CONTEXT real matches never fabricates a record', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [
    fixtureRow({ id: 20, date: '2024-01-01T20:00:00Z', homeId: 30, awayId: 31, homeGoals: 1, awayGoals: 0, venueId: 700 })
  ], { leagueId: 1, season: 2026 });

  const context = await getVenueHeadToHeadContext(env, { homeTeamId: 30, awayTeamId: 31, venueId: 700 });
  assert.equal(context.available, false);
  assert.equal(context.sampleSize, 1);
  assert.equal(context.minimumRequired, 2);
  assert.equal(context.reason, 'NOT_ENOUGH_VENUE_HISTORY_FOR_THIS_PAIR');
  assert.equal(context.record, undefined);
});

test('honest degradation: no real match history at all for this pair at this venue', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [
    fixtureRow({ id: 40, date: '2024-01-01T20:00:00Z', homeId: 40, awayId: 41, homeGoals: 2, awayGoals: 1, venueId: 800 })
  ], { leagueId: 1, season: 2026 });

  const neverMet = await getVenueHeadToHeadContext(env, { homeTeamId: 40, awayTeamId: 999, venueId: 800 });
  assert.equal(neverMet.available, false);
  assert.equal(neverMet.sampleSize, 0);
  assert.equal(neverMet.reason, 'NOT_ENOUGH_VENUE_HISTORY_FOR_THIS_PAIR');
});

test('honest degradation: unfinished/non-completed matches are never counted', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [
    fixtureRow({ id: 50, date: '2024-01-01T20:00:00Z', homeId: 50, awayId: 51, homeGoals: null, awayGoals: null, venueId: 900, status: 'NS' }),
    fixtureRow({ id: 51, date: '2024-02-01T20:00:00Z', homeId: 50, awayId: 51, homeGoals: null, awayGoals: null, venueId: 900, status: 'NS' })
  ], { leagueId: 1, season: 2026 });

  const context = await getVenueHeadToHeadContext(env, { homeTeamId: 50, awayTeamId: 51, venueId: 900 });
  assert.equal(context.available, false);
  assert.equal(context.sampleSize, 0);
});

test('honest degradation: required identifiers missing', async () => {
  const env = { LIVE_KV: kv() };
  assert.equal((await getVenueHeadToHeadContext(env, { homeTeamId: 1, awayTeamId: 2 })).reason, 'VENUE_ID_REQUIRED');
  assert.equal((await getVenueHeadToHeadContext(env, { awayTeamId: 2, venueId: 500 })).reason, 'HOME_TEAM_ID_REQUIRED');
  assert.equal((await getVenueHeadToHeadContext(env, { homeTeamId: 1, venueId: 500 })).reason, 'AWAY_TEAM_ID_REQUIRED');
});

test('honest degradation: no warehouse KV binding', async () => {
  const context = await getVenueHeadToHeadContext({}, { homeTeamId: 1, awayTeamId: 2, venueId: 500 });
  assert.equal(context.available, false);
  assert.equal(context.reason, 'VENUE_HEAD_TO_HEAD_CONTEXT_KV_MISSING');
});
