const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

// 2026-08-30 (#1254, "CEO-only LIVE candidate feedback without status spam"): this logic moved to
// pick-lane-operational-status-telemetry.js; pick-lane-operational-status.js is now a thin
// re-export plus the (permanently suppressed) Telegram notifier.
test('v16 reads PREMATCH recovery diagnostics from the production cached feed shape',()=>{
  const source=fs.readFileSync('src/operations/pick-lane-operational-status-telemetry.js','utf8');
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
  // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): the real minimum is now 1 --
  // Bet365 alone satisfies it.
  assert.match(pipeline,/const MIN_VALID_BOOKMAKERS = 1/);
  assert.match(pipeline,/const MAX_QUOTE_AGE_MS = 15 \* 60 \* 1000/);
  assert.match(config,/BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.doesNotMatch(status,/BETPRO_(AUTOMATIC_BETTING|PAYMENTS)_ENABLED/);
});
