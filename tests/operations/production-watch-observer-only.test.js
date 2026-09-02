const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const firstPickWorkflowPath='.github/workflows/production-first-pick-hourly-watch.yml';
const manualObserverWorkflowPath='.github/workflows/manual-production-observer.yml';

function workflow(path){return fs.readFileSync(path,'utf8');}

test('production observers are manual and read persisted status without triggering provider scans',()=>{
  const firstPick=workflow(firstPickWorkflowPath);
  const manual=workflow(manualObserverWorkflowPath);

  for(const source of [firstPick,manual]){
    assert.match(source,/workflow_dispatch:/);
    assert.doesNotMatch(source,/\bschedule:\s*$/m);
    assert.doesNotMatch(source,/\bcron:/);
    assert.doesNotMatch(source,/--request\s+POST/);
    assert.doesNotMatch(source,/\/api\/admin\/live\/radar\/verified-scan/);
    assert.doesNotMatch(source,/fixtures\?live=all/);
  }

  assert.match(firstPick,/\/api\/operations\/pick-status/);
  assert.match(firstPick,/providerRequestsExecuted:0/);
  assert.match(firstPick,/providerCalls:false/);
  assert.match(firstPick,/humanReviewRequired:true/);
  assert.match(firstPick,/externalEffectsExecuted:false/);

  assert.match(manual,/\/api\/operations\/pick-status/);
  assert.match(manual,/\/api\/admin\/live\/radar\/matching-diagnostics/);
  assert.match(manual,/providerCalls:false/);
  assert.match(manual,/telegram:false/);
  assert.match(manual,/xPublish:false/);
  assert.match(manual,/betting:false/);
  assert.match(manual,/payments:false/);
});

test('Cloudflare remains the only scheduled provider executor',()=>{
  const firstPick=workflow(firstPickWorkflowPath);
  const manual=workflow(manualObserverWorkflowPath);
  const config=fs.readFileSync('wrangler.toml','utf8');

  // 2026-09-02: the "* * * * *" fast LIVE lane cron replaced the old standalone "7 * * * *"
  // cron -- confirmed current by tests/api-football-quota-routing-v51.test.js and
  // tests/runtime/live-cron-cloudflare-alignment.test.js, both currently passing against this
  // exact array.
  assert.match(config,/^crons\s*=\s*\["\* \* \* \* \*", "10,25,40,55 \* \* \* \*", "3,8,13,18,23,28,33,38,43,48,53,58 \* \* \* \*"\]$/m);
  assert.doesNotMatch(firstPick,/\bcron:/);
  assert.doesNotMatch(manual,/\bcron:/);
});
