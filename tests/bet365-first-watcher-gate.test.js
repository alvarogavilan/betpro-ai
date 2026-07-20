import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const workflowPath = new URL('../.github/workflows/production-first-pick-hourly-watch.yml', import.meta.url);
const liveWorkflowPath = new URL('../.github/workflows/production-verified-live-pick-watch.yml', import.meta.url);
const workflow = fs.readFileSync(workflowPath, 'utf8');
const liveWorkflow = fs.readFileSync(liveWorkflowPath, 'utf8');

test('production watcher enforces Bet365 before readiness', () => {
  const gateIndex = workflow.indexOf('Require Bet365 provider capability before pipeline');
  const readinessIndex = workflow.indexOf('Run enriched production pipeline safely');

  assert.ok(gateIndex >= 0, 'Bet365 capability gate must exist');
  assert.ok(readinessIndex > gateIndex, 'readiness must run only after the Bet365 gate');
  assert.equal(workflow.includes('continue-on-error: true'), false);
  assert.match(workflow, /body\?\.ok===true/);
  assert.match(workflow, /BET365_PROVIDER_CAPABILITY_REQUIRED/);
  assert.match(workflow, /process\.exit\(10\)/);
});

test('Bet365-first gate preserves zero external effects', () => {
  assert.match(workflow, /dryRun:true/);
  assert.match(workflow, /humanReviewRequired:true/);
  assert.match(workflow, /externalEffectsExecuted:false/);
  assert.match(workflow, /telegram:false/);
  assert.match(workflow, /x:false/);
  assert.match(workflow, /betting:false/);
  assert.match(workflow, /payments:false/);
});

test('live-only changes do not launch the prematch provider gate in parallel', () => {
  assert.match(workflow, /cron: '7,37 \* \* \* \*'/);
  for (const excludedPath of [
    '!src/ingestion/odds-api-io-bet365-live-adapter.js',
    '!src/intelligence/api-football-live-radar-adapter.js',
    '!src/intelligence/live-radar-bet365-verifier.js',
    '!src/operations/live-radar-admin.js',
    '!src/operations/live-radar-verified-*.js'
  ]) {
    assert.ok(workflow.includes(`- '${excludedPath}'`), `${excludedPath} must remain isolated to the LIVE watcher`);
  }
  assert.match(workflow, /'src\/decision\/\*\*'/);
  assert.match(workflow, /'scripts\/first-pick-watch-\*\.mjs'/);
});

test('LIVE and prematch provider watchers share one non-cancelling queue', () => {
  for (const source of [workflow,liveWorkflow]) {
    assert.match(source,/group: betpro-production-provider-watch/);
    assert.match(source,/cancel-in-progress: false/);
  }
  assert.equal(liveWorkflow.includes('cancel-in-progress: true'),false);
});