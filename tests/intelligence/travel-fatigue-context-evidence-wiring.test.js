const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchTravelFatigueContext, haversineDistanceKm, canonicalWarehouseTeamId } = require('../../src/intelligence/intelligence-evidence-join');

function memoryKv(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    get: async (key) => values.get(key) ?? null,
    put: async (key, value) => { values.set(key, value); }
  };
}

// intelligence-evidence-join.js is CommonJS; private-football-warehouse.js and
// private-stadium-context.js (the modules that actually build/curate this data) are ESM.
// fetchTravelFatigueContext intentionally re-derives their key format and the same haversine
// computation as the canonical, independently-tested private-travel-fatigue-context.js rather
// than importing them -- this proves they still agree on the wire format by seeding through the
// REAL ingestSeasonFixtures/upsertPrivateStadiumContext functions and reading back through the
// CommonJS helper, not by comparing the reimplementation against itself.
test('fetchTravelFatigueContext reads what the real season-fixtures ingestion + stadium-context write', async () => {
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const stadiumContext = await import('../../src/intelligence/private-stadium-context.js');
  const kv = memoryKv();
  const env = { LIVE_KV: kv };

  await warehouse.ingestSeasonFixtures(env, [{
    fixture: { id: 1, date: '2026-01-10T20:00:00Z', status: { short: 'FT' }, venue: { id: 555, name: 'Camp Nou', city: 'Barcelona' } },
    league: { id: 1, name: 'La Liga', country: 'Spain', season: 2026 },
    teams: { home: { id: 42, name: 'Barcelona' }, away: { id: 43, name: 'Sevilla' } },
    goals: { home: 2, away: 1 }, score: { fulltime: { home: 2, away: 1 } }
  }], { leagueId: 1, season: 2026 });
  await stadiumContext.upsertPrivateStadiumContext(env, { venueId: 555, name: 'Camp Nou', city: 'Barcelona', lat: 41.3809, lon: 2.1228 });
  await stadiumContext.upsertPrivateStadiumContext(env, { venueId: 999, name: 'Santiago Bernabeu', city: 'Madrid', lat: 40.4531, lon: -3.6883 });

  const context = await fetchTravelFatigueContext(env, 42, 999);
  assert.ok(context, 'expected a real travel fatigue context to be computed');
  assert.equal(context.available, true);
  assert.equal(context.origin.venueId, 'api-football:venue:555');
  assert.equal(context.destination.venueId, 'api-football:venue:999');
  assert.ok(context.distanceKm > 480 && context.distanceKm < 520, `expected ~500km, got ${context.distanceKm}`);
  assert.equal(context.timezoneShiftHours.available, false);
});

test('canonicalWarehouseTeamId matches the real warehouse module\'s own canonical team id format', () => {
  assert.equal(canonicalWarehouseTeamId(42), 'api-football:team:42');
  assert.equal(canonicalWarehouseTeamId('api-football:team:42'), 'api-football:team:42');
  assert.equal(canonicalWarehouseTeamId(''), '');
});

test('haversineDistanceKm degrades to null on any missing coordinate, never a guessed distance', () => {
  assert.equal(haversineDistanceKm(null, 2, 3, 4), null);
  assert.ok(haversineDistanceKm(41.3809, 2.1228, 40.4531, -3.6883) > 0);
});

test('fetchTravelFatigueContext degrades safely without throwing', async () => {
  assert.equal(await fetchTravelFatigueContext({}, 42, 999), null, 'no LIVE_KV binding');
  assert.equal(await fetchTravelFatigueContext({ LIVE_KV: memoryKv() }, null, 999), null, 'no away team id');
  assert.equal(await fetchTravelFatigueContext({ LIVE_KV: memoryKv() }, 42, null), null, 'no venue id');
  const neverIndexed = await fetchTravelFatigueContext({ LIVE_KV: memoryKv() }, 9999, 999);
  assert.equal(neverIndexed.available, false);
  assert.equal(neverIndexed.reason, 'AWAY_TEAM_HOME_VENUE_NOT_YET_INDEXED');
});
