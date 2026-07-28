import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const workflowPath = new URL('../.github/workflows/production-first-pick-hourly-watch.yml', import.meta.url);
const liveWorkflowPath = new URL('../.github/workflows/production-verified-live-pick-watch.yml', import.meta.url);
const workflow = fs.readFileSync(workflowPath, 'utf8');
const liveWorkflow = fs.readFileSync(liveWorkflowPath, 'utf8');

test('manual prematch observer never executes provider or readiness paths', () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.equal(workflow.includes('schedule:'), false);
  assert.match(workflow, /Read persisted production status without provider execution/);
  assert.match(workflow, /providerRequestsExecuted:0/);
  assert.match(workflow, /providerCalls:false/);

  for (const forbiddenMarker of [
    'Require Bet365 provider capability before pipeline',
    'Run enriched production pipeline safely',
    '/api/admin/providers/odds-api-io/verify',
    '/api/admin/readiness/run',
    '/api/admin/operations/first-pick-watch'
  ]) {
    assert.equal(workflow.includes(forbiddenMarker), false, `${forbiddenMarker} must not be active in observer-only mode`);
  }
});

test('manual observer preserves zero external effects and mandatory human review', () => {
  assert.match(workflow, /dryRun:true/);
  assert.match(workflow, /readOnly:true/);
  assert.match(workflow, /humanReviewRequired:true/);
  assert.match(workflow, /externalEffectsExecuted:false/);
  assert.match(workflow, /telegram:false/);
  assert.match(workflow, /x:false/);
  assert.match(workflow, /betting:false/);
  assert.match(workflow, /payments:false/);
});

test('scheduled production watcher is observer-only and does not trigger providers', () => {
  assert.match(liveWorkflow, /cron: '7,22,37,52 \* \* \* \*'/);
  assert.match(liveWorkflow, /watcherMode:'observer_only'/);
  assert.match(liveWorkflow, /providerRequestsExecuted:0/);
  assert.match(liveWorkflow, /providerCalls:false/);
  assert.match(liveWorkflow, /Read persisted production status without triggering providers/);
  assert.match(liveWorkflow, /Read persisted LIVE matching diagnostics without triggering providers/);
  assert.equal(liveWorkflow.includes('/api/admin/providers/'), false);
  assert.equal(liveWorkflow.includes('/api/admin/readiness/run'), false);
});

test('observer workflows remain non-cancelling and operationally separated', () => {
  assert.match(workflow, /group: betpro-production-first-pick-manual-observer-v63/);
  assert.match(liveWorkflow, /group: betpro-production-provider-watch/);
  for (const source of [workflow, liveWorkflow]) {
    assert.match(source, /cancel-in-progress: false/);
    assert.equal(source.includes('cancel-in-progress: true'), false);
  }
});
