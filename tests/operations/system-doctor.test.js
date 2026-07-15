import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRecoveryPlan, classifySystemFailure, summarizeSyntheticChecks } from '../../src/operations/system-doctor.js';

test('retries temporary provider failures with bounded exponential backoff', () => {
  const plan = buildRecoveryPlan({ code:'RATE_LIMITED', provider:'api-football', attempts:1, cacheAvailable:true });
  assert.equal(plan.diagnosis.retryAllowed, true);
  assert.deepEqual(plan.actions[0], { type:'RETRY', delaySeconds:30 });
  assert.equal(plan.actions.some((item) => item.type === 'USE_SAFE_CACHE'), true);
});

test('never repairs missing Bet365 by substituting another provider', () => {
  const plan = buildRecoveryPlan({ code:'BET365_REQUIRED', provider:'bet365' });
  assert.equal(plan.autoRepairPossible, false);
  assert.equal(plan.actions.some((item) => item.type === 'BLOCK_PICK'), true);
  assert.equal(plan.diagnosis.safety.publish, false);
});

test('quarantines rejected credentials and opens an incident', () => {
  const plan = buildRecoveryPlan({ code:'CREDENTIAL_REJECTED', provider:'odds-api-io' });
  assert.equal(plan.actions.some((item) => item.type === 'QUARANTINE_PROVIDER'), true);
  assert.equal(plan.actions.some((item) => item.type === 'OPEN_INCIDENT'), true);
});

test('synthetic checks fail closed on a critical provider failure', () => {
  const result = summarizeSyntheticChecks([
    { name:'kv', ok:true, critical:true },
    { name:'bet365', ok:false, critical:true, detail:'credential rejected' }
  ]);
  assert.equal(result.healthy, false);
  assert.equal(result.criticalFailure, true);
  assert.equal(result.externalEffectsExecuted, false);
  assert.equal(result.humanReviewRequired, true);
});

test('unknown failures require human diagnosis', () => {
  const diagnosis = classifySystemFailure({ code:'UNEXPECTED_SHAPE', provider:'context' });
  assert.equal(diagnosis.requiresHuman, true);
  assert.equal(diagnosis.retryAllowed, false);
});
