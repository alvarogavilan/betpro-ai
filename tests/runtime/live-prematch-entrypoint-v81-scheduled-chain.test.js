import test from 'node:test';
import assert from 'node:assert/strict';
import entrypoint from '../../src/runtime/live-prematch-entrypoint-v81.js';

// 2026-09-15 (real CEO report: "cuando pongas ese resumen los picks del día siguiente que
// empiecen después; ya has enviado picks para hoy"). The daily-pick-digest cron hook used to run
// LAST in this file's scheduled() chain, strictly after the entire downstream live/prematch
// pick-generation chain (`base`) for the same tick -- so on the one tick per day that actually
// rolls the Madrid date over, a brand-new day's first pick could reach the channel before the
// previous day's closing digest. scheduled() is now `async` and awaits the digest check first.
// This locks in that the chain still resolves cleanly end to end with a bare environment and
// still registers its background work via ctx.waitUntil the same way every other versioned
// entrypoint in this file's lineage does.

function memoryKv() {
  const values = new Map();
  return {
    async get(key) { return values.has(key) ? values.get(key) : null; },
    async put(key, value) { values.set(key, value); },
    async list({ prefix, limit } = {}) { return { keys: [...values.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })) }; }
  };
}

test('scheduled() resolves cleanly end to end with a bare environment, digest step included', async () => {
  const env = { LIVE_KV: memoryKv() };
  await assert.doesNotReject(async () => {
    await entrypoint.scheduled({}, env, {});
  });
});

test('scheduled() still registers its background work via ctx.waitUntil (the real Cloudflare Workers calling convention)', async () => {
  const env = { LIVE_KV: memoryKv() };
  const waited = [];
  await entrypoint.scheduled({}, env, { waitUntil: promise => waited.push(promise) });
  assert.ok(waited.length >= 1, 'at least one background task must be registered via ctx.waitUntil');
  await assert.doesNotReject(() => Promise.all(waited));
});

test('the daily digest check runs even when disabled, without blocking or throwing (cheap no-op path)', async () => {
  const env = { LIVE_KV: memoryKv() }; // BETPRO_DAILY_DIGEST_ENABLED absent -> disabled
  const result = await entrypoint.fetch(new Request('https://example.test/api/operations/daily-digest/force', { method: 'GET' }), env, {});
  const body = await result.json();
  assert.equal(body.skipped, true);
  assert.equal(body.reason, 'DAILY_DIGEST_DISABLED');
});

// 2026-09-15 (real CEO report: a table-tennis pick showed a Totals line that did not match the
// real Bet365 line, and diagnosing it required reconstructing the raw mirror snapshot from memory
// since nothing exposed it directly). This admin route lets any future report be checked against
// the real, persisted raw mirror event in seconds.
test('the rapid-sports mirror admin routes require the admin token', async () => {
  const env = { LIVE_KV: memoryKv(), BETPRO_ADMIN_TOKEN: 'secret' };
  const unauthorized = await entrypoint.fetch(new Request('https://example.test/api/admin/rapid-sports-mirror/event?sport=table-tennis&eventId=1'), env, {});
  assert.equal(unauthorized.status, 401);
  const unauthorizedIndex = await entrypoint.fetch(new Request('https://example.test/api/admin/rapid-sports-mirror/index?sport=table-tennis'), env, {});
  assert.equal(unauthorizedIndex.status, 401);
});

test('the rapid-sports mirror event admin route returns the real persisted snapshot for a known sport/eventId', async () => {
  const kv = memoryKv();
  await kv.put('operations:bet365-multisport-raw-mirror:v1:table-tennis:event:74686330', JSON.stringify({ sport: 'table-tennis', eventId: '74686330', markets: [] }));
  const env = { LIVE_KV: kv, BETPRO_ADMIN_TOKEN: 'secret' };
  const response = await entrypoint.fetch(new Request('https://example.test/api/admin/rapid-sports-mirror/event?sport=table-tennis&eventId=74686330', { headers: { 'x-admin-token': 'secret' } }), env, {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.event.eventId, '74686330');
});

test('the rapid-sports mirror event admin route 404s for an event that was never mirrored', async () => {
  const env = { LIVE_KV: memoryKv(), BETPRO_ADMIN_TOKEN: 'secret' };
  const response = await entrypoint.fetch(new Request('https://example.test/api/admin/rapid-sports-mirror/event?sport=table-tennis&eventId=missing', { headers: { 'x-admin-token': 'secret' } }), env, {});
  assert.equal(response.status, 404);
});
