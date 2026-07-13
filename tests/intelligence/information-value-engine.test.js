import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateInformationValue } from '../../src/intelligence/information-value-engine.js';

function evaluate(overrides = {}) {
  return evaluateInformationValue({
    kind: 'statistics',
    current: 20,
    target: 300,
    requestCost: 1,
    dataValue: 95,
    freshnessScore: 70,
    diversityScore: 80,
    competitionScarcityScore: 85,
    decisionRelevanceScore: 95,
    minorLeague: true,
    bet365Verified: true,
    operationalReserveProtected: true,
    minimumInformationValueScore: 35,
    ...overrides
  });
}

test('scarce high-value minor-league data receives high information value', () => {
  const result = evaluate();
  assert.equal(result.eligible, true);
  assert.ok(result.informationValueScore >= 70);
  assert.ok(result.reasons.includes('MINOR_LEAGUE_OPPORTUNITY'));
  assert.ok(result.reasons.includes('SCARCE_COMPETITION_KNOWLEDGE'));
  assert.equal(result.safety.operationalReserveProtected, true);
});

test('saturated knowledge is not scheduled again', () => {
  const result = evaluate({ current: 300, target: 300 });
  assert.equal(result.eligible, false);
  assert.ok(result.blockers.includes('KNOWLEDGE_TARGET_SATURATED'));
});

test('unverified Bet365 coverage is a hard blocker', () => {
  const result = evaluate({ bet365Verified: false });
  assert.equal(result.eligible, false);
  assert.ok(result.blockers.includes('BET365_COVERAGE_REQUIRED'));
});

test('historical ingestion cannot proceed without confirmed operational reserve', () => {
  const result = evaluate({ operationalReserveProtected: false });
  assert.equal(result.eligible, false);
  assert.ok(result.blockers.includes('OPERATIONAL_QUOTA_RESERVE_NOT_CONFIRMED'));
});

test('higher request cost lowers marginal information value', () => {
  const cheap = evaluate({ requestCost: 1 });
  const expensive = evaluate({ requestCost: 3 });
  assert.ok(cheap.informationValueScore > expensive.informationValueScore);
});
