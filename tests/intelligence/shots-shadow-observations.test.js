const test = require('node:test');
const assert = require('node:assert/strict');

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
}

function shadowEvent(overrides = {}) {
  return {
    eventId: 'fx-1', family: 'total_shots', selection: 'over', line: 22.5, period: 'full_match', team: null,
    competition: 'Test League', homeTeam: 'Home FC', awayTeam: 'Away FC', kickoff: '2026-03-01T18:00:00Z',
    shadowOnly: true, bet365Reference: { bookmaker: 'Bet365', decimalOdd: 2.1 },
    modelProbabilityPct: 45, fairOdd: 2.2, expectedValue: 5.4, expectedEdge: 2.1,
    consensusTrace: { independentModel: { modelKind: 'total_shots', opponentAdjusted: true, homeEffectiveSampleSize: 6, awayEffectiveSampleSize: 6, sportingPointProbabilityPct: 52, calibrationReservePct: 7 } },
    ...overrides
  };
}

test('persists a real shots shadow observation and rejects non-shadow/non-shots events', async () => {
  const { persistShotsShadowObservation, readShotsShadowSummary } = require('../../src/intelligence/shots-shadow-observations.js');
  const env = { LIVE_KV: new MemoryKV() };
  const result = await persistShotsShadowObservation(env, shadowEvent());
  assert.equal(result.ok, true);
  assert.equal(result.persisted, true);

  const rejectedNotShadow = await persistShotsShadowObservation(env, shadowEvent({ shadowOnly: false }));
  assert.equal(rejectedNotShadow.ok, false);
  const rejectedNotShots = await persistShotsShadowObservation(env, shadowEvent({ family: 'total_corners' }));
  assert.equal(rejectedNotShots.ok, false);

  const summary = await readShotsShadowSummary(env);
  assert.equal(summary.totalGenerated, 1);
  assert.equal(summary.byFamily.total_shots.generated, 1);
  assert.equal(summary.byFamily.total_shots.settled, 0);
});

test('settles a shadow observation against the real ingested match outcome, never fabricating a result', async () => {
  const { ingestFixtureStatistics } = await import('../../src/intelligence/private-football-warehouse.js');
  const { persistShotsShadowObservation, settleShotsShadowObservations, readShotsShadowSummary } = require('../../src/intelligence/shots-shadow-observations.js');
  const env = { LIVE_KV: new MemoryKV() };
  await persistShotsShadowObservation(env, shadowEvent({ eventId: 'fx-2', line: 20.5, selection: 'over' }));

  const unsettled = await settleShotsShadowObservations(env);
  assert.equal(unsettled.settledThisRun, 0);

  await ingestFixtureStatistics(env, 'fx-2', [
    { team: { name: 'Home FC' }, statistics: [{ type: 'Total Shots', value: 14 }] },
    { team: { name: 'Away FC' }, statistics: [{ type: 'Total Shots', value: 9 }] }
  ]);
  const settled = await settleShotsShadowObservations(env);
  assert.equal(settled.settledThisRun, 1);

  const summary = await readShotsShadowSummary(env);
  assert.equal(summary.byFamily.total_shots.settled, 1);
  assert.equal(summary.byFamily.total_shots.hitRate, 1);
  assert.ok(summary.byFamily.total_shots.realizedRoi > 0);
});

test('team-scoped shadow observations settle against only the named team\'s real stat block', async () => {
  const { ingestFixtureStatistics } = await import('../../src/intelligence/private-football-warehouse.js');
  const { persistShotsShadowObservation, settleShotsShadowObservations, readShotsShadowSummary } = require('../../src/intelligence/shots-shadow-observations.js');
  const env = { LIVE_KV: new MemoryKV() };
  await persistShotsShadowObservation(env, shadowEvent({ eventId: 'fx-3', family: 'team_shots', team: 'Home FC', line: 12.5, selection: 'under' }));
  await ingestFixtureStatistics(env, 'fx-3', [
    { team: { name: 'Home FC' }, statistics: [{ type: 'Total Shots', value: 15 }] },
    { team: { name: 'Away FC' }, statistics: [{ type: 'Total Shots', value: 4 }] }
  ]);
  await settleShotsShadowObservations(env);
  const summary = await readShotsShadowSummary(env);
  assert.equal(summary.byFamily.team_shots.settled, 1);
  assert.equal(summary.byFamily.team_shots.hitRate, 0);
});
