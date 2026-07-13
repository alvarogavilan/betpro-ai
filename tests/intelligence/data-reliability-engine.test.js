import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateDataReliability } from '../../src/intelligence/data-reliability-engine.js';

const baseSnapshot = {
  fixtureId: 'fixture-1',
  liveMode: true,
  observedAt: '2026-07-13T18:09:30.000Z',
  minute: 64,
  scoreHome: 1,
  scoreAway: 0,
  shotsHome: 13,
  shotsAway: 7,
  shotsOnTargetHome: 5,
  shotsOnTargetAway: 2,
  xgHome: 1.52,
  xgAway: 0.66,
  bet365Verified: true,
  dataQualityScore: 92
};

function evaluate(overrides = {}) {
  return evaluateDataReliability({
    snapshot: baseSnapshot,
    now: '2026-07-13T18:10:00.000Z',
    providerAgreementScore: 90,
    historicalQualityScore: 88,
    dataQualityScore: 92,
    minimumReliabilityScore: 75,
    ...overrides
  });
}

test('complete fresh Bet365 live snapshot is reliable', () => {
  const result = evaluate();
  assert.equal(result.reliable, true);
  assert.equal(result.blockers.length, 0);
  assert.ok(result.reliabilityScore >= 75);
  assert.equal(result.safety.humanReviewRequired, true);
  assert.equal(result.safety.betting, false);
});

test('missing Bet365 verification is a hard veto', () => {
  const result = evaluate({ snapshot: { ...baseSnapshot, bet365Verified: false } });
  assert.equal(result.reliable, false);
  assert.ok(result.blockers.includes('BET365_MARKET_REQUIRED'));
});

test('stale live evidence is blocked', () => {
  const result = evaluate({ snapshot: { ...baseSnapshot, observedAt: '2026-07-13T18:00:00.000Z' } });
  assert.equal(result.reliable, false);
  assert.ok(result.blockers.includes('LIVE_EVIDENCE_STALE'));
});

test('incomplete live statistics are blocked', () => {
  const result = evaluate({ snapshot: { ...baseSnapshot, xgAway: null } });
  assert.ok(result.blockers.includes('LIVE_STATS_INCOMPLETE'));
});

test('provider disagreement and low historical quality are explicit vetoes', () => {
  const result = evaluate({ providerAgreementScore: 55, historicalQualityScore: 60 });
  assert.ok(result.blockers.includes('PROVIDER_DISAGREEMENT'));
  assert.ok(result.blockers.includes('HISTORICAL_DATA_QUALITY_LOW'));
});

test('missing provider and historical scores never default to perfect confidence', () => {
  const result = evaluateDataReliability({
    snapshot: baseSnapshot,
    now: '2026-07-13T18:10:00.000Z',
    dataQualityScore: 92,
    minimumReliabilityScore: 75
  });
  assert.equal(result.componentScores.providerAgreement, 0);
  assert.equal(result.componentScores.historicalQuality, 0);
  assert.ok(result.blockers.includes('PROVIDER_DISAGREEMENT'));
  assert.ok(result.blockers.includes('HISTORICAL_DATA_QUALITY_LOW'));
});

test('prematch snapshots do not require live statistics but still require timestamp and Bet365', () => {
  const snapshot = {
    fixtureId: 'fixture-2',
    liveMode: false,
    observedAt: '2026-07-13T18:09:30.000Z',
    bet365Verified: true,
    dataQualityScore: 90
  };
  const result = evaluate({ snapshot });
  assert.equal(result.checks.liveStatsComplete, true);
  assert.equal(result.reliable, true);
});
