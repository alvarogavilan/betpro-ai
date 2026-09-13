import test from 'node:test';
import assert from 'node:assert/strict';
import { statFromPlayerEntry, findPlayerEntryInFixtureDetail, getPlayerStreakContext, playerKey, fixtureDetailKey } from '../../src/intelligence/private-player-streak-context.js';

// Real API-Football v3 /fixtures/players response shape: statistics[0].tackles.{total,blocks,
// interceptions} and statistics[0].fouls.{drawn,committed} are always present alongside shots/
// goals/cards -- this repo already ingests and stores the full raw statistics block (see
// private-football-warehouse.js's ingestRoster/fixture-detail persistence), but
// statFromPlayerEntry() previously discarded tackles/fouls entirely, so real per-player
// "entradas" (tackles) and "faltas" (fouls) history was never available for player-prop
// evaluation even though the underlying data was already there. This test locks in that the
// real fields are now extracted.

function fixtureEntry(overrides = {}) {
  return {
    player: { id: 501, name: 'Test Player' },
    statistics: [{
      games: { minutes: 78, rating: '7.2' },
      shots: { total: 3, on: 2 },
      goals: { total: 1, assists: 0 },
      tackles: { total: 4, blocks: 1, interceptions: 2 },
      fouls: { drawn: 3, committed: 1 },
      cards: { yellow: 1, red: 0 },
      ...overrides
    }]
  };
}

test('statFromPlayerEntry extracts real tackles and fouls alongside shots/cards', () => {
  const stat = statFromPlayerEntry(fixtureEntry());
  assert.equal(stat.shotsTotal, 3);
  assert.equal(stat.shotsOn, 2);
  assert.equal(stat.tacklesTotal, 4);
  assert.equal(stat.tacklesBlocks, 1);
  assert.equal(stat.tacklesInterceptions, 2);
  assert.equal(stat.foulsCommitted, 1);
  assert.equal(stat.foulsDrawn, 3);
});

test('statFromPlayerEntry tolerates a missing tackles/fouls block', () => {
  const stat = statFromPlayerEntry({ player: { id: 1 }, statistics: [{ games: {}, shots: {}, goals: {}, cards: {} }] });
  assert.equal(stat.tacklesTotal, null);
  assert.equal(stat.foulsCommitted, null);
  assert.equal(stat.foulsDrawn, null);
});

test('findPlayerEntryInFixtureDetail locates the real per-fixture stat line by canonical player id', () => {
  const detail = { players: [{ team: { id: 10 }, players: [fixtureEntry()] }] };
  const entry = findPlayerEntryInFixtureDetail(detail, 501);
  assert.ok(entry);
  assert.equal(entry.player.id, 501);
  assert.equal(findPlayerEntryInFixtureDetail(detail, 999), null);
});

test('getPlayerStreakContext aggregates real tackles/fouls averages and totals across recent matches', async () => {
  const memory = new Map();
  const store = {
    async get(key) { return memory.has(key) ? memory.get(key) : null; },
    async put(key, value) { memory.set(key, value); }
  };
  // Mirrors private-football-warehouse.js's own key() format (PREFIX + encodeURIComponent-joined
  // parts) so this test exercises the real read path through readInternalTeamContext() rather than
  // mocking it -- ESM named-import bindings can't be monkeypatched from a test module anyway.
  const WAREHOUSE_PREFIX = 'private-football-warehouse:v1:';
  const warehouseKey = (...parts) => `${WAREHOUSE_PREFIX}${parts.map(part => encodeURIComponent(String(part))).join(':')}`;
  const canonicalTeamId = 'api-football:team:10';
  const playerId = 'api-football:player:501';
  await store.put(playerKey(playerId), JSON.stringify({ teamId: canonicalTeamId, season: 'current', name: 'Test Player' }));
  const fixtures = ['fx1', 'fx2'];
  await store.put(warehouseKey('team-history', canonicalTeamId), JSON.stringify({
    items: fixtures.map((fx, index) => ({ canonicalId: fx, date: `2026-01-0${index + 1}`, homeTeamId: canonicalTeamId, homeTeam: 'Home', awayTeam: 'Away' }))
  }));
  for (const [index, fx] of fixtures.entries()) {
    await store.put(fixtureDetailKey(fx), JSON.stringify({ players: [{ team: { id: 10 }, players: [fixtureEntry({ tackles: { total: 2 + index, blocks: 0, interceptions: 1 }, fouls: { drawn: 1, committed: 2 + index } })] }] }));
  }
  const env = { LIVE_KV: store, BETPRO_MEMORY: store };
  const context = await getPlayerStreakContext(env, playerId, { matches: 5 });
  assert.equal(context.available, true);
  assert.equal(context.matchesFound, 2);
  assert.equal(context.averages.tacklesTotal, 2.5);
  assert.equal(context.totals.foulsCommitted, 5);
});
