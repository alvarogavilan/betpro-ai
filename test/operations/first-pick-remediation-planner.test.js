import test from 'node:test';
import assert from 'node:assert/strict';
import { planFirstPickRemediation, prioritizeFirstPickRemediations } from '../../src/operations/first-pick-remediation-planner.js';

test('assigns ownership and priority to evidence blockers', () => {
  const result = planFirstPickRemediation({
    ready: false,
    stage: 'CONTEXTUAL_PROPOSAL',
    blocker: 'MISSING_HISTORICAL_EVIDENCE'
  });
  assert.equal(result.ok, true);
  assert.equal(result.plan.owner, 'INTELLIGENCE_EVIDENCE');
  assert.equal(result.plan.priority, 80);
  assert.equal(result.plan.externalEffectsAllowed, false);
});

test('prioritizes readiness before downstream blockers', () => {
  const results = prioritizeFirstPickRemediations([
    { stage: 'SHADOW_LEDGER', blocker: 'KV_WRITE_FAILED' },
    { stage: 'READINESS', blocker: 'PROVIDER_NOT_READY' },
    { stage: 'BET365_RADAR', blocker: 'NO_VERIFIED_CANDIDATE' }
  ]);
  assert.equal(results[0].plan.stage, 'READINESS');
  assert.equal(results[1].plan.stage, 'BET365_RADAR');
});

test('preserves human review when a candidate is ready', () => {
  const result = planFirstPickRemediation({ ready: true, stage: 'READY_FOR_HUMAN_REVIEW' });
  assert.equal(result.state, 'READY_FOR_HUMAN_REVIEW');
  assert.equal(result.plan.humanReviewRequired, true);
  assert.equal(result.plan.externalEffectsAllowed, false);
});
