import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LIVE_CRON,
  PREMATCH_CRON,
  INTERNAL_LIVE_CRON,
  INTERNAL_PREMATCH_CRON,
  liveRuntimeEnv,
  prematchRuntimeEnv
} from '../src/runtime/live-prematch-schedule-v50.js';

test('separates live and prematch schedules without overlapping minute-window retries', () => {
  assert.equal(LIVE_CRON, '*/2 * * * *');
  assert.equal(PREMATCH_CRON, '0 6,12,19 * * *');
  assert.notEqual(INTERNAL_LIVE_CRON, INTERNAL_PREMATCH_CRON);
});

test('live runtime disables prematch audit and keeps live review enabled', () => {
  const env = liveRuntimeEnv({ sentinel: 'ok' });
  assert.equal(env.sentinel, 'ok');
  assert.equal(env.BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED, 'false');
  assert.equal(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED, 'true');
  assert.equal(env.BETPRO_CRON_DAY_INTERVAL_MINUTES, '1440');
});

test('prematch runtime disables live and combination lanes', () => {
  const env = prematchRuntimeEnv({ sentinel: 'ok' });
  assert.equal(env.sentinel, 'ok');
  assert.equal(env.BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED, 'true');
  assert.equal(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED, 'false');
  assert.equal(env.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED, 'false');
});
