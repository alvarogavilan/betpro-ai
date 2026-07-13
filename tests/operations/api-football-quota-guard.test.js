import test from 'node:test';
import assert from 'node:assert/strict';
import {
  historicalQuotaPolicy,
  historicalQuotaStatus,
  claimHistoricalApiRequest
} from '../../src/operations/api-football-quota-guard.js';

function kv(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    async get(key) { return data.get(key) ?? null; },
    async put(key, value) { data.set(key, value); },
    data
  };
}

function day() { return new Date().toISOString().slice(0, 10); }

function env(overrides = {}) {
  return {
    LIVE_KV: kv(),
    BETPRO_API_FOOTBALL_DAILY_LIMIT: '1000',
    BETPRO_API_FOOTBALL_RESERVED_FOR_OPERATIONS: '900',
    BETPRO_HISTORY_DAILY_REQUEST_BUDGET: '20',
    ...overrides
  };
}

test('historical quota is disabled by default', () => {
  const policy = historicalQuotaPolicy({ BETPRO_API_FOOTBALL_DAILY_LIMIT: '1000' });
  assert.equal(policy.enabled, false);
  assert.equal(policy.historyDailyBudget, 0);
});

test('history cannot consume the operational reserve', async () => {
  const store = kv({ [`quota:${day()}`]: '100' });
  const status = await historicalQuotaStatus(env({ LIVE_KV: store }));
  assert.equal(status.availableForHistory, 0);
  assert.equal(status.reason, 'OPERATIONAL_QUOTA_RESERVE_PROTECTED');
});

test('history stops at its own daily budget', async () => {
  const store = kv({ [`quota:history:${day()}`]: '20' });
  const status = await historicalQuotaStatus(env({ LIVE_KV: store }));
  assert.equal(status.availableForHistory, 0);
  assert.equal(status.reason, 'HISTORICAL_DAILY_BUDGET_EXHAUSTED');
});

test('claim increments shared and historical counters', async () => {
  const store = kv();
  const result = await claimHistoricalApiRequest(env({ LIVE_KV: store }));
  assert.equal(result.claimed, 1);
  assert.equal(store.data.get(`quota:${day()}`), '1');
  assert.equal(store.data.get(`quota:history:${day()}`), '1');
});
