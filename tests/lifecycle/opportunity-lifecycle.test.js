import assert from 'node:assert/strict';
import test from 'node:test';
import lifecycleEngine from '../../src/lifecycle/lifecycle-engine.js';
import lifecycleStates from '../../src/lifecycle/lifecycle-states.js';

const { createLifecycleEngine } = lifecycleEngine;
const { LIFECYCLE_STATES, TRANSITION_STATUS } = lifecycleStates;

function engine() {
  let counter = 0;
  const audits = [];
  return {
    audits,
    api: createLifecycleEngine({
      clock: () => '2026-07-12T00:00:00.000Z',
      idFactory: () => `transition-${++counter}`,
      auditLogger: { log: (record) => audits.push(record) },
    }),
  };
}

function objectDependencyEngine() {
  let counter = 0;
  return createLifecycleEngine({
    clock: { now: () => '2026-07-12T00:00:00.000Z' },
    idFactory: { create: () => `transition-object-${++counter}` },
    auditLogger: { log: () => undefined },
  });
}

function input(overrides = {}) {
  return {
    opportunityId: 'opp-1',
    eventId: 'event-1',
    currentState: LIFECYCLE_STATES.DETECTED,
    requestedState: LIFECYCLE_STATES.NORMALIZED,
    actor: { id: 'system' },
    reasonCodes: [],
    metadata: {},
    timestamp: '2026-07-12T00:00:00.000Z',
    requestId: 'req-default',
    version: 1,
    expectedVersion: 1,
    approval: {},
    safety: {},
    ...overrides,
  };
}

function deterministicInput(overrides = {}) {
  return input({ requestId: 'req-fixed', ...overrides });
}

test('1. DETECTED -> NORMALIZED -> ANALYZED -> RANKED flow applies', () => {
  const { api } = engine();
  let result = api.transition(deterministicInput({ requestId: 'r1' }));
  assert.equal(result.currentState, LIFECYCLE_STATES.NORMALIZED);
  result = api.transition(deterministicInput({ requestId: 'r2', currentState: 'NORMALIZED', requestedState: 'ANALYZED' }));
  assert.equal(result.currentState, LIFECYCLE_STATES.ANALYZED);
  result = api.transition(deterministicInput({ requestId: 'r3', currentState: 'ANALYZED', requestedState: 'RANKED' }));
  assert.equal(result.currentState, LIFECYCLE_STATES.RANKED);
  assert.equal(result.transitionStatus, TRANSITION_STATUS.APPLIED);
});

test('2. RANKED -> READY_FOR_REVIEW applies', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({ currentState: 'RANKED', requestedState: 'READY_FOR_REVIEW' }));
  assert.equal(result.transitionStatus, 'APPLIED');
});

test('3. valid human approval applies', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({
    currentState: 'READY_FOR_REVIEW', requestedState: 'APPROVED',
    approval: { approved: true, actor: 'reviewer', timestamp: '2026-07-12T00:00:00.000Z' },
  }));
  assert.equal(result.currentState, 'APPROVED');
});

test('4. missing human approval rejects', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({ currentState: 'READY_FOR_REVIEW', requestedState: 'APPROVED' }));
  assert.equal(result.transitionStatus, 'REJECTED');
  assert.match(result.reasonCodes.join(','), /HUMAN_APPROVAL_MISSING/);
});

test('5. invalid transition rejects', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({ currentState: 'DETECTED', requestedState: 'PUBLISHED' }));
  assert.equal(result.transitionStatus, 'REJECTED');
  assert.match(result.reasonCodes.join(','), /INVALID_TRANSITION/);
});

test('6. duplicate requestId is idempotent and does not duplicate history', () => {
  const { api } = engine();
  const first = api.transition(deterministicInput({ requestId: 'same' }));
  const second = api.transition(deterministicInput({ requestId: 'same' }));
  assert.equal(second.transitionStatus, 'NO_CHANGE');
  assert.equal(api.historyRepository.list().length, 1);
  assert.equal(second.transitionId, first.transitionId);
});

test('7. version conflict rejects without state change', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({ version: 2, expectedVersion: 1 }));
  assert.equal(result.transitionStatus, 'REJECTED');
  assert.equal(result.currentState, 'DETECTED');
  assert.match(result.reasonCodes.join(','), /VERSION_CONFLICT/);
});

for (const flag of ['realBettingEnabled', 'autoPublishEnabled', 'telegramAutoSend', 'automaticPaymentsEnabled']) {
  test(`safety blocks ${flag}=true`, () => {
    const { api } = engine();
    const result = api.transition(deterministicInput({ safety: { [flag]: true } }));
    assert.equal(result.transitionStatus, 'BLOCKED');
    assert.equal(result.currentState, 'BLOCKED');
    assert.equal(result.safety[flag], false);
    assert.equal(result.safety.externalActionExecuted, false);
  });
}

test('12. safety blocks requiresHumanApproval=false', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({ safety: { requiresHumanApproval: false } }));
  assert.equal(result.transitionStatus, 'BLOCKED');
  assert.equal(result.safety.requiresHumanApproval, true);
});

test('13. PUBLISHED does not execute real publication', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({ currentState: 'QUEUED', requestedState: 'PUBLISHED' }));
  assert.equal(result.currentState, 'PUBLISHED');
  assert.equal(result.safety.autoPublishEnabled, false);
  assert.equal(result.safety.externalActionExecuted, false);
});

test('14. QUEUED does not execute external action', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({ currentState: 'APPROVED', requestedState: 'QUEUED' }));
  assert.equal(result.currentState, 'QUEUED');
  assert.equal(result.safety.externalActionExecuted, false);
});

test('15. history is ordered and duplicate-free', () => {
  const { api } = engine();
  api.transition(deterministicInput({ requestId: 'h1' }));
  api.transition(deterministicInput({ requestId: 'h2', currentState: 'NORMALIZED', requestedState: 'ANALYZED' }));
  api.transition(deterministicInput({ requestId: 'h2', currentState: 'NORMALIZED', requestedState: 'ANALYZED' }));
  const history = api.historyRepository.list();
  assert.deepEqual(history.map((item) => item.requestId), ['h1', 'h2']);
});

test('16. rejected transition is audited', () => {
  const { api, audits } = engine();
  api.transition(deterministicInput({ currentState: 'DETECTED', requestedState: 'ARCHIVED' }));
  assert.equal(audits.length, 1);
  assert.equal(audits[0].transitionStatus, 'REJECTED');
});

test('17. secrets are sanitized recursively', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({ metadata: { nested: { token: 'abc', apiKey: 'def' } }, actor: { authorization: 'bearer' } }));
  assert.equal(result.metadata.nested.token, '[REDACTED]');
  assert.equal(result.actor.authorization, '[REDACTED]');
});

test('18. input is not mutated', () => {
  const { api } = engine();
  const original = deterministicInput({ metadata: { token: 'abc' } });
  const before = JSON.stringify(original);
  api.transition(original);
  assert.equal(JSON.stringify(original), before);
});

test('19. result is JSON serializable', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput());
  assert.doesNotThrow(() => JSON.stringify(result));
});

test('20. deterministic with same dependencies and input', () => {
  const deps = {
    clock: () => '2026-07-12T00:00:00.000Z',
    idFactory: () => 'transition-fixed',
    auditLogger: { log: () => undefined },
  };
  const a = createLifecycleEngine(deps).transition(deterministicInput());
  const b = createLifecycleEngine(deps).transition(deterministicInput());
  assert.deepEqual(a, b);
});

test('21. supports object-shaped clock and idFactory dependencies', () => {
  const api = objectDependencyEngine();
  const result = api.transition(deterministicInput({ timestamp: undefined }));
  assert.equal(result.timestamp, '2026-07-12T00:00:00.000Z');
  assert.equal(result.transitionId, 'transition-object-1');
  assert.equal(result.transitionStatus, TRANSITION_STATUS.APPLIED);
});

for (const state of ['REJECTED', 'BLOCKED', 'SETTLED']) {
  test(`archives from ${state}`, () => {
    const { api } = engine();
    const result = api.transition(deterministicInput({ currentState: state, requestedState: 'ARCHIVED' }));
    assert.equal(result.transitionStatus, 'APPLIED');
    assert.equal(result.currentState, 'ARCHIVED');
  });
}

test('24. safe error has no stack trace', () => {
  const { api } = engine();
  const result = api.transition(deterministicInput({ currentState: 'NOPE', requestedState: 'ARCHIVED' }));
  assert.equal(result.transitionStatus, 'REJECTED');
  assert.equal(Object.prototype.hasOwnProperty.call(result.errors[0], 'stack'), false);
});
