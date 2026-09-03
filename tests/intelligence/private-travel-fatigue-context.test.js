import test from 'node:test';
import assert from 'node:assert/strict';
import { getTravelFatigueContext, haversineDistanceKm, mostRecentHomeFixture } from '../../src/intelligence/private-travel-fatigue-context.js';
import { ingestSeasonFixtures } from '../../src/intelligence/private-football-warehouse.js';
import { upsertPrivateStadiumContext } from '../../src/intelligence/private-stadium-context.js';

function kv() { const data = new Map(); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }

test('haversineDistanceKm computes a real, sane great-circle distance and degrades to null on missing coordinates', () => {
  // Madrid (Santiago Bernabeu ~) to Barcelona (Camp Nou ~) is a real, well-known distance of
  // roughly 500km -- this is not an invented number, it is the standard haversine formula
  // applied to two real, publicly known coordinate pairs.
  const distance = haversineDistanceKm(40.4531, -3.6883, 41.3809, 2.1228);
  assert.ok(distance > 480 && distance < 520, `expected ~500km, got ${distance}`);
  assert.equal(haversineDistanceKm(null, -3.6883, 41.3809, 2.1228), null);
  assert.equal(haversineDistanceKm(40.4531, undefined, 41.3809, 2.1228), null);
});

test('mostRecentHomeFixture finds the team\'s own most recent real home fixture with a venue, honoring beforeMs', () => {
  const teamContext = {
    history: {
      items: [
        { homeTeamId: 'api-football:team:1', venueId: 'api-football:venue:10', date: '2026-01-01T00:00:00Z' },
        { homeTeamId: 'api-football:team:1', venueId: 'api-football:venue:20', date: '2026-03-01T00:00:00Z' },
        { homeTeamId: 'api-football:team:2', venueId: 'api-football:venue:99', date: '2026-04-01T00:00:00Z' },
        { homeTeamId: 'api-football:team:1', venueId: null, date: '2026-05-01T00:00:00Z' }
      ]
    }
  };
  const mostRecent = mostRecentHomeFixture(teamContext, 'api-football:team:1');
  assert.equal(mostRecent.venueId, 'api-football:venue:20');
  const beforeMarch = mostRecentHomeFixture(teamContext, 'api-football:team:1', Date.parse('2026-02-01T00:00:00Z'));
  assert.equal(beforeMarch.venueId, 'api-football:venue:10');
  assert.equal(mostRecentHomeFixture(teamContext, 'api-football:team:404'), null);
});

test('getTravelFatigueContext computes a real distance from real ingested team-history + stadium-context', async () => {
  const env = { LIVE_KV: kv() };
  // Away team's own most recent real home fixture, ingested via the real season-fixtures path
  // (which also fans out into team-history) -- same as production.
  await ingestSeasonFixtures(env, [{
    fixture: { id: 1, date: '2026-01-10T20:00:00Z', status: { short: 'FT' }, venue: { id: 555, name: 'Camp Nou', city: 'Barcelona' } },
    league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 },
    teams: { home: { id: 42, name: 'Barcelona' }, away: { id: 43, name: 'Sevilla' } },
    goals: { home: 2, away: 1 }, score: { fulltime: { home: 2, away: 1 } }
  }], { leagueId: 1, season: 2026 });
  await upsertPrivateStadiumContext(env, { venueId: 555, name: 'Camp Nou', city: 'Barcelona', lat: 41.3809, lon: 2.1228 });
  await upsertPrivateStadiumContext(env, { venueId: 999, name: 'Santiago Bernabeu', city: 'Madrid', lat: 40.4531, lon: -3.6883 });

  const context = await getTravelFatigueContext(env, 42, 999);
  assert.equal(context.available, true);
  assert.equal(context.origin.venueId, 'api-football:venue:555');
  assert.equal(context.destination.venueId, 'api-football:venue:999');
  assert.ok(context.distanceKm > 480 && context.distanceKm < 520, `expected ~500km, got ${context.distanceKm}`);
  assert.equal(context.timezoneShiftHours.available, false);
  assert.equal(context.timezoneShiftHours.reason, 'NO_VERIFIED_VENUE_TIMEZONE_DATA');
});

test('honest degradation: required args missing', async () => {
  const env = { LIVE_KV: kv() };
  assert.equal((await getTravelFatigueContext(env, null, 999)).reason, 'AWAY_TEAM_ID_REQUIRED');
  assert.equal((await getTravelFatigueContext(env, 42, null)).reason, 'CURRENT_VENUE_ID_REQUIRED');
});

test('honest degradation: away team not yet indexed', async () => {
  const env = { LIVE_KV: kv() };
  const context = await getTravelFatigueContext(env, 'api-football:team:9999', 999);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'AWAY_TEAM_HOME_VENUE_NOT_YET_INDEXED');
});

test('honest degradation: venue coordinates not yet resolved -- never a guessed distance', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [{
    fixture: { id: 2, date: '2026-01-10T20:00:00Z', status: { short: 'FT' }, venue: { id: 777, name: 'Unresolved Venue', city: 'Nowhere' } },
    league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 },
    teams: { home: { id: 55, name: 'Team A' }, away: { id: 56, name: 'Team B' } },
    goals: { home: 1, away: 0 }, score: { fulltime: { home: 1, away: 0 } }
  }], { leagueId: 1, season: 2026 });
  // No upsertPrivateStadiumContext call -- coordinates genuinely unresolved.
  const context = await getTravelFatigueContext(env, 55, 999);
  assert.equal(context.available, false);
  assert.equal(context.reason, 'VENUE_COORDINATES_UNAVAILABLE');
  assert.equal(context.origin.resolved, false);
});
