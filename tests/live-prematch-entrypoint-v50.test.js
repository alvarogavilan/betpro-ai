import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LIVE_CRON,
  PREMATCH_CRON,
  INTERNAL_LIVE_CRON,
  liveRuntimeEnv,
  prematchRuntimeEnv
} from '../src/runtime/live-prematch-schedule-v50.js';

test('separates LIVE and PREMATCH schedules', () => {
  assert.equal(LIVE_CRON, '10,25,40,55 * * * *');
  assert.equal(PREMATCH_CRON, '7 * * * *');
  assert.equal(INTERNAL_LIVE_CRON, 'betpro-live-every-fifteen-minutes-v70');
});

test('LIVE runtime reserves providers for the radar lane', () => {
  const env = liveRuntimeEnv({
    sentinel: 'ok',
    BETPRO_LIVE_SKIP_PREMATCH_FEED: 'false',
    BETPRO_PROVIDER_API_FOOTBALL_DISABLED: 'false',
    BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS: 'api-football,generic'
  });
  assert.equal(env.sentinel, 'ok');
  assert.equal(env.BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED, 'false');
  assert.equal(env.BETPRO_LIVE_SKIP_PREMATCH_FEED, 'true');
  assert.equal(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED, 'true');
  assert.equal(env.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED, 'true');
  assert.equal(env.BETPRO_CRON_DAY_INTERVAL_MINUTES, '240');
  assert.equal(env.BETPRO_PROVIDER_API_FOOTBALL_DISABLED, 'true');
  assert.equal(env.BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS, 'generic');
  assert.notEqual(env.BETPRO_PREMATCH_CRON_AUTHORITATIVE, 'true', 'LIVE_CRON must never authoritatively bypass the PREMATCH cadence gate');
});

test('PREMATCH runtime retains the complete configured provider path', () => {
  const env = prematchRuntimeEnv({
    sentinel: 'ok',
    BETPRO_CRON_DAY_INTERVAL_MINUTES: '60',
    BETPRO_LIVE_SKIP_PREMATCH_FEED: 'true',
    BETPRO_PROVIDER_API_FOOTBALL_DISABLED: 'false',
    BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS: 'api-football,generic'
  });
  assert.equal(env.sentinel, 'ok');
  assert.equal(env.BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED, 'false');
  // Defense in depth (see test/live-only-prematch-provider-isolation.test.js): prematchRuntimeEnv
  // must carry an explicit LIVE-only isolation flag through unchanged, never clear it, so a future
  // caller that skips the liveOnlyIsolationEnabled() gate elsewhere still cannot run PREMATCH.
  assert.equal(env.BETPRO_LIVE_SKIP_PREMATCH_FEED, 'true');
  assert.equal(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED, 'false');
  assert.equal(env.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED, 'false');
  assert.equal(env.BETPRO_CRON_DAY_INTERVAL_MINUTES, '60');
  assert.equal(env.BETPRO_PROVIDER_API_FOOTBALL_DISABLED, 'false');
  assert.equal(env.BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS, 'api-football,generic');
  assert.equal(env.BETPRO_PREMATCH_CRON_AUTHORITATIVE, 'true', 'the dedicated hourly PREMATCH tick must authoritatively bypass only the adaptive-cadence gate');
});
