// Phase A evidence: the Core's adapter contracts are real, and the
// EXISTING storage implementation already satisfies StorageAdapter
// without any change to it - proving the Core/infrastructure boundary is
// already sound, not just declared on paper.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SqliteKVNamespace } from '../../src/storage/sqlite-kv-namespace.js';
import { withWriteBudget } from '../../src/storage/write-budget-guard.js';
import {
  assertStorageAdapter,
  isStorageAdapter,
  buildProviderRegistryFromEnv,
  nullNotificationAdapter,
  safeNotificationAdapter,
  systemClock,
  fakeClock,
  detectRuntime,
} from '../../src/core/adapters/index.js';

test('SqliteKVNamespace satisfies the StorageAdapter contract unmodified', () => {
  const store = new SqliteKVNamespace(':memory:');
  try {
    assertStorageAdapter(store, 'SqliteKVNamespace');
    assert.equal(isStorageAdapter(store), true);
  } finally {
    store.close();
  }
});

test('withWriteBudget()-wrapped storage still satisfies StorageAdapter', () => {
  const store = new SqliteKVNamespace(':memory:');
  const budgeted = withWriteBudget(store, { maxWritesPerCycle: 10 });
  try {
    assert.equal(isStorageAdapter(budgeted), true);
  } finally {
    store.close();
  }
});

test('an object missing a required method is correctly rejected', () => {
  assert.equal(isStorageAdapter({ get() {}, put() {}, delete() {} }), false);
  assert.throws(() => assertStorageAdapter({ get() {} }, 'incomplete'), /missing method "put"/);
});

test('ProviderRegistry never fabricates configuration - unconfigured providers report providerConfigured:false, not invented status', () => {
  const registry = buildProviderRegistryFromEnv({});
  const providers = registry.list();
  assert.ok(providers.length >= 3);
  for (const provider of providers) {
    if (!provider.providerConfigured) {
      assert.equal(provider.lastSuccessfulRequest, null);
      assert.equal(provider.providerHealthy, false);
    }
  }
});

test('ProviderRegistry reflects real configuration from env, and recordOutcome only updates from real cycle results', () => {
  const registry = buildProviderRegistryFromEnv({ BETPRO_THE_ODDS_API_KEY: 'present' });
  const before = registry.get('the-odds-api');
  assert.equal(before.providerConfigured, true);
  assert.equal(before.lastSuccessfulRequest, null);

  registry.recordOutcome('the-odds-api', { ok: true, at: '2026-01-01T00:00:00.000Z' });
  const after = registry.get('the-odds-api');
  assert.equal(after.lastSuccessfulRequest, '2026-01-01T00:00:00.000Z');
  assert.equal(after.providerHealthy, true);

  registry.recordOutcome('the-odds-api', { ok: false, rateLimited: true });
  const failed = registry.get('the-odds-api');
  assert.equal(failed.providerHealthy, false);
  assert.equal(failed.rateLimited, true);
  // A failure never erases the last real success timestamp.
  assert.equal(failed.lastSuccessfulRequest, '2026-01-01T00:00:00.000Z');
});

test('NotificationAdapter: Telegram/X are optional - a failing adapter never throws out of send()', async () => {
  const nullAdapter = nullNotificationAdapter('telegram');
  const nullResult = await nullAdapter.send({ title: 'x', body: 'y' });
  assert.equal(nullResult.ok, false);
  assert.equal(nullResult.skipped, true);

  const brokenAdapter = safeNotificationAdapter('x-twitter', async () => {
    throw new Error('network down');
  });
  const result = await brokenAdapter.send({ title: 'x', body: 'y' });
  assert.equal(result.ok, false);
  assert.equal(result.skipped, false);
  assert.match(result.reason, /network down/);
});

test('ClockAdapter: fakeClock advances deterministically and resolves pending sleeps', async () => {
  const clock = fakeClock(1000);
  assert.equal(clock.nowMs(), 1000);
  let resolved = false;
  clock.sleep(500).then(() => { resolved = true; });
  clock.advance(499);
  await Promise.resolve();
  assert.equal(resolved, false);
  clock.advance(1);
  await Promise.resolve();
  assert.equal(resolved, true);
});

test('systemClock uses real time', async () => {
  const clock = systemClock();
  const before = clock.nowMs();
  assert.ok(Number.isInteger(before) && before > 0);
  await clock.sleep(5);
  assert.ok(clock.nowMs() >= before);
});

test('RuntimeAdapter correctly detects plain Node (no Cloudflare Worker globals present)', () => {
  const runtime = detectRuntime();
  assert.equal(runtime.name, 'node');
  assert.equal(runtime.isCloudflareWorker, false);
  assert.ok(runtime.nodeVersion);
});
