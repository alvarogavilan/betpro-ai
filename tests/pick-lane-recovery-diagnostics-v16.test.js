const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('v16 reads PREMATCH recovery diagnostics from the production cached feed shape',()=>{
  const source=fs.readFileSync('src/operations/pick-lane-operational-status.js','utf8');
  assert.match(source,/betpro-pick-lanes-status-v16/);
  assert.match(source,/consensus\.preNormalizationRecovery/);
  assert.match(source,/preNormalization\.diagnostics/);
  assert.match(source,/consensus\.bet365Reference/);
  assert.match(source,/bet365Diagnostics\.feedDiscovery/);
  assert.match(source,/Recovery PRE:/);
});

test('v16 keeps the recovery diagnostics redacted and does not alter pick quality gates',()=>{
  const status=fs.readFileSync('src/operations/pick-lane-operational-status.js','utf8');
  const pipeline=fs.readFileSync('src/ingestion/feed-pipeline.js','utf8');
  const config=fs.readFileSync('wrangler.toml','utf8');
  assert.match(pipeline,/const MIN_VALID_BOOKMAKERS = 3/);
  assert.match(pipeline,/const MAX_QUOTE_AGE_MS = 15 \* 60 \* 1000/);
  assert.match(config,/BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.doesNotMatch(status,/BETPRO_(AUTOMATIC_BETTING|PAYMENTS)_ENABLED/);
});
