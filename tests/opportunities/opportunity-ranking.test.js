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
    { id: 'blocked', score: 99, confidence: 99, risk: 1, dataQuality: 99, realBettingEnabled: true },
    { id: 'allowed', score: 1, confidence: 1, risk: 99, dataQuality: 1 }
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

test('main fields do not contain NaN Infinity or undefined', () => {
  const result = normalizeOpportunity({ id: 'finite', score: Infinity, confidence: NaN, risk: undefined, dataQuality: 'bad' });
  for (const key of ['overallScore', 'confidence', 'risk', 'expectedEdge', 'dataQuality']) {
    assert.equal(Number.isFinite(result[key]), true, key);
  }
  for (const key of Object.keys(result)) assert.notEqual(result[key], undefined, key);
});

test('rule blocked and ignored insufficient evidence are rejected', () => {
  assert.equal(normalizeOpportunity({ id: 'rule', ruleStatus: 'BLOCKED', score: 90 }).priority, 'REJECTED');
  assert.equal(normalizeOpportunity({ id: 'ignored', radarState: 'IGNORED' }).reasonCodes.includes('IGNORED_INSUFFICIENT_EVIDENCE'), true);
});
