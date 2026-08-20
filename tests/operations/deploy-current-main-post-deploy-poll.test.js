const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const path='.github/workflows/deploy-current-main-trigger.yml';
const workflow=()=>fs.readFileSync(path,'utf8');

test('exact-main deployment polls pick status read-only until a post-deploy lane is observed',()=>{
  const source=workflow();

  assert.match(source,/Poll persisted pick status until a post-deploy lane is observed/);
  assert.match(source,/max_attempts=12/);
  assert.match(source,/sleep_seconds=90/);
  assert.match(source,/for attempt in \$\(seq 1 "\$max_attempts"\)/);
  assert.match(source,/--request GET "\$base\/api\/operations\/pick-status"/);
  assert.match(source,/prematch\.lastRealRunAt/);
  assert.match(source,/live\.lastRealRunAt/);
  assert.match(source,/prematchMs>=boundaryMs/);
  assert.match(source,/liveMs>=boundaryMs/);
  assert.match(source,/post_deploy_lane_observed=true/);
  assert.match(source,/postDeployLaneObserved/);
});

test('post-deploy polling cannot execute providers or write/publish candidates',()=>{
  const source=workflow();

  assert.doesNotMatch(source,/--request\s+POST/);
  assert.doesNotMatch(source,/\/api\/admin\/live\/radar\/verified-scan/);
  assert.doesNotMatch(source,/\/api\/admin\/prematch\/scan/);
  assert.doesNotMatch(source,/telegramSend\s*:\s*true/i);
  assert.doesNotMatch(source,/xPublish\s*:\s*true/i);
  assert.doesNotMatch(source,/bettingEnabled\s*:\s*true/i);
  assert.doesNotMatch(source,/paymentsEnabled\s*:\s*true/i);
  assert.match(source,/providerPipelineExecuted: `false`/);
  assert.match(source,/candidateCacheWritten: `false`/);
});
