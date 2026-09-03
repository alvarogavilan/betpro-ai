const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchVenueHeadToHeadContext, venueHeadToHeadTeamHistoryKey, canonicalWarehouseTeamId } = require('../../src/intelligence/intelligence-evidence-join');

function memoryKv(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    get: async (key) => values.get(key) ?? null,
    put: async (key, value) => { values.set(key, value); }
  };
}

// intelligence-evidence-join.js is CommonJS; private-football-warehouse.js and
// private-venue-head-to-head-context.js (the module that actually curates/computes this data) are
// ESM. fetchVenueHeadToHeadContext intentionally re-derives the same team-history key format and
// the same pure aggregation as the canonical, independently-tested
// private-venue-head-to-head-context.js rather than importing it -- this proves they still agree
// on the wire format by seeding through the REAL ingestSeasonFixtures function and reading back
// through the CommonJS helper, not by comparing the reimplementation against itself.
test('fetchVenueHeadToHeadContext reads what the real season-fixtures ingestion writes, isolated to this exact pair + venue', async () => {
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const kv = memoryKv();
  const env = { LIVE_KV: kv };

  const fixtureRow = ({ id, date, homeId, awayId, homeGoals, awayGoals, venueId }) => ({
    fixture: { id, date, status: { short: 'FT' }, venue: { id: venueId, name: 'Estadio Test', city: 'Test City' } },
    league: { id: 1, name: 'Liga Test', country: 'Testland', season: 2026 },
    teams: { home: { id: homeId, name: `Team ${homeId}` }, away: { id: awayId, name: `Team ${awayId}` } },
    goals: { home: homeGoals, away: awayGoals },
    score: { fulltime: { home: homeGoals, away: awayGoals } }
  });

  await warehouse.ingestSeasonFixtures(env, [
    fixtureRow({ id: 601, date: '2024-01-01T20:00:00Z', homeId: 100, awayId: 200, homeGoals: 2, awayGoals: 1, venueId: 5000 }),
    fixtureRow({ id: 602, date: '2025-01-01T20:00:00Z', homeId: 200, awayId: 100, homeGoals: 1, awayGoals: 1, venueId: 5000 }),
    // Same pair, different venue -- must be excluded from this exact-venue signal.
    fixtureRow({ id: 603, date: '2025-06-01T20:00:00Z', homeId: 100, awayId: 200, homeGoals: 4, awayGoals: 0, venueId: 6000 })
  ], { leagueId: 1, season: 2026 });

  const context = await fetchVenueHeadToHeadContext(env, 100, 200, 5000);
  assert.ok(context, 'expected a real venue head-to-head context to be computed');
  assert.equal(context.available, true);
  assert.equal(context.venueId, 'api-football:venue:5000');
  assert.equal(context.homeTeamId, 'api-football:team:100');
  assert.equal(context.awayTeamId, 'api-football:team:200');
  assert.equal(context.sampleSize, 2);
  // Team 100's real perspective: won 2-1 as home in fixture 601, drew 1-1 as away in fixture 602.
  assert.deepEqual(context.record, { wins: 1, draws: 1, losses: 0, goalsFor: 3, goalsAgainst: 2, averageGoalsFor: 1.5, averageGoalsAgainst: 1 });
});

test('venueHeadToHeadTeamHistoryKey matches the real warehouse module\'s own team-history key format exactly', () => {
  const canonicalId = canonicalWarehouseTeamId(100);
  assert.equal(venueHeadToHeadTeamHistoryKey(canonicalId), `private-football-warehouse:v1:${encodeURIComponent('team-history')}:${encodeURIComponent('api-football:team:100')}`);
});

test('fetchVenueHeadToHeadContext degrades safely without throwing, never fabricating a record', async () => {
  assert.equal(await fetchVenueHeadToHeadContext({}, 100, 200, 5000), null, 'no LIVE_KV binding');
  assert.equal(await fetchVenueHeadToHeadContext({ LIVE_KV: memoryKv() }, null, 200, 5000), null, 'no home team id');
  assert.equal(await fetchVenueHeadToHeadContext({ LIVE_KV: memoryKv() }, 100, null, 5000), null, 'no away team id');
  assert.equal(await fetchVenueHeadToHeadContext({ LIVE_KV: memoryKv() }, 100, 200, null), null, 'no venue id');
  const neverMet = await fetchVenueHeadToHeadContext({ LIVE_KV: memoryKv() }, 9999, 8888, 7777);
  assert.equal(neverMet.available, false);
  assert.equal(neverMet.reason, 'NOT_ENOUGH_VENUE_HISTORY_FOR_THIS_PAIR');
  assert.equal(neverMet.sampleSize, 0);
});
