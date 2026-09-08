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
    shadowOnly: true, bet365Reference: { bookmaker: 'Bet365', decimalOdd: 2.1, quoteTimestamp: '2026-02-28T10:00:00Z' },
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
  assert.equal(summary.totalObservationsGenerated, 1);
  assert.equal(summary.byFamily.total_shots.observationsGenerated, 1);
  assert.equal(summary.byFamily.total_shots.distinctMarkets, 1);
  assert.equal(summary.byFamily.total_shots.settled, 0);
});

test('an unchanged real quote (same market, same quote timestamp) is idempotent -- never overwrites or duplicates', async () => {
  const { persistShotsShadowObservation, readMarketObservations, marketKeyFor } = require('../../src/intelligence/shots-shadow-observations.js');
  const env = { LIVE_KV: new MemoryKV() };
  const event = shadowEvent();
  const first = await persistShotsShadowObservation(env, event, Date.parse('2026-02-28T10:05:00Z'));
  const second = await persistShotsShadowObservation(env, event, Date.parse('2026-02-28T10:15:00Z'));
  assert.equal(first.persisted, true);
  assert.equal(second.persisted, false);
  assert.equal(second.duplicateQuote, true);
  assert.equal(first.observationId, second.observationId);
  const observations = await readMarketObservations(env, marketKeyFor(event));
  assert.equal(observations.length, 1);
});

test('a genuinely new quote (price moved, new quote timestamp) creates a SEPARATE immutable observation, preserving the opening one', async () => {
  const { persistShotsShadowObservation, readMarketObservations, marketKeyFor } = require('../../src/intelligence/shots-shadow-observations.js');
  const env = { LIVE_KV: new MemoryKV() };
  const opening = shadowEvent({ bet365Reference: { bookmaker: 'Bet365', decimalOdd: 2.1, quoteTimestamp: '2026-02-28T10:00:00Z' }, modelProbabilityPct: 45 });
  const moved = shadowEvent({ bet365Reference: { bookmaker: 'Bet365', decimalOdd: 1.9, quoteTimestamp: '2026-02-28T14:00:00Z' }, modelProbabilityPct: 48 });
  await persistShotsShadowObservation(env, opening);
  await persistShotsShadowObservation(env, moved);
  const observations = await readMarketObservations(env, marketKeyFor(opening));
  assert.equal(observations.length, 2);
  // sorted oldest-first: the real opening price must still be there, untouched, alongside the new one
  assert.equal(observations[0].bet365Odd, 2.1);
  assert.equal(observations[0].observedAt, '2026-02-28T10:00:00.000Z');
  assert.equal(observations[1].bet365Odd, 1.9);
  assert.equal(observations[1].observedAt, '2026-02-28T14:00:00.000Z');
});

test('settles each real observation independently using ITS OWN captured price, never fabricating a result', async () => {
  const { ingestFixtureStatistics } = await import('../../src/intelligence/private-football-warehouse.js');
  const { persistShotsShadowObservation, settleShotsShadowObservations, readShotsShadowSummary, readMarketObservations, marketKeyFor } = require('../../src/intelligence/shots-shadow-observations.js');
  const env = { LIVE_KV: new MemoryKV() };
  const opening = shadowEvent({ eventId: 'fx-2', line: 20.5, selection: 'over', bet365Reference: { bookmaker: 'Bet365', decimalOdd: 2.5, quoteTimestamp: '2026-02-28T10:00:00Z' } });
  const moved = shadowEvent({ eventId: 'fx-2', line: 20.5, selection: 'over', bet365Reference: { bookmaker: 'Bet365', decimalOdd: 1.8, quoteTimestamp: '2026-02-28T14:00:00Z' } });
  await persistShotsShadowObservation(env, opening);
  await persistShotsShadowObservation(env, moved);

  const unsettled = await settleShotsShadowObservations(env);
  assert.equal(unsettled.settledThisRun, 0);

  await ingestFixtureStatistics(env, 'fx-2', [
    { team: { name: 'Home FC' }, statistics: [{ type: 'Total Shots', value: 14 }] },
    { team: { name: 'Away FC' }, statistics: [{ type: 'Total Shots', value: 9 }] }
  ]);
  const settled = await settleShotsShadowObservations(env);
  assert.equal(settled.settledThisRun, 2);

  const observations = await readMarketObservations(env, marketKeyFor(opening));
  assert.equal(observations.length, 2);
  assert.equal(observations[0].settlement.hit, true);
  assert.equal(observations[0].settlement.realizedReturn, 1.5); // (2.5 - 1) at the opening price
  assert.equal(observations[1].settlement.hit, true);
  assert.equal(observations[1].settlement.realizedReturn, 0.8); // (1.8 - 1) at the moved price -- NOT the opening price

  const summary = await readShotsShadowSummary(env);
  assert.equal(summary.byFamily.total_shots.settled, 2);
  assert.equal(summary.byFamily.total_shots.distinctMarkets, 1);
  assert.equal(summary.byFamily.total_shots.hitRate, 1);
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
