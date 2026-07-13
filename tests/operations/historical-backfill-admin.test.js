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

async function body(response) { return response.json(); }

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
  const token = testAdminToken();
  const env = { LIVE_KV: kv(), BETPRO_ADMIN_TOKEN: token };
  const response = await handleHistoricalBackfillAdmin(request('/api/admin/history/coverage', {
    headers: { 'x-admin-token': token }
  }), env);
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

test('backfill route rejects fewer than two seasons before any provider call', async () => {
  const token = testAdminToken();
  const env = { LIVE_KV: kv(), BETPRO_ADMIN_TOKEN: token };
  const response = await handleHistoricalBackfillAdmin(request('/api/admin/history/backfill/run', {
    method: 'POST',
    headers: { 'x-admin-token': token, 'content-type': 'application/json' },
    body: JSON.stringify({ competitionId: 'api-football:league:357', leagueId: 357, seasons: [2025] })
  }), env);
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
  }), { BETPRO_ADMIN_TOKEN: token, LIVE_KV: kv() });
  assert.equal(response.status, 404);
});
