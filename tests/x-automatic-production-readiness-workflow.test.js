import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const workflow=fs.readFileSync('.github/workflows/x-automatic-production-readiness.yml','utf8');

test('X production workflow is manual-only and acts only after protected automatic readiness',()=>{
  assert.match(workflow,/workflow_dispatch:/);
  assert.doesNotMatch(workflow,/^\s{2}schedule:/m);
  const readiness=workflow.indexOf('/api/admin/marketing/x/readiness');
  const condition=workflow.indexOf(".automaticReadiness.ready // false");
  const schedule=workflow.indexOf('/api/admin/marketing/x/schedule-growth');
  const process=workflow.indexOf('/api/admin/marketing/x/process-next');
  assert.ok(readiness>=0);
  assert.ok(condition>readiness);
  assert.ok(schedule>condition);
  assert.ok(process>schedule);
  assert.match(workflow,/automatic_readiness_blocked/);
});

test('X production workflow remains isolated from pick publication and financial effects',()=>{
  assert.doesNotMatch(workflow,/\/api\/admin\/picks\//);
  assert.doesNotMatch(workflow,/telegram/i);
  assert.doesNotMatch(workflow,/betting|payments/i);
  assert.match(workflow,/verifiedPostId/);
  assert.match(workflow,/issue_number:421/);
});

test('X production workflow has cancelling concurrency and a single bounded manual job',()=>{
  assert.match(workflow,/group: betpro-x-production-readiness/);
  assert.match(workflow,/cancel-in-progress: true/);
  assert.match(workflow,/jobs:\s*\n\s*verify-and-report:/);
  assert.doesNotMatch(workflow,/\n\s{2}report:/);
  assert.match(workflow,/runs-on: ubuntu-slim/);
  assert.match(workflow,/timeout-minutes: 8/);
});

test('X production evidence is redacted, uploaded briefly, and keeps a provider result identifier only',()=>{
  assert.match(workflow,/x-production-summary\.json/);
  assert.match(workflow,/actions\/upload-artifact@v4/);
  assert.match(workflow,/retention-days: 3/);
  assert.match(workflow,/result\.postId/);
  assert.match(workflow,/X_SUMMARY_NOT_PRODUCED/);
});

test('X production blockers always produce fallback evidence and update the current operational issue',()=>{
  assert.match(workflow,/X_READINESS_NOT_PRODUCED/);
  assert.match(workflow,/workflow_stopped_before_schedule/);
  assert.match(workflow,/workflow_stopped_before_process/);
  assert.match(workflow,/Update operational issue/);
  assert.match(workflow,/issue_number:421/);
  const alwaysGuards=(workflow.match(/if: always\(\)/g)||[]).length;
  assert.ok(alwaysGuards>=3);
});
