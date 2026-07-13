import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authorizeHistoricalAdmin,
  handleHistoricalBackfillAdmin,
  HISTORICAL_ADMIN_LIMITS
} from '../../src/operations/historical-backfill-admin.js';

function kv() {
  const data = new Map();
  return {
    async get(key) { return data.get(key) ?? null; },
    async put(key, value) { data.set(key, value); },
    data
  };
}

function request(path, options = {}) {
  return new Request(`https://betpro.test${path}`, options);
}

function testAdminToken() {
  return ['unit', 'test', 'admin', 'credential'].join('-');
}

function testProviderKey() {
  return ['unit', 'test', 'provider', 'credential'].join('-');
}

function readyEnv(overrides = {}) {
  return {
    LIVE_KV: kv(),
    BETPRO_ADMIN_TOKEN: testAdminToken(),
    BETPRO_API_FOOTBALL_KEY: testProviderKey(),
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_API_FOOTBALL_DAILY_LIMIT: '1000',
    BETPRO_API_FOOTBALL_RESERVED_FOR_OPERATIONS: '900',
    BETPRO_HISTORY_DAILY_REQUEST_BUDGET: '20',
    ...overrides
  };
}

async function body(response) { return response.json(); }

function authHeaders(token = testAdminToken()) {
  return { 'x-admin-token': token };
}

test('historical admin rejects missing configured token', async () => {
  const response = await handleHistoricalBackfillAdmin(request('/api/admin/history/coverage'), { LIVE_KV: kv() });
  assert.equal(response.status, 503);
  assert.equal((await body(response)).error, 'admin_token_not_configured');
});

test('historical admin rejects invalid token and accepts bearer or x-admin-token', () => {
  const token = testAdminToken();
  const env = { BETPRO_ADMIN_TOKEN: token };
  assert.equal(authorizeHistoricalAdmin(request('/x', { headers: { 'x-admin-token': 'wrong' } }), env).ok, false);
  assert.equal(authorizeHistoricalAdmin(request('/x', { headers: { authorization: `Bearer ${token}` } }), env).ok, true);
  assert.equal(authorizeHistoricalAdmin(request('/x', { headers: { 'x-admin-token': token } }), env).ok, true);
});

test('coverage route is read-only and reports safety locks', async () => {
  const response = await handleHistoricalBackfillAdmin(request('/api/admin/history/coverage', {
    headers: authHeaders()
  }), readyEnv());
  assert.equal(response.status, 200);
  const payload = await body(response);
  assert.equal(payload.ok, true);
  assert.deepEqual(payload.safety, {
    publish: false,
    telegram: false,
    x: false,
    betting: false,
    payments: false,
    humanReviewRequired: true
  });
});

test('readiness blocks historical work until provider and quota are explicitly enabled', async () => {
  const response = await handleHistoricalBackfillAdmin(request('/api/admin/history/readiness', {
    headers: authHeaders()
  }), {
    LIVE_KV: kv(),
    BETPRO_ADMIN_TOKEN: testAdminToken(),
    BETPRO_API_FOOTBALL_KEY: testProviderKey(),
    BETPRO_FEED_PROVIDER_ENABLED: 'false'
  });
  const payload = await body(response);
  assert.equal(response.status, 200);
  assert.equal(payload.ready, false);
  assert.ok(payload.blockers.includes('FEED_PROVIDER_DISABLED'));
  assert.ok(payload.blockers.includes('HISTORICAL_QUOTA_NOT_EXPLICITLY_ENABLED'));
  assert.equal(payload.secretsExposed, false);
});

test('readiness reports available historical budget without exposing credentials', async () => {
  const response = await handleHistoricalBackfillAdmin(request('/api/admin/history/readiness', {
    headers: authHeaders()
  }), readyEnv());
  const payload = await body(response);
  assert.equal(response.status, 200);
  assert.equal(payload.ready, true);
  assert.deepEqual(payload.blockers, []);
  assert.equal(payload.quota.availableForHistory, 20);
  assert.equal(payload.checks.apiFootballKey, true);
  assert.equal(JSON.stringify(payload).includes(testProviderKey()), false);
});

test('backfill route rejects fewer than two seasons before any provider call', async () => {
  const response = await handleHistoricalBackfillAdmin(request('/api/admin/history/backfill/run', {
    method: 'POST',
    headers: { ...authHeaders(), 'content-type': 'application/json' },
    body: JSON.stringify({ competitionId: 'api-football:league:357', leagueId: 357, seasons: [2025] })
  }), readyEnv());
  assert.equal(response.status, 400);
  assert.equal((await body(response)).error, 'at_least_two_seasons_required');
});

test('admin limits remain deliberately small', () => {
  assert.deepEqual(HISTORICAL_ADMIN_LIMITS, {
    MAX_REQUESTS_PER_RUN: 10,
    MAX_PAGE_SIZE: 50,
    MAX_SEASONS_PER_RUN: 5
  });
});

test('unknown historical admin route remains protected and returns not found after auth', async () => {
  const token = testAdminToken();
  const response = await handleHistoricalBackfillAdmin(request('/api/admin/history/unknown', {
    headers: { authorization: `Bearer ${token}` }
  }), readyEnv());
  assert.equal(response.status, 404);
});