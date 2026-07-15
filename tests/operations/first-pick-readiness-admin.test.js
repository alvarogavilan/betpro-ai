import test from 'node:test';
import assert from 'node:assert/strict';
import { handleInternalPickAdmin } from '../../src/operations/internal-pick-admin.js';

function kv() {
  return { async get() { return null; }, async put() {} };
}

function token() {
  return ['unit', 'test', 'admin', 'credential'].join('-');
}

function env(overrides = {}) {
  return {
    LIVE_KV: kv(),
    BETPRO_ADMIN_TOKEN: token(),
    BETPRO_FEED_PROVIDER: 'api-football',
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_API_FOOTBALL_KEY: ['unit', 'test', 'provider', 'credential'].join('-'),
    BETPRO_ODDS_API_IO_KEY: ['unit', 'test', 'odds', 'credential'].join('-'),
    BETPRO_CONTEXT_FEED_URL: 'https://context.example.test/feed',
    BETPRO_CONTEXT_ALLOWED_PUBLISHERS: 'official,wire',
    BETPRO_TELEGRAM_ENABLED: 'false',
    BETPRO_X_ENABLED: 'false',
    BETPRO_BETTING_ENABLED: 'false',
    BETPRO_PAYMENTS_ENABLED: 'false',
    ...overrides
  };
}

function request(payload = {}, supplied = token()) {
  return new Request('https://betpro.test/api/admin/picks/readiness', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-admin-token': supplied },
    body: JSON.stringify(payload)
  });
}

test('protected readiness route reports ready configuration without side effects', async () => {
  const response = await handleInternalPickAdmin(request(), env());
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.ready, true);
  assert.deepEqual(result.blockers, []);
  assert.equal(result.external.providerCalled, false);
  assert.equal(result.external.kvWritten, false);
  assert.equal(result.external.telegramSent, false);
});

test('blocked readiness returns 409 with exact configuration blockers', async () => {
  const response = await handleInternalPickAdmin(request(), env({ LIVE_KV: null, BETPRO_FEED_PROVIDER_ENABLED: 'false' }));
  const result = await response.json();
  assert.equal(response.status, 409);
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes('LIVE_KV_MISSING'));
  assert.ok(result.blockers.includes('FEED_PROVIDER_DISABLED'));
});

test('readiness route requires the configured admin token', async () => {
  const response = await handleInternalPickAdmin(request({}, 'wrong'), env());
  assert.equal(response.status, 401);
});
