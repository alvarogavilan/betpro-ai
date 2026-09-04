const test = require('node:test');
const assert = require('node:assert/strict');
const { refereeFixturesDirectoryKey, fixtureDetailWarehouseKey, fixtureDirectoryEntityKey, refereeCardTallyBySide, fetchRefereeContext } = require('../../src/intelligence/intelligence-evidence-join');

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

// Companion to tests/intelligence/private-referee-context.test.js's own homeAwaySplit coverage:
// proves the CommonJS duplicate in intelligence-evidence-join.js computes the exact same additive
// home/away split, seeded through the same real indexFixtureRows/ingestFixtureEvents functions.
test('fetchRefereeContext exposes the same additive homeAwaySplit as the canonical ESM implementation', async () => {
  const directory = await import('../../src/intelligence/private-football-directory.js');
  const warehouse = await import('../../src/intelligence/private-football-warehouse.js');
  const kv = memoryKv();
  const env = { LIVE_KV: kv };

  const fixtureRow = (id) => ({
    fixture: { id, date: '2026-01-01T20:00:00Z', status: { short: 'FT' }, referee: 'Anthony Taylor' },
    league: { id: 1, name: 'League', country: 'World', season: 2026 },
    teams: { home: { id: 10, name: 'Alpha' }, away: { id: 20, name: 'Beta' } },
    goals: { home: 1, away: 0 },
    score: { fulltime: { home: 1, away: 0 } }
  });
  await directory.indexFixtureRows(env, [fixtureRow(720), fixtureRow(721), fixtureRow(722)]);
  await warehouse.ingestFixtureEvents(env, 720, [{ type: 'Card', detail: 'Yellow Card', team: { id: 10 } }], { source: 'test' });
  await warehouse.ingestFixtureEvents(env, 721, [{ type: 'Card', detail: 'Red Card', team: { id: 20 } }], { source: 'test' });
  await warehouse.ingestFixtureEvents(env, 722, [{ type: 'Goal', detail: 'Penalty', team: { id: 10 } }, { type: 'Card', detail: 'Yellow Card', team: { id: 20 } }], { source: 'test' });

  const context = await fetchRefereeContext(env, 'Anthony Taylor');
  assert.equal(context.homeAwaySplit.available, true);
  assert.equal(context.homeAwaySplit.matchesWithResolvedHomeAway, 3);
  assert.deepEqual(context.homeAwaySplit.totals.home, { yellowCards: 1, redCards: 0, penaltiesAwarded: 1 });
  assert.deepEqual(context.homeAwaySplit.totals.away, { yellowCards: 1, redCards: 1, penaltiesAwarded: 0 });
  assert.deepEqual(context.homeAwaySplit.homeCardsPerMatch, { yellowCards: 0.33, redCards: 0, penaltiesAwarded: 0.33 });
  assert.deepEqual(context.homeAwaySplit.awayCardsPerMatch, { yellowCards: 0.33, redCards: 0.33, penaltiesAwarded: 0 });
});

test('refereeCardTallyBySide (CommonJS duplicate) matches the canonical ESM implementation behavior', () => {
  const events = [
    { type: 'Card', detail: 'Yellow Card', team: { id: 1 } },
    { type: 'Card', detail: 'Red Card', team: { id: 2 } },
    { type: 'Goal', detail: 'Penalty', team: { id: 999 } }
  ];
  const split = refereeCardTallyBySide(events, 1, 2);
  assert.deepEqual(split.home, { yellowCards: 1, redCards: 0, penaltiesAwarded: 0 });
  assert.deepEqual(split.away, { yellowCards: 0, redCards: 1, penaltiesAwarded: 0 });
  assert.equal(split.unmatchedEvents, 1);
});

test('fixtureDirectoryEntityKey matches the real private-football-directory.js fixture entity key format exactly', async () => {
  const directory = await import('../../src/intelligence/private-football-directory.js');
  const kv = memoryKv();
  const env = { LIVE_KV: kv };
  await directory.indexFixtureRows(env, [{
    fixture: { id: 730, date: '2026-01-01T20:00:00Z', status: { short: 'FT' }, referee: 'Someone' },
    league: { id: 1, name: 'League', country: 'World', season: 2026 },
    teams: { home: { id: 1, name: 'Alpha' }, away: { id: 2, name: 'Beta' } },
    goals: { home: 1, away: 0 }, score: { fulltime: { home: 1, away: 0 } }
  }]);
  const stored = await kv.get(fixtureDirectoryEntityKey('730'));
  assert.ok(stored, 'expected a real fixture entity to be stored at the derived key');
  const parsed = JSON.parse(stored);
  assert.equal(parsed.homeTeamId, 'api-football:team:1');
  assert.equal(parsed.awayTeamId, 'api-football:team:2');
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
