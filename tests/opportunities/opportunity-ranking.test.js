import test from 'node:test';
import assert from 'node:assert/strict';
import opportunityRanking from '../../src/opportunities/opportunity-ranking.js';
import opportunityNormalizer from '../../src/opportunities/opportunity-normalizer.js';

const { rankOpportunities } = opportunityRanking;
const { normalizeOpportunity } = opportunityNormalizer;

function ids(items) { return rankOpportunities(items).map((item) => item.opportunityId); }

test('ranking is deterministic and stable by opportunityId', () => {
  const input = [
    { id: 'B', eventId: 'E', market: 'M', selection: 'S', radarState: 'WATCH', score: 60, confidence: 60, risk: 20, dataQuality: 80 },
    { id: 'A', eventId: 'E', market: 'M', selection: 'S', radarState: 'WATCH', score: 60, confidence: 60, risk: 20, dataQuality: 80 }
  ];
  assert.deepEqual(ids(input), ['A', 'B']);
  assert.deepEqual(ids(input), ids(input));
});

test('OPPORTUNITY ranks before ANALYZE when otherwise equivalent', () => {
  assert.deepEqual(ids([
    { id: 'analyze', radarState: 'ANALYZE', score: 50, confidence: 50, risk: 50, dataQuality: 50 },
    { id: 'opportunity', radarState: 'OPPORTUNITY', score: 50, confidence: 50, risk: 50, dataQuality: 50 }
  ]), ['opportunity', 'analyze']);
});

test('blocked opportunity ranks behind allowed opportunity', () => {
  assert.deepEqual(ids([
    { id: 'blocked', eventId: 'E', market: 'M', selection: 'S', score: 99, confidence: 99, risk: 1, dataQuality: 99, expectedValue: 10, realBettingEnabled: true },
    { id: 'allowed', eventId: 'E', market: 'M', selection: 'S', score: 60, confidence: 60, risk: 20, dataQuality: 80, expectedValue: 4 }
  ]), ['allowed', 'blocked']);
});

test('safety flags block unsafe inputs and output flags stay safe', () => {
  const cases = [
    ['realBettingEnabled', 'REAL_BETTING_ENABLED'],
    ['autoPublishEnabled', 'AUTO_PUBLISH_ENABLED'],
    ['telegramAutoSend', 'TELEGRAM_AUTO_SEND_ENABLED'],
    ['automaticPaymentsEnabled', 'AUTOMATIC_PAYMENTS_ENABLED']
  ];
  for (const [field, code] of cases) {
    const result = normalizeOpportunity({ id: field, [field]: true });
    assert.equal(result.blocked, true);
    assert.equal(result.reasonCodes.includes(code), true);
    assert.equal(result.realBettingEnabled, false);
    assert.equal(result.autoPublishEnabled, false);
    assert.equal(result.telegramAutoSend, false);
    assert.equal(result.automaticPaymentsEnabled, false);
    assert.equal(result.requiresHumanApproval, true);
  }
});

test('blocks when human approval is disabled', () => {
  const result = normalizeOpportunity({ id: 'approval', requiresHumanApproval: false });
  assert.equal(result.blocked, true);
  assert.equal(result.reasonCodes.includes('HUMAN_APPROVAL_REQUIRED'), true);
});

test('handles incomplete data safely', () => {
  const result = normalizeOpportunity({});
  assert.equal(result.eventId, 'UNKNOWN_EVENT');
  assert.equal(result.market, 'UNKNOWN_MARKET');
  assert.equal(result.selection, 'UNKNOWN_SELECTION');
  assert.equal(result.requiresHumanApproval, true);
  assert.equal(result.realBettingEnabled, false);
});

test('does not mutate the input object', () => {
  const input = { id: 'immutable', nested: { score: 70 }, realBettingEnabled: true };
  const before = JSON.stringify(input);
  normalizeOpportunity(input);
  assert.equal(JSON.stringify(input), before);
});

test('result is JSON serializable', () => {
  const result = normalizeOpportunity({ id: 'json', eventId: 'E', market: 'M', selection: 'S' });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
});

test('supports reasonable legacy field names', () => {
  const result = normalizeOpportunity({ pickId: 'legacy', fixtureId: 123, forecast: { market: 'Goals', pick: 'Over' }, confianza: 74, edgePct: 3, status: 'opportunity' });
  assert.equal(result.opportunityId, 'legacy');
  assert.equal(result.eventId, '123');
  assert.equal(result.market, 'Goals');
  assert.equal(result.selection, 'Over');
  assert.equal(result.confidence, 74);
  assert.equal(result.expectedEdge, 3);
  assert.equal(result.radarState, 'OPPORTUNITY');
});

test('main fields never contain NaN Infinity or undefined; missing EV metrics are explicit null', () => {
  const result = normalizeOpportunity({ id: 'finite', score: Infinity, confidence: NaN, risk: undefined, dataQuality: 'bad' });
  for (const key of ['overallScore', 'confidence', 'risk', 'dataQuality']) {
    assert.equal(Number.isFinite(result[key]), true, key);
  }
  assert.equal(result.expectedEdge, null);
  assert.equal(result.expectedValue, null);
  for (const key of Object.keys(result)) assert.notEqual(result[key], undefined, key);
});

test('rule blocked and ignored insufficient evidence are rejected', () => {
  assert.equal(normalizeOpportunity({ id: 'rule', ruleStatus: 'BLOCKED', score: 90 }).priority, 'REJECTED');
  assert.equal(normalizeOpportunity({ id: 'ignored', radarState: 'IGNORED' }).reasonCodes.includes('IGNORED_INSUFFICIENT_EVIDENCE'), true);
});

test('normalizer emits deterministic 0-100 scoring fields including expectedValue and priority', () => {
  const result = normalizeOpportunity({
    id: 'scoring', eventId: 'E', market: 'M', selection: 'S', radarState: 'OPPORTUNITY',
    score: 90, confidence: 80, dataQuality: 85, risk: 20, expectedValue: 9, odd: 2.05
  });
  assert.equal(Number.isInteger(result.overallScore), true);
  assert.equal(result.overallScore >= 0 && result.overallScore <= 100, true);
  assert.equal(result.confidence, 80);
  assert.equal(result.dataQuality, 85);
  assert.equal(result.risk, 20);
  assert.equal(result.expectedValue, 9);
  assert.equal(result.priority, 'CRITICAL');
  assert.equal(result.blocked, false);
  assert.equal(result.reasonCodes.includes('NON_POSITIVE_EXPECTED_VALUE'), false);
});

test('blocks insufficient data deterministically', () => {
  const result = normalizeOpportunity({ id: 'insufficient', score: 90, confidence: 80, dataQuality: 39, risk: 20, expectedValue: 5, odd: 2 });
  assert.equal(result.blocked, true);
  assert.equal(result.priority, 'REJECTED');
  assert.equal(result.reasonCodes.includes('INSUFFICIENT_DATA'), true);
  assert.equal(result.reasonCodes.includes('MISSING_EVENTID'), true);
  assert.equal(result.explanation.negativeFactors.includes('INSUFFICIENT_DATA_QUALITY'), true);
});

test('blocks invalid decimal odds', () => {
  const result = normalizeOpportunity({ id: 'bad-odd', eventId: 'E', market: 'M', selection: 'S', confidence: 80, dataQuality: 80, risk: 20, expectedValue: 5, odd: 1 });
  assert.equal(result.blocked, true);
  assert.equal(result.reasonCodes.includes('INVALID_ODD'), true);
});

test('blocks non-positive expected value', () => {
  const result = normalizeOpportunity({ id: 'no-ev', eventId: 'E', market: 'M', selection: 'S', confidence: 80, dataQuality: 80, risk: 20, expectedValue: 0, odd: 2 });
  assert.equal(result.blocked, true);
  assert.equal(result.reasonCodes.includes('NON_POSITIVE_EXPECTED_VALUE'), true);
  assert.equal(result.explanation.negativeFactors.includes('NON_POSITIVE_EXPECTED_VALUE'), true);
});

test('blocks excessive risk', () => {
  const result = normalizeOpportunity({ id: 'risk', eventId: 'E', market: 'M', selection: 'S', confidence: 80, dataQuality: 80, risk: 90, expectedValue: 8, odd: 2 });
  assert.equal(result.blocked, true);
  assert.equal(result.reasonCodes.includes('EXCESSIVE_RISK'), true);
});

test('blocked rule status remains a deterministic blocker', () => {
  const result = normalizeOpportunity({ id: 'rule-issue-14', eventId: 'E', market: 'M', selection: 'S', confidence: 80, dataQuality: 80, risk: 20, expectedValue: 8, odd: 2, ruleStatus: 'BLOCKED' });
  assert.equal(result.blocked, true);
  assert.equal(result.reasonCodes.includes('RULE_STATUS_BLOCKED'), true);
});
