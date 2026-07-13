import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalEntity,
  upsertLibraryEntity,
  getLibraryCoverage,
  getMatchHistoricalProfile,
  FOOTBALL_LIBRARY
} from '../../src/intelligence/football-library.js';
import { memoryStore } from '../../src/services/memory-service.js';

function memoryKv() {
  const values = new Map();
  return {
    async get(key) { return values.has(key) ? values.get(key) : null; },
    async put(key, value) { values.set(key, value); },
    values
  };
}

function env() { return { LIVE_KV: memoryKv() }; }

function fixture(season, id, home, away, extra = {}) {
  return {
    type: 'fixture', provider: 'api-football', externalId: id,
    competitionId: 'laliga', season, name: `${home} vs ${away}`,
    fetchedAt: '2026-07-13T12:00:00.000Z', quality: 95,
    data: {
      teamIds: [home, away], playerIds: ['player:10', 'player:20'],
      refereeId: 'referee:5', score: extra.score || [2, 1],
      statistics: { shots: [14, 8], shotsOnTarget: [6, 3], corners: [7, 4] },
      ...extra
    }
  };
}

test('uses LIVE_KV when the legacy BETPRO_MEMORY binding is absent', () => {
  const store = memoryKv();
  assert.equal(memoryStore({ LIVE_KV: store }), store);
});

test('canonical entities preserve provider identity, season and provenance', () => {
  const entity = canonicalEntity({
    type: 'player', provider: 'api-football', externalId: 99,
    competitionId: 'laliga', season: '2025', name: 'Jugador Ejemplo',
    fetchedAt: '2026-07-13T12:00:00.000Z', quality: 88,
    data: { teamId: 'team:1', minutes: 1700 }
  });
  assert.equal(entity.type, 'player');
  assert.equal(entity.providerKey, 'api-football:99');
  assert.equal(entity.season, '2025');
  assert.equal(entity.source.provider, 'api-football');
  assert.equal(entity.data.minutes, 1700);
});

test('upserts deduplicate stable entities and merge richer observations', async () => {
  const runtime = env();
  const first = await upsertLibraryEntity(runtime, fixture('2024', '1001', 'team:betis', 'team:villarreal'));
  const second = await upsertLibraryEntity(runtime, fixture('2024', '1001', 'team:betis', 'team:villarreal', { venue: 'Benito Villamarín' }));
  assert.equal(first.canonicalId, second.canonicalId);
  assert.equal(second.data.venue, 'Benito Villamarín');
  assert.equal(second.data.statistics.shots[0], 14);
});

test('two historical seasons satisfy the mandatory baseline', async () => {
  const runtime = env();
  await upsertLibraryEntity(runtime, fixture('2024', '1001', 'team:betis', 'team:villarreal'));
  await upsertLibraryEntity(runtime, fixture('2025', '2001', 'team:betis', 'team:sevilla'));
  const coverage = await getLibraryCoverage(runtime);
  assert.equal(coverage.baseline.minimumSeasons, FOOTBALL_LIBRARY.MIN_BASELINE_SEASONS);
  assert.equal(coverage.baseline.observedSeasons, 2);
  assert.equal(coverage.baseline.ready, true);
});

test('match profile returns team history, H2H and baseline blockers', async () => {
  const runtime = env();
  await upsertLibraryEntity(runtime, fixture('2025', '3001', 'team:betis', 'team:villarreal'));
  const incomplete = await getMatchHistoricalProfile(runtime, { homeTeamId: 'team:betis', awayTeamId: 'team:villarreal' });
  assert.equal(incomplete.homeFixtures.length, 1);
  assert.equal(incomplete.awayFixtures.length, 1);
  assert.equal(incomplete.headToHead.length, 1);
  assert.ok(incomplete.blockers.includes('HISTORICAL_BASELINE_INCOMPLETE'));

  await upsertLibraryEntity(runtime, fixture('2024', '3002', 'team:villarreal', 'team:betis'));
  const ready = await getMatchHistoricalProfile(runtime, { homeTeamId: 'team:betis', awayTeamId: 'team:villarreal' });
  assert.deepEqual(ready.blockers, []);
  assert.equal(ready.headToHead.length, 2);
});

test('supports the broad entity catalogue required by the historical library', () => {
  for (const type of ['team', 'player', 'coach', 'referee', 'lineup', 'injury', 'suspension', 'standing', 'statistic', 'odds', 'prediction', 'review']) {
    assert.ok(FOOTBALL_LIBRARY.ENTITY_TYPES.includes(type));
  }
});
