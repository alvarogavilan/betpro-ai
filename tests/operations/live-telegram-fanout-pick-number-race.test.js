import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureDailyPickNumber } from '../../src/operations/live-telegram-fanout.js';

// 2026-09-16 (real CEO report: "el pick número 4 se ha repetido dos veces en el grupo premium").
// Root cause found by reading the code: this used to be a plain get-current-counter -> increment
// -> put with no compare-and-swap (Cloudflare KV has none), called from three independent cron
// paths that this codebase already documents can overlap. Two concurrent calls could each read the
// same counter and each mint the same "next" number for two DIFFERENT recordIds -- each send was
// still correctly deduplicated per recordId (so both really got delivered), but both displayed the
// same "PICK #4 DEL DÍA", indistinguishable from a real duplicate. This locks in the fix: claiming
// the number with a reverse ticket key and reading it back detects a genuine simultaneous winner
// and retries the next number instead of silently handing out a shared one.

function memoryKv(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, value) { map.set(key, String(value)); },
    async list() { return { keys: [] }; },
    _map: map
  };
}

test('two concurrent calls for two different records never receive the same pick number', async () => {
  const kv = memoryKv();
  const env = { LIVE_KV: kv };
  const day = '2026-09-16';
  await kv.put(`betpro:picks:daily-counter:${day}`, '3'); // simulates bootstrap already having run
  const at = Date.parse(`${day}T12:00:00.000Z`);
  const [numberA, numberB] = await Promise.all([
    ensureDailyPickNumber(env, { recordId: 'rec-a' }, at),
    ensureDailyPickNumber(env, { recordId: 'rec-b' }, at)
  ]);
  assert.notEqual(numberA, numberB, 'two different records must never both be assigned "PICK #4"');
  assert.deepEqual(new Set([numberA, numberB]), new Set([4, 5]));
});

test('a real collision on the ticket key (another record already claimed that number) is detected and retried, not silently accepted', async () => {
  const day = '2026-09-16', at = Date.parse(`${day}T12:00:00.000Z`);
  const kv = memoryKv({
    [`betpro:picks:daily-counter:${day}`]: '3',
    [`betpro:picks:daily-ticket:${day}:4`]: 'rec-already-won-4' // another path already claimed #4
  });
  const env = { LIVE_KV: kv };
  const assigned = await ensureDailyPickNumber(env, { recordId: 'rec-c' }, at);
  assert.equal(assigned, 5, 'must skip the already-claimed number 4 and take the next free one');
});

test('calling it twice for the same record returns the same number both times (idempotent)', async () => {
  const kv = memoryKv();
  const env = { LIVE_KV: kv };
  const day = '2026-09-16', at = Date.parse(`${day}T12:00:00.000Z`);
  const first = await ensureDailyPickNumber(env, { recordId: 'rec-same' }, at);
  const second = await ensureDailyPickNumber(env, { recordId: 'rec-same' }, at);
  assert.equal(first, second);
});

test('a record that already carries a real pickNumber is trusted as-is, no new claim attempted', async () => {
  const kv = memoryKv();
  const env = { LIVE_KV: kv };
  const result = await ensureDailyPickNumber(env, { recordId: 'rec-x', pickNumber: 7 }, Date.now());
  assert.equal(result, 7);
  assert.equal(kv._map.size, 0, 'no KV writes should happen when the number is already known');
});
