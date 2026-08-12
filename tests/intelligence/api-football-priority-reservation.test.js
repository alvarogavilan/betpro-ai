const test = require('node:test');
const assert = require('node:assert/strict');
const { reserveCriticalWindow, criticalWindowActive, RESERVATION_KEY, PREMATCH_COMPLETION_KEY, DEFAULT_RESERVATION_TTL_MS } = require('../../src/intelligence/api-football-priority-reservation');

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
}

test('reserving a critical window makes it active until it expires', async () => {
  const env = { LIVE_KV: new MemoryKV() };
  const now = Date.parse('2026-08-04T18:00:00.000Z');
  const reservation = await reserveCriticalWindow(env, now, 10_000);
  assert.equal(reservation.reserved, true);
  assert.equal(await criticalWindowActive(env, now), true);
  assert.equal(await criticalWindowActive(env, now + 5_000), true);
  assert.equal(await criticalWindowActive(env, now + 10_001), false);
});

test('the same governed cycle releases priority once its PREMATCH pipeline completes successfully', async () => {
  const kv = new MemoryKV();
  const env = { LIVE_KV: kv };
  const reservedAt = Date.parse('2026-08-13T00:00:00.000Z');
  await reserveCriticalWindow(env, reservedAt, 240_000);
  await kv.put(PREMATCH_COMPLETION_KEY, JSON.stringify({
    ok: true,
    fetchedAt: new Date(reservedAt).toISOString(),
    startedAt: new Date(reservedAt).toISOString(),
    completedAt: new Date(reservedAt + 52_000).toISOString()
  }));
  assert.equal(await criticalWindowActive(env, reservedAt + 52_001), false);
});

test('a completed failed PREMATCH also releases priority because its provider work is over', async () => {
  const kv = new MemoryKV();
  const env = { LIVE_KV: kv };
  const reservedAt = Date.parse('2026-08-13T00:00:00.000Z');
  await reserveCriticalWindow(env, reservedAt, 240_000);
  await kv.put(PREMATCH_COMPLETION_KEY, JSON.stringify({
    ok: false,
    startedAt: new Date(reservedAt).toISOString(),
    completedAt: new Date(reservedAt + 20_000).toISOString()
  }));
  assert.equal(await criticalWindowActive(env, reservedAt + 20_001), false);
});

test('an older PREMATCH completion cannot release a newer concurrent reservation', async () => {
  const kv = new MemoryKV();
  const env = { LIVE_KV: kv };
  const oldStart = Date.parse('2026-08-13T00:00:00.000Z');
  const newerReservation = oldStart + 60_000;
  await kv.put(PREMATCH_COMPLETION_KEY, JSON.stringify({
    ok: true,
    startedAt: new Date(oldStart).toISOString(),
    completedAt: new Date(oldStart + 90_000).toISOString()
  }));
  await reserveCriticalWindow(env, newerReservation, 240_000);
  assert.equal(await criticalWindowActive(env, newerReservation + 31_000), true);
});

test('an incomplete PREMATCH record never releases the reservation', async () => {
  const kv = new MemoryKV();
  const env = { LIVE_KV: kv };
  const now = Date.parse('2026-08-13T00:00:00.000Z');
  await reserveCriticalWindow(env, now, 240_000);
  await kv.put(PREMATCH_COMPLETION_KEY, JSON.stringify({ ok: true, startedAt: new Date(now).toISOString(), completedAt: null }));
  assert.equal(await criticalWindowActive(env, now + 10_000), true);
});

test('no reservation means the window is never active', async () => {
  const env = { LIVE_KV: new MemoryKV() };
  assert.equal(await criticalWindowActive(env, Date.now()), false);
});

test('missing KV binding fails closed to reserved:false and active:false rather than throwing', async () => {
  const env = {};
  const reservation = await reserveCriticalWindow(env, Date.now());
  assert.equal(reservation.reserved, false);
  assert.equal(await criticalWindowActive(env, Date.now()), false);
});

test('a corrupted KV entry is treated as no active reservation, not an error', async () => {
  const kv = new MemoryKV();
  await kv.put(RESERVATION_KEY, 'not-json');
  const env = { LIVE_KV: kv };
  assert.equal(await criticalWindowActive(env, Date.now()), false);
});

test('the default reservation TTL covers the worst-case real scan duration observed this session (~3 minutes)', () => {
  assert.ok(DEFAULT_RESERVATION_TTL_MS >= 180_000);
});
