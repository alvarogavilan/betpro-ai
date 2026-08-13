const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const workflowPath='.github/workflows/production-verified-live-pick-watch.yml';

function workflow(){return fs.readFileSync(workflowPath,'utf8');}

test('production watcher observes persisted status without triggering provider scans',()=>{
  const source=workflow();
  assert.match(source,/cron:\s*'7,22,37,52 \* \* \* \*'/);
  assert.match(source,/\n\s+push:\s*\n/);
  assert.match(source,/branches:\s*\[main\]/);
  assert.match(source,/github\.event_name == 'push'/);
  assert.match(source,/sleep 120/);
  assert.match(source,/\/api\/operations\/pick-status/);
  assert.match(source,/watcherMode:'observer_only'/);
  assert.match(source,/providerRequestsExecuted:0/);
  assert.doesNotMatch(source,/\/api\/admin\/live\/radar\/verified-scan/);
  assert.doesNotMatch(source,/fixtures\?live=all/);
});

test('Cloudflare remains the only scheduled provider executor',()=>{
  const source=workflow();
  const config=fs.readFileSync('wrangler.toml','utf8');
  assert.match(config,/^crons\s*=\s*\["10,25,40,55 \* \* \* \*", "7 \* \* \* \*", "3,8,13,18,23,28,33,38,43,48,53,58 \* \* \* \*"\]$/m);
  assert.match(source,/scheduleOffsetMinutes:\[7,22,37,52\]/);
  assert.doesNotMatch(source,/cron:\s*'\*\/15 \* \* \* \*'/);
});
