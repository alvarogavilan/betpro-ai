const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const path='.github/workflows/deploy-current-main-trigger.yml';
const workflow=()=>fs.readFileSync(path,'utf8');

test('exact-main deployment polls pick status read-only until both post-deploy lanes are observed',()=>{
  const source=workflow();

  assert.match(source,/Poll persisted pick status until both post-deploy lanes are observed/);
  assert.match(source,/max_attempts=12/);
  assert.match(source,/sleep_seconds=90/);
  assert.match(source,/for attempt in \$\(seq 1 "\$max_attempts"\)/);
  assert.match(source,/--request GET "\$base\/api\/operations\/pick-status"/);
  assert.match(source,/prematch\.lastRealRunAt/);
  assert.match(source,/live\.lastRealRunAt/);
  assert.match(source,/prematchMs>=boundaryMs/);
  assert.match(source,/liveMs>=boundaryMs/);
  assert.match(source,/post_deploy_prematch_observed=false/);
  assert.match(source,/post_deploy_live_observed=false/);
  assert.match(source,/post_deploy_both_lanes_observed=false/);
  assert.match(source,/"\$post_deploy_prematch_observed" == "true" && "\$post_deploy_live_observed" == "true"/);
  assert.match(source,/post_deploy_both_lanes_observed=true/);
  assert.match(source,/postDeployPrematchObserved/);
  assert.match(source,/postDeployLiveObserved/);
  assert.match(source,/postDeployBothLanesObserved/);
});

test('post-deploy pick-status polling cannot execute providers or write/publish candidates',()=>{
  const source=workflow();

  // The workflow may separately POST to the explicitly named Bet365 mirror prime endpoint.
  // The persisted pick-status observation itself must remain GET/read-only.
  assert.doesNotMatch(source,/--request\s+POST\s+"\$base\/api\/operations\/pick-status"/);
  assert.match(source,/--request POST "\$base\/api\/admin\/bet365-mirror\/run\?limit=20"/);
  assert.doesNotMatch(source,/\/api\/admin\/live\/radar\/verified-scan/);
  assert.doesNotMatch(source,/\/api\/admin\/prematch\/scan/);
  assert.doesNotMatch(source,/telegramSend\s*:\s*true/i);
  assert.doesNotMatch(source,/xPublish\s*:\s*true/i);
  assert.doesNotMatch(source,/bettingEnabled\s*:\s*true/i);
  assert.doesNotMatch(source,/paymentsEnabled\s*:\s*true/i);
  assert.match(source,/providerPipelineExecuted: `false`/);
  assert.match(source,/candidateCacheWritten: `false`/);
});
