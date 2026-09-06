import test from 'node:test';
import assert from 'node:assert/strict';
import clvKellyEngine from '../../src/opportunities/clv-kelly-engine.js';

const { calculateClv, calculateKelly, analyzeClvKelly, impliedProbabilityPct } = clvKellyEngine;

const baseOpportunity = Object.freeze({
  id: 'opp-clv-kelly',
  eventId: 'fixture-14',
  market: 'Over 2.5 goals',
  selection: 'Over',
  score: 88,
  confidence: 86,
  risk: 18,
  dataQuality: 91,
  expectedEdge: 6.5,
  expectedValue: 6.5,
  odd: 2.1,
  currentMarketOdd: 1.95,
  projectedClosingOdd: 1.88,
  fairOdd: 1.86,
  modelProbabilityPct: 57,
  bankroll: 500
});

test('impliedProbabilityPct converts decimal odds safely', () => {
  assert.equal(impliedProbabilityPct(2), 50);
  assert.equal(impliedProbabilityPct(1.5), 66.67);
  assert.equal(impliedProbabilityPct('bad'), 50);
});

test('CLV analysis produces deterministic review fields without enabling publishing or betting', () => {
  const result = calculateClv(baseOpportunity);
  assert.equal(result.opportunityId, 'opp-clv-kelly');
  assert.equal(result.clvPct > 0, true);
  assert.equal(result.edgePct > 0, true);
  assert.equal(result.decision, 'CLV_REVIEW');
  assert.equal(result.safety.demoOnly, true);
  assert.equal(result.safety.realBettingEnabled, false);
  assert.equal(result.safety.autoPublishEnabled, false);
  assert.equal(result.safety.telegramAutoSend, false);
  assert.equal(result.safety.automaticPaymentsEnabled, false);
  assert.equal(result.safety.requiresHumanApproval, true);
});

test('CLV analysis watches blocked opportunities even when the numerical signal is good', () => {
  const result = calculateClv({ ...baseOpportunity, realBettingEnabled: true });
  assert.equal(result.decision, 'CLV_WATCH');
  assert.equal(result.safety.realBettingEnabled, false);
});

test('Kelly analysis applies fractional Kelly, risk/confidence adjustment, and a stake cap', () => {
  const result = calculateKelly({ ...baseOpportunity, maxStakePct: 1 });
  assert.equal(result.fullKellyPct > result.quarterKellyPct, true);
  assert.equal(result.recommendedPct <= 1, true);
  assert.equal(result.recommendedStake <= 5, true);
  assert.equal(result.decision, 'STAKE_REVIEW');
  assert.equal(result.safety.requiresHumanApproval, true);
});

test('Kelly analysis returns no stake for negative edge probabilities', () => {
  const result = calculateKelly({ ...baseOpportunity, modelProbabilityPct: 30 });
  assert.equal(result.fullKellyPct, 0);
  assert.equal(result.recommendedPct, 0);
  assert.equal(result.recommendedStake, 0);
  assert.equal(result.decision, 'NO_STAKE');
});

test('Kelly analysis does not infer model probability from confidence or defaults', () => {
  const result = calculateKelly({ ...baseOpportunity, modelProbabilityPct: undefined, confidence: 99 });
  assert.equal(result.modelProbabilityPct, null);
  assert.equal(result.fullKellyPct, 0);
  assert.equal(result.recommendedPct, 0);
  assert.equal(result.recommendedStake, 0);
  assert.equal(result.decision, 'NO_STAKE');
  assert.equal(result.reasonCodes.includes('MODEL_PROBABILITY_MISSING'), true);
  assert.equal(result.metricsSource.kelly, 'blocked_missing_model_probability');
});

test('combined CLV/Kelly result is JSON serializable and safe by default', () => {
  const result = analyzeClvKelly(baseOpportunity);
  assert.deepEqual(JSON.parse(JSON.stringify(result)).safety, result.safety);
  assert.equal(result.clv.mode, 'demo-closing-line-value-v1');
  assert.equal(result.kelly.mode, 'demo-kelly-staking-v1');
  assert.equal(result.safety.noBettingAdvice, true);
});

test('combined CLV/Kelly integrates normalized opportunity blockers and reason codes', () => {
  const result = analyzeClvKelly({ ...baseOpportunity, expectedValue: -1, ruleStatus: 'BLOCKED' });
  assert.equal(result.opportunity.blocked, true);
  assert.equal(result.opportunity.reasonCodes.includes('NON_POSITIVE_EXPECTED_VALUE'), true);
  assert.equal(result.opportunity.reasonCodes.includes('RULE_STATUS_BLOCKED'), true);
  assert.equal(result.clv.decision, 'CLV_WATCH');
  assert.equal(result.kelly.decision, 'NO_STAKE');
});
