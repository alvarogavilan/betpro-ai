import test from 'node:test';
import assert from 'node:assert/strict';
import opportunityScore from '../../src/opportunities/opportunity-score.js';
import opportunityNormalizer from '../../src/opportunities/opportunity-normalizer.js';

const { normalizeScore } = opportunityScore;
const { normalizeOpportunity } = opportunityNormalizer;

const base = {
  id: 'p0-missing-ev',
  eventId: 'fixture-1',
  market: 'btts',
  selection: 'yes',
  confidence: 70,
  dataQuality: 80,
  risk: 25,
  odd: 1.9,
  ruleStatus: 'PASSED'
};

test('missing EV remains null instead of becoming a fabricated zero', () => {
  const scores = normalizeScore(base);
  assert.equal(scores.expectedEdge, null);
  assert.equal(scores.expectedValue, null);
});

test('missing EV fails closed with EXPECTED_VALUE_MISSING, not NON_POSITIVE_EXPECTED_VALUE', () => {
  const result = normalizeOpportunity(base);
  assert.equal(result.blocked, true);
  assert.equal(result.blockedReasons.includes('EXPECTED_VALUE_MISSING'), true);
  assert.equal(result.blockedReasons.includes('NON_POSITIVE_EXPECTED_VALUE'), false);
});

test('a genuine zero EV remains a genuine non-positive value verdict', () => {
  const result = normalizeOpportunity({ ...base, expectedValue: 0, expectedEdge: 0 });
  assert.equal(result.blocked, true);
  assert.equal(result.blockedReasons.includes('NON_POSITIVE_EXPECTED_VALUE'), true);
  assert.equal(result.blockedReasons.includes('EXPECTED_VALUE_MISSING'), false);
});

test('a genuine positive EV is not blocked by the EV gate', () => {
  const result = normalizeOpportunity({ ...base, expectedValue: 4.2, expectedEdge: 2.7 });
  assert.equal(result.blockedReasons.includes('NON_POSITIVE_EXPECTED_VALUE'), false);
  assert.equal(result.blockedReasons.includes('EXPECTED_VALUE_MISSING'), false);
});