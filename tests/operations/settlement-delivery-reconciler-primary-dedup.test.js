import test from 'node:test';
import assert from 'node:assert/strict';
import { records, runSettlementDeliveryReconciler } from '../../src/operations/settlement-delivery-reconciler.js';

// 2026-09-15 (real CEO report: "aún no ha llegado el veredicto de los picks de tenis de mesa
// solo uno y repetido"). This reconciler and automatic-shadow-settlement.js's own
// publishSettlementToTelegram()/publishSettlementToX() are two entirely independent delivery
// paths for the same settled record, each with its own separate idempotency key -- neither knows
// about the other, so a record the primary path already announced would get announced again here.

function memoryKv(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, value) { map.set(key, value); },
    async list({ prefix, limit } = {}) {
      return { keys: [...map.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })) };
    },
    _map: map
  };
}

function settledRecord(overrides = {}) {
  return {
    recordId: 'tt-1',
    pickNumber: 4,
    odds: 2.0,
    publication: { homeTeam: 'Grmela, Tomas', awayTeam: 'Krenek, Tomas', market: 'Totals', selection: 'Under 79.5', line: 79.5 },
    settlement: { settled: true, outcome: 'LOST', score: { home: 2, away: 3 }, reason: 'x', publication: { telegram: { completed: false }, x: { completed: false } } },
    ...overrides
  };
}

test('records() excludes a record whose primary delivery (telegram AND x) already completed', async () => {
  const kv = memoryKv({
    'betpro:shadow:picks:tt-1': JSON.stringify(settledRecord({
      settlement: { settled: true, outcome: 'LOST', publication: { telegram: { completed: true }, x: { completed: true } } }
    }))
  });
  const rows = await records({ LIVE_KV: kv });
  assert.equal(rows.length, 0);
});

test('records() still includes a record whose primary delivery is only partially complete', async () => {
  const kv = memoryKv({
    'betpro:shadow:picks:tt-1': JSON.stringify(settledRecord({
      settlement: { settled: true, outcome: 'LOST', publication: { telegram: { completed: true }, x: { completed: false } } }
    }))
  });
  const rows = await records({ LIVE_KV: kv });
  assert.equal(rows.length, 1);
});

test('runSettlementDeliveryReconciler never re-announces a channel the primary path already delivered, closing the real duplicate-verdict bug', async () => {
  const kv = memoryKv({
    'betpro:shadow:picks:tt-1': JSON.stringify(settledRecord({
      settlement: { settled: true, outcome: 'LOST', publication: { telegram: { completed: true }, x: { completed: false } } }
    }))
  });
  const env = { LIVE_KV: kv };
  const report = await runSettlementDeliveryReconciler(env, { limit: 10 });
  const entry = report.results.find(r => r.recordId === 'tt-1');
  assert.equal(entry.telegram.skipped, true);
  assert.equal(entry.telegram.reason, 'PRIMARY_SETTLEMENT_DELIVERY_ALREADY_COMPLETE');
  // Telegram was never actually attempted -- no send key was ever written for it.
  assert.equal(await kv.get('betpro:final-result:telegram:premium:tt-1'), null);
});
