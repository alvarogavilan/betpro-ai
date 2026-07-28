import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const workflowPath = new URL('../.github/workflows/production-first-pick-hourly-watch.yml', import.meta.url);
const liveWorkflowPath = new URL('../.github/workflows/production-verified-live-pick-watch.yml', import.meta.url);
const workflow = fs.readFileSync(workflowPath, 'utf8');
const liveWorkflow = fs.readFileSync(liveWorkflowPath, 'utf8');

test('manual first-pick observer never executes the Bet365 provider pipeline', () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.equal(workflow.includes('schedule:'), false);
  assert.match(workflow, /Cloudflare is the sole recurring provider executor/);
  assert.match(workflow, /Read persisted production status without provider execution/);
  assert.match(workflow, /providerRequestsExecuted:0/);
  assert.equal(workflow.includes('Run enriched production pipeline safely'), false);
  assert.equal(workflow.includes('Require Bet365 provider capability before pipeline'), false);
});

test('manual observer preserves zero external effects', () => {
  assert.match(workflow, /dryRun:true/);
  assert.match(workflow, /readOnly:true/);
  assert.match(workflow, /providerCalls:false/);
  assert.match(workflow, /humanReviewRequired:true/);
  assert.match(workflow, /externalEffectsExecuted:false/);
  assert.match(workflow, /telegram:false/);
  assert.match(workflow, /x:false/);
  assert.match(workflow, /betting:false/);
  assert.match(workflow, /payments:false/);
});

test('scheduled production watcher observes persisted status without triggering providers', () => {
  assert.match(liveWorkflow, /cron: '7,22,37,52 \* \* \* \*'/);
  assert.match(liveWorkflow, /Cloudflare owns provider execution/);
  assert.match(liveWorkflow, /Read persisted production status without triggering providers/);
  assert.match(liveWorkflow, /providerRequestsExecuted:0/);
  assert.match(liveWorkflow, /watcherMode:'observer_only'/);
  assert.equal(liveWorkflow.includes('/api/live/radar/run'), false);
  assert.equal(liveWorkflow.includes('/api/live/readiness/run'), false);
});

test('observer workflows retain non-cancelling concurrency', () => {
  assert.match(workflow, /group: betpro-production-first-pick-manual-observer-v63/);
  assert.match(liveWorkflow, /group: betpro-production-provider-watch/);
  for (const source of [workflow, liveWorkflow]) {
    assert.match(source, /cancel-in-progress: false/);
  }
});
