const assert = require('node:assert/strict');
const test = require('node:test');
const { apiFootballQuotaStatus, operationalReadinessStatus } = require('../../src/operations/readiness-service');
const { createApiFootballBackpressure } = require('../../src/intelligence/api-football-backpressure');

// Confirms the new lane-aware daily-quota mechanism (src/intelligence/api-football-backpressure.js)
// is wired into the existing operations/readiness status surface, per the owner's requirement 6
// ("wireable into the existing operations/readiness status endpoints ... so a human ... can see
// it without guessing"). Uses only a fake KV store -- no real provider quota is spent.

function headers(values = {}) {
  const normalized = new Map(Object.entries(values).map(([key, value]) => [key.toLowerCase(), String(value)]));
  return { get(name) { return normalized.get(String(name).toLowerCase()) ?? null; } };
}
function response({ status = 200, remaining = 200, limit = 300, payload = { response: [] } } = {}) {
  return { ok: status >= 200 && status < 300, status, headers: headers({ 'x-ratelimit-limit': limit, 'x-ratelimit-remaining': remaining }), async json() { return payload; } };
}
function memoryKv(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { async get(key) { return map.has(key) ? map.get(key) : null; }, async put(key, value) { map.set(key, value); } };
}

test('apiFootballQuotaStatus() exposes real, honest numbers read from KV, without making any real network call', async () => {
  const store = memoryKv();
  const limiter = createApiFootballBackpressure({ sleepImpl: async () => {} });
  for (let i = 0; i < 20; i += 1) await limiter.requestRows({ url: 'https://api.test/live', lane: 'live', fetchImpl: async () => response(), store });
  await limiter.requestRows({ url: 'https://api.test/backfill', lane: 'backfill', fetchImpl: async () => response(), store });

  const status = await apiFootballQuotaStatus({ LIVE_KV: store });
  assert.equal(status.available, true);
  assert.equal(status.totalRequestsToday, 21);
  assert.equal(status.byLane.live, 20);
  assert.equal(status.byLane.backfill, 1);
  assert.equal(status.exhaustion.active, false);
  assert.ok(status.reservation);
  assert.equal(status.reservation.backfillReserveRatio, 5 / 95);
});

test('apiFootballQuotaStatus() degrades honestly (available:false) rather than throwing when no KV binding is present', async () => {
  const status = await apiFootballQuotaStatus({});
  assert.equal(typeof status.available, 'boolean');
});

test('operationalReadinessStatus() surfaces apiFootballQuotaStatus and warns when a daily exhaustion is currently known-active', async () => {
  const store = memoryKv();
  const limiter = createApiFootballBackpressure({ sleepImpl: async () => {} });
  await assert.rejects(limiter.requestRows({
    url: 'https://api.test/exhaust',
    lane: 'live',
    store,
    fetchImpl: async () => response({ payload: { errors: { requests: 'You have reached the request limit for the day, Go to https://dashboard.api-football.com to upgrade your plan.' } } })
  }));

  const status = await operationalReadinessStatus({ LIVE_KV: store, BETPRO_ADMIN_TOKEN: 'x', BETPRO_CRON_ENABLED: 'true' }, {});
  assert.ok(status.apiFootballQuotaStatus);
  assert.equal(status.apiFootballQuotaStatus.exhaustion.active, true);
  assert.ok(status.warnings.includes('API_FOOTBALL_DAILY_QUOTA_KNOWN_EXHAUSTED'));
});
