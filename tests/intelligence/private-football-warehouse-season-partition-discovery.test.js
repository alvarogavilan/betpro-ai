import test from 'node:test';
import assert from 'node:assert/strict';
import { ingestSeasonFixtures, listSeasonFixturePartitions } from '../../src/intelligence/private-football-warehouse.js';

// 2026-09-15 (explicit CEO instruction: "el laboratorio debe consumir la base de datos interna
// que tenemos, no hay necesidad de gastar API"; "todas las ligas del mundo, menores y mayores").
// No function existed to ask "which real competition+season partitions has this warehouse
// actually ingested" -- this is what lets the backtest lab auto-discover every real league already
// stored (fed automatically and safely by private-football-warehouse-backfill.js, world-wide)
// instead of needing a hand-curated list of major leagues.

function kv() {
  const data = new Map();
  return {
    data,
    async get(key) { return data.get(key) ?? null; },
    async put(key, value) { data.set(key, value); },
    async list({ prefix, limit } = {}) { return { keys: [...data.keys()].filter(k => k.startsWith(prefix)).slice(0, limit || 1000).map(name => ({ name })), list_complete: true }; }
  };
}

test('listSeasonFixturePartitions reports every real competition+season the warehouse has ingested, minor and major alike', async () => {
  const env = { LIVE_KV: kv() };
  await ingestSeasonFixtures(env, [{ fixture: { id: 1, date: '2024-01-01T18:00:00Z', status: { short: 'FT' } }, league: { id: 39, name: 'Premier League', season: 2024 }, teams: { home: { id: 1, name: 'A' }, away: { id: 2, name: 'B' } }, goals: { home: 1, away: 0 } }], { leagueId: 39, season: 2024 });
  await ingestSeasonFixtures(env, [{ fixture: { id: 2, date: '2024-01-02T18:00:00Z', status: { short: 'FT' } }, league: { id: 987654, name: 'A Very Minor Regional League', season: 2024 }, teams: { home: { id: 3, name: 'C' }, away: { id: 4, name: 'D' } }, goals: { home: 2, away: 2 } }], { leagueId: 987654, season: 2024 });
  const pairs = await listSeasonFixturePartitions(env);
  const asStrings = pairs.map(p => `${p.competitionId}|${p.season}`).sort();
  assert.deepEqual(asStrings, ['api-football:league:39|2024', 'api-football:league:987654|2024'].sort());
});

test('listSeasonFixturePartitions reports an empty list rather than fabricating coverage when nothing has been ingested', async () => {
  const env = { LIVE_KV: kv() };
  assert.deepEqual(await listSeasonFixturePartitions(env), []);
});

test('listSeasonFixturePartitions returns an empty list gracefully when the store has no list() support, instead of throwing', async () => {
  const env = { LIVE_KV: { async get() { return null; }, async put() {} } };
  assert.deepEqual(await listSeasonFixturePartitions(env), []);
});
