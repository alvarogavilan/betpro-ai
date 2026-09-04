const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchTeamSeasonStatisticsContext, teamSeasonStatisticsKey } = require('../../src/intelligence/intelligence-evidence-join');

function memoryKv(seed = {}) {
  const values = new Map(Object.entries(seed));
  return { values, get: async (key) => values.get(key) ?? null, put: async (key, value) => { values.set(key, value); } };
}

// intelligence-evidence-join.js is CommonJS; private-team-season-statistics-context.js (which
// private-team-season-statistics-backfill.js actually writes through via
// upsertTeamSeasonStatisticsContext) is ESM. fetchTeamSeasonStatisticsContext duplicates that
// module's own PREFIX/canonical-id key logic exactly rather than deriving a new key format, so
// this proves it reads what the real upsertTeamSeasonStatisticsContext() writes -- seeded through
// the real function, not a reimplemented mock.
test('fetchTeamSeasonStatisticsContext reads what the real upsertTeamSeasonStatisticsContext() writes', async () => {
  const context = await import('../../src/intelligence/private-team-season-statistics-context.js');
  const kv = memoryKv();
  const env = { LIVE_KV: kv };

  const raw = {
    team: { id: 33 },
    fixtures: { played: { home: 10, away: 9, total: 19 }, wins: { home: 7, away: 4, total: 11 }, draws: { home: 2, away: 3, total: 5 }, loses: { home: 1, away: 2, total: 3 } },
    clean_sheet: { home: 5, away: 3, total: 8 },
    failed_to_score: { home: 1, away: 2, total: 3 }
  };
  await context.upsertTeamSeasonStatisticsContext(env, { teamId: 33, leagueId: 39, season: 2025, raw, fetchedAt: '2026-09-03T00:00:00Z' });

  const read = await fetchTeamSeasonStatisticsContext(env, 33, 39, 2025);
  assert.ok(read, 'expected a persisted team-season-statistics context to be readable');
  assert.equal(read.available, true);
  assert.deepEqual(read.fixtures.played, { home: 10, away: 9, total: 19 });
  assert.deepEqual(read.cleanSheet, { home: 5, away: 3, total: 8 });

  assert.equal(
    teamSeasonStatisticsKey(33, 39, 2025),
    `private-team-season-statistics:v1:${encodeURIComponent('api-football:team:33')}:${encodeURIComponent('api-football:league:39')}:${encodeURIComponent('2025')}`
  );
});

test('fetchTeamSeasonStatisticsContext degrades safely without throwing', async () => {
  assert.equal(await fetchTeamSeasonStatisticsContext({}, 33, 39, 2025), null, 'no LIVE_KV binding');
  assert.equal(await fetchTeamSeasonStatisticsContext({ LIVE_KV: memoryKv() }, null, 39, 2025), null, 'no team id');
  assert.equal(await fetchTeamSeasonStatisticsContext({ LIVE_KV: memoryKv() }, 33, null, 2025), null, 'no league id');
  assert.equal(await fetchTeamSeasonStatisticsContext({ LIVE_KV: memoryKv() }, 33, 39, null), null, 'no season');
  assert.equal(await fetchTeamSeasonStatisticsContext({ LIVE_KV: memoryKv() }, 33, 39, 2025), null, 'nothing backfilled yet');
  const corrupt = memoryKv({ [teamSeasonStatisticsKey(33, 39, 2025)]: 'not-json' });
  assert.equal(await fetchTeamSeasonStatisticsContext({ LIVE_KV: corrupt }, 33, 39, 2025), null, 'malformed JSON must not throw');
});
