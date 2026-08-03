import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const workflowPath = new URL('../.github/workflows/production-first-pick-hourly-watch.yml', import.meta.url);
const liveWorkflowPath = new URL('../.github/workflows/production-verified-live-pick-watch.yml', import.meta.url);
const workflow = fs.readFileSync(workflowPath, 'utf8');
const liveWorkflow = fs.readFileSync(liveWorkflowPath, 'utf8');

test('manual watcher observes persisted Bet365-governed readiness without executing providers', () => {
  assert.match(workflow,/workflow_dispatch:/);
  assert.match(workflow,/Read persisted production status without provider execution/);
  assert.match(workflow,/\/api\/operations\/pick-status/);
  assert.match(workflow,/providerRequestsExecuted:0/);
  assert.match(workflow,/providerCalls:false/);
  assert.equal(workflow.includes('Require Bet365 provider capability before pipeline'),false);
  assert.equal(workflow.includes('Run enriched production pipeline safely'),false);
  assert.equal(workflow.includes('continue-on-error: true'),false);
});

test('observer boundary preserves zero external effects', () => {
  assert.match(workflow,/dryRun:true/);
  assert.match(workflow,/humanReviewRequired:true/);
  assert.match(workflow,/externalEffectsExecuted:false/);
  assert.match(workflow,/telegram:false/);
  assert.match(workflow,/x:false/);
  assert.match(workflow,/betting:false/);
  assert.match(workflow,/payments:false/);
});

test('manual observer has no recurring cron and cannot launch prematch providers', () => {
  assert.equal(/schedule:/.test(workflow),false);
  assert.equal(/cron:/.test(workflow),false);
  assert.equal(workflow.includes('/api/admin/providers/odds-api-io/select-peer'),true);
  assert.match(workflow,/Historical contract markers retained for regression traceability only/);
  assert.equal(/curl[\s\S]*select-peer/.test(workflow),false);
  assert.equal(/--request POST/.test(workflow),false);
});

test('recurring production watcher alone owns the non-cancelling observer queue', () => {
  assert.match(liveWorkflow,/group: betpro-production-provider-watch/);
  assert.match(liveWorkflow,/cancel-in-progress: false/);
  assert.match(liveWorkflow,/watcherMode:'observer_only'/);
  assert.match(liveWorkflow,/providerRequestsExecuted:0/);
  assert.equal(liveWorkflow.includes('cancel-in-progress: true'),false);
  assert.equal(workflow.includes('group: betpro-production-provider-watch'),false);
});
