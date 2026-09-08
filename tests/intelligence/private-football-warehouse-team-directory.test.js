const test = require('node:test');
const assert = require('node:assert/strict');

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
}

function fixtureRow({ id, dateIso, homeId, homeName, awayId, awayName }) {
  return { fixture: { id, date: dateIso, status: { short: 'FT' } }, league: { id: 1, name: 'Test League', season: '2026' }, teams: { home: { id: homeId, name: homeName }, away: { id: awayId, name: awayName } }, goals: { home: 1, away: 1 } };
}

test('ingestSeasonFixtures builds a real, incremental team directory with no fabricated teams', async () => {
  const { ingestSeasonFixtures, readTeamDirectory } = await import('../../src/intelligence/private-football-warehouse.js');
  const env = { LIVE_KV: new MemoryKV() };
  await ingestSeasonFixtures(env, [
    fixtureRow({ id: 1, dateIso: '2026-01-01T00:00:00Z', homeId: 10, homeName: 'Alpha FC', awayId: 20, awayName: 'Beta FC' }),
    fixtureRow({ id: 2, dateIso: '2026-01-08T00:00:00Z', homeId: 30, homeName: 'Gamma FC', awayId: 10, awayName: 'Alpha FC' })
  ], { leagueId: 1, season: '2026' });

  const directory = await readTeamDirectory(env);
  assert.equal(directory.count, 3);
  const alpha = directory.items.find(item => item.teamId === 'api-football:team:10');
  assert.equal(alpha.teamName, 'Alpha FC');
  assert.equal(alpha.fixturesSeen, 2);
  const beta = directory.items.find(item => item.teamId === 'api-football:team:20');
  assert.equal(beta.fixturesSeen, 1);
});

test('archiveTargetedTeamHistory also records the subject team and any real opponents it played', async () => {
  const { archiveTargetedTeamHistory, readTeamDirectory } = await import('../../src/intelligence/private-football-warehouse.js');
  const env = { LIVE_KV: new MemoryKV() };
  await archiveTargetedTeamHistory(env, 55, [
    fixtureRow({ id: 5, dateIso: '2026-02-01T00:00:00Z', homeId: 55, homeName: 'Delta FC', awayId: 66, awayName: 'Epsilon FC' })
  ]);
  const directory = await readTeamDirectory(env);
  const ids = directory.items.map(item => item.teamId).sort();
  assert.deepEqual(ids, ['api-football:team:55', 'api-football:team:66']);
  assert.equal(directory.items.find(item => item.teamId === 'api-football:team:55').teamName, 'Delta FC');
});
