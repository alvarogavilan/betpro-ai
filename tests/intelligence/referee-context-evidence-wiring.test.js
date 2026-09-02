const test = require('node:test');
const assert = require('node:assert/strict');
const { refereeFixturesDirectoryKey, fixtureDetailWarehouseKey, fetchRefereeContext } = require('../../src/intelligence/intelligence-evidence-join');

function memoryKv(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    get: async (key) => values.get(key) ?? null,
    put: async (key, value) => { values.set(key, value); }
  };
}

// intelligence-evidence-join.js is CommonJS; private-football-directory.js and
// private-referee-context.js (the modules that actually build/curate this data) are ESM.
// fetchRefereeContext intentionally re-derives their key format inline rather than importing
// them, so this proves they still agree on the wire format by seeding through the REAL
// indexFixtureRows/ingestFixtureEvents functions and reading back through the CommonJS helper --
// not by comparing the reimplementation against itself.
test('fetchRefereeContext reads what the real directory index + warehouse fixture-detail write', async () => {
  const directory = await import('../../src/intelligence/private-football-directory.js');
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const kv = memoryKv();
  const env = { LIVE_KV: kv };

  const fixtureRow = (id) => ({
    fixture: { id, date: '2026-01-01T20:00:00Z', status: { short: 'FT' }, referee: 'Michael Oliver' },
    league: { id: 1, name: 'League', country: 'World', season: 2026 },
    teams: { home: { id: 1, name: 'Alpha' }, away: { id: 2, name: 'Beta' } },
    goals: { home: 1, away: 0 },
    score: { fulltime: { home: 1, away: 0 } }
  });
  await directory.indexFixtureRows(env, [fixtureRow(700), fixtureRow(701), fixtureRow(702)]);
  await warehouse.ingestFixtureEvents(env, 700, [{ type: 'Card', detail: 'Yellow Card' }], { source: 'test' });
  await warehouse.ingestFixtureEvents(env, 701, [{ type: 'Card', detail: 'Red Card' }], { source: 'test' });
  await warehouse.ingestFixtureEvents(env, 702, [{ type: 'Goal', detail: 'Penalty' }], { source: 'test' });

  const context = await fetchRefereeContext(env, 'Michael Oliver');
  assert.ok(context, 'expected a real referee context to be computed');
  assert.equal(context.available, true);
  assert.equal(context.matchesIndexed, 3);
  assert.equal(context.matchesWithRealEvents, 3);
  assert.deepEqual(context.totals, { yellowCards: 1, redCards: 1, penaltiesAwarded: 1 });
});

test('refereeFixturesDirectoryKey / fixtureDetailWarehouseKey match the real module key formats exactly', async () => {
  const directory = await import('../../src/intelligence/private-football-directory.js');
  assert.equal(refereeFixturesDirectoryKey('Michael Oliver'), directory.refereeFixturesKey('Michael Oliver'));
  // fixture-detail key: private-football-warehouse.js's key('fixture-detail', canonicalFixtureId)
  assert.equal(fixtureDetailWarehouseKey('700'), `private-football-warehouse:v1:${encodeURIComponent('fixture-detail')}:${encodeURIComponent('api-football:fixture:700')}`);
});

test('fetchRefereeContext degrades safely without throwing', async () => {
  assert.equal(await fetchRefereeContext({}, 'Michael Oliver'), null, 'no LIVE_KV binding');
  assert.equal(await fetchRefereeContext({ LIVE_KV: memoryKv() }, null), null, 'no referee name');
  const neverSeen = await fetchRefereeContext({ LIVE_KV: memoryKv() }, 'Unknown Referee');
  assert.equal(neverSeen.available, false);
  assert.equal(neverSeen.reason, 'REFEREE_NOT_YET_INDEXED');
  const corrupt = memoryKv({ [refereeFixturesDirectoryKey('Michael Oliver')]: 'not-json' });
  assert.equal(await fetchRefereeContext({ LIVE_KV: corrupt }, 'Michael Oliver'), null, 'malformed JSON must not throw');
});
