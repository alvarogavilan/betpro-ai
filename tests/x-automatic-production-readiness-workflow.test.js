import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const workflow=fs.readFileSync('.github/workflows/x-automatic-production-readiness.yml','utf8');

test('X production workflow acts only after protected automatic readiness',()=>{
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

test('X production workflow is isolated from pick publication and financial effects',()=>{
  assert.doesNotMatch(workflow,/\/api\/admin\/picks\//);
  assert.doesNotMatch(workflow,/telegram/i);
  assert.doesNotMatch(workflow,/betting|payments/i);
  assert.match(workflow,/verifiedPostId/);
  assert.match(workflow,/issue_number: 492/);
});

test('X production workflow has its own cancelling concurrency group and bounded trigger paths',()=>{
  assert.match(workflow,/group: betpro-x-production-readiness/);
  assert.match(workflow,/cancel-in-progress: true/);
  for(const path of ["'src/marketing/**'","'src/operations/x-marketing-admin.js'","'wrangler.toml'","'.github/workflows/x-automatic-production-readiness.yml'"]){
    assert.ok(workflow.includes(path));
  }
  assert.doesNotMatch(workflow,/src\/ingestion|src\/decision|src\/radar/);
});

test('X production evidence is uploaded and records only the provider result identifier',()=>{
  assert.match(workflow,/x-production-summary\.json/);
  assert.match(workflow,/actions\/upload-artifact@v4/);
  assert.match(workflow,/retention-days: 14/);
  assert.match(workflow,/result\.postId/);
});

test('X production blockers are always reduced to redacted evidence and issue 492',()=>{
  assert.match(workflow,/X_READINESS_NOT_PRODUCED/);
  assert.match(workflow,/workflow_stopped_before_schedule/);
  assert.match(workflow,/workflow_stopped_before_process/);
  const alwaysGuards=(workflow.match(/if: always\(\)/g)||[]).length;
  assert.equal(alwaysGuards,3);
  const summary=workflow.indexOf('Build redacted operational summary');
  const upload=workflow.indexOf('Upload X readiness evidence');
  const issue=workflow.indexOf('Update operational issue');
  assert.ok(summary>=0&&upload>summary&&issue>upload);
});