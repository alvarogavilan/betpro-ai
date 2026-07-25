import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  LIVE_CRON,
  PREMATCH_AUDIT_CRON,
  MAX_PREMATCH_STEPS_PER_INVOCATION,
  liveRuntimeEnv,
  prematchRuntimeEnv
} from '../../src/runtime/worker-router.js';

test('LIVE and prematch use independent production cadences',()=>{
  assert.equal(LIVE_CRON,'* * * * *');
  assert.equal(PREMATCH_AUDIT_CRON,'3,13,23,33,43,53 * * * *');
  assert.equal(MAX_PREMATCH_STEPS_PER_INVOCATION,5);
});

test('LIVE runtime cannot consume the prematch force campaign or combination lane',()=>{
  const runtime=liveRuntimeEnv({BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'prematch-v1'});
  assert.equal(runtime.BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION,'');
  assert.equal(runtime.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED,'true');
  assert.equal(runtime.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED,'false');
  assert.equal(runtime.BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE,'25');
});

test('prematch runtime uses the contracted 7500-request budget and ten-event batches',()=>{
  const runtime=prematchRuntimeEnv({});
  assert.equal(runtime.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED,'false');
  assert.equal(runtime.BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE,'10');
  assert.equal(runtime.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'7500');
  assert.equal(runtime.BETPRO_PROVIDER_DAILY_BUDGET,'7500');
});

test('production config activates one-minute LIVE and resumable prematch audit',()=>{
  const config=fs.readFileSync('wrangler.toml','utf8');
  assert.match(config,/BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET\s*=\s*"7500"/);
  assert.match(config,/BETPRO_PROVIDER_DAILY_BUDGET\s*=\s*"7500"/);
  assert.match(config,/BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION\s*=\s*"2026-07-25-separate-live-prematch-7500-v49"/);
  assert.match(config,/BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED\s*=\s*"true"/);
  assert.match(config,/crons\s*=\s*\["\* \* \* \* \*", "3,13,23,33,43,53 \* \* \* \*"\]/);
  assert.match(config,/BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.doesNotMatch(config,/BETPRO_(AUTOMATIC_BETTING|PAYMENTS)_ENABLED\s*=\s*"true"/);
});
