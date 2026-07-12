import test from 'node:test';
import assert from 'node:assert/strict';
import intelligenceOrchestrator from '../../src/orchestration/intelligence-orchestrator.js';

const { orchestrateIntelligence } = intelligenceOrchestrator;

function deps(overrides = {}) {
  let tick = 0;
  const calls = [];
  const clock = { now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)).toISOString() };
  const idFactory = { create: prefix => `${prefix}-fixed` };
  const stage = (name, field, extra = {}) => async input => {
    calls.push(name);
    return { [field]: { from: name, previousKeys: Object.keys(input || {}).sort(), ...extra } };
  };
  return {
    calls,
    clock,
    idFactory,
    pipeline: stage('PIPELINE', 'pipeline'),
    ruleEngine: stage('RULES', 'rules'),
    radarEngine: stage('RADAR', 'radar'),
    rankingEngine: stage('RANKING', 'ranking'),
    decisionEngine: stage('DECISION', 'decision', { action: 'CONSIDER' }),
    reportBuilder: stage('REPORT', 'report', { decision: { action: 'CONSIDER' } }),
    ...overrides
  };
}

const input = { event: { id: 'evt-1' }, metadata: { nested: { token: 'secret' } }, signals: [{ name: 'x' }] };

test('full flow with injected modules is completed and ordered', async () => {
  const d = deps();
  const result = await orchestrateIntelligence(input, d);
  assert.equal(result.status, 'COMPLETED');
  assert.deepEqual(d.calls, ['PIPELINE', 'RULES', 'RADAR', 'RANKING', 'DECISION', 'REPORT']);
  assert.deepEqual(result.trace.map(t => t.stage), ['NORMALIZE', 'PIPELINE', 'RULES', 'RADAR', 'RANKING', 'DECISION', 'REPORT', 'SAFETY']);
  assert.equal(result.eventId, 'evt-1');
  assert.equal(result.safety.realBettingEnabled, false);
});

test('partial when non critical module is missing uses adapter', async () => {
  const d = deps({ radarEngine: undefined });
  const result = await orchestrateIntelligence(input, d);
  assert.equal(result.status, 'PARTIAL');
  assert.equal(result.trace.find(t => t.stage === 'RADAR').status, 'ADAPTED');
  assert.ok(result.reasonCodes.includes('RADAR_ADAPTER_USED'));
});

test('failed when normalization fails', async () => {
  const result = await orchestrateIntelligence(null, deps());
  assert.equal(result.status, 'FAILED');
  assert.equal(result.currentStage, 'NORMALIZE');
  assert.ok(result.reasonCodes.includes('INVALID_INPUT'));
});

test('blocked when safety stage fails from module output', async () => {
  const result = await orchestrateIntelligence(input, deps({ decisionEngine: async () => ({ decision: { realBettingEnabled: true } }) }));
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.currentStage, 'SAFETY');
  assert.ok(result.reasonCodes.includes('REAL_BETTING_BLOCKED'));
});

for (const [flag, value, code] of [
  ['realBettingEnabled', true, 'REAL_BETTING_BLOCKED'],
  ['autoPublishEnabled', true, 'AUTO_PUBLISH_BLOCKED'],
  ['telegramAutoSend', true, 'TELEGRAM_AUTO_SEND_BLOCKED'],
  ['automaticPaymentsEnabled', true, 'AUTOMATIC_PAYMENTS_BLOCKED'],
  ['requiresHumanApproval', false, 'HUMAN_APPROVAL_REQUIRED']
]) {
  test(`blocks unsafe ${flag}=${value}`, async () => {
    const result = await orchestrateIntelligence({ ...input, decision: { [flag]: value } }, deps());
    assert.equal(result.status, 'BLOCKED');
    assert.ok(result.reasonCodes.includes(code));
    assert.equal(result.safety[flag], flag === 'requiresHumanApproval');
  });
}

test('does not mutate input and remains deterministic', async () => {
  const original = JSON.parse(JSON.stringify(input));
  const a = await orchestrateIntelligence(input, deps());
  const b = await orchestrateIntelligence(input, deps());
  assert.deepEqual(input, original);
  assert.deepEqual(a, b);
});

test('result is JSON serializable and sanitizes nested secrets', async () => {
  const result = await orchestrateIntelligence({ ...input, metadata: { a: { password: 'pw', cloudflareToken: 'cf' } } }, deps());
  assert.doesNotThrow(() => JSON.stringify(result));
  const json = JSON.stringify(result);
  assert.equal(json.includes('pw'), false);
  assert.equal(json.includes('cf'), false);
  assert.equal(json.includes('[REDACTED]'), true);
});

test('does not expose platform objects from input summaries', async () => {
  const result = await orchestrateIntelligence({ ...input, metadata: { Request: { url: 'x' }, Response: {}, env: {}, KV: {}, fetch: 'fn' } }, deps());
  const traceJson = JSON.stringify(result.trace);
  assert.equal(traceJson.includes('url'), false);
  assert.equal(traceJson.includes('fn'), false);
});

test('safe handling of stage error keeps safe error without stack', async () => {
  const result = await orchestrateIntelligence(input, deps({ rankingEngine: async () => { const e = new Error('ranking unavailable'); e.reasonCode = 'RANKING_UNAVAILABLE'; throw e; } }));
  assert.equal(result.status, 'PARTIAL');
  assert.ok(result.reasonCodes.includes('RANKING_UNAVAILABLE'));
  assert.equal(Object.hasOwn(result.errors[0], 'stack'), false);
});

test('reasonCodes are unique and favorable decision cannot activate real action', async () => {
  const result = await orchestrateIntelligence(input, deps({
    decisionEngine: async () => ({ decision: { action: 'BET', confidence: 1 } }),
    reportBuilder: async () => ({ report: { decision: { action: 'BET' } }, __adapterMeta: { reasonCodes: ['X', 'X'] } })
  }));
  assert.deepEqual(result.reasonCodes, ['X']);
  assert.equal(result.report.decision.action, 'NO_ACTION');
  assert.equal(result.safety.realBettingEnabled, false);
});
