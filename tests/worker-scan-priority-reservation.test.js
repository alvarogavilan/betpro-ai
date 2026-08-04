const test = require('node:test');
const assert = require('node:assert/strict');
const { reserveCriticalWindow, RESERVATION_KEY } = require('../src/intelligence/api-football-priority-reservation');

class MemoryKV {
  constructor(){ this.map = new Map(); }
  async get(key, options){ const raw = this.map.get(key) ?? null; return options?.type === 'json' && raw ? JSON.parse(raw) : raw; }
  async put(key, value){ this.map.set(key, value); }
  async delete(key){ this.map.delete(key); }
}

async function loadScanAndCacheMatches(){ return (await import('../worker.js')).scanAndCacheMatches; }

function envWithKv(kv, extra = {}) { return { API_SPORTS_KEY: 'fake-key', LIVE_KV: kv, ...extra }; }

// Issue #837 follow-through: worker.js's legacy scanAndCacheMatches() cron cycle shares the same
// real API-Football account/quota as the governed PREMATCH/third-bookmaker path, but ran
// unconditionally on every cron tick with no awareness of the PR #844 priority reservation.
// Real evidence (clean, cron-clear scans still hitting MINUTE_RATE_LIMITED after every other known
// consumer was fixed) pointed to this as the dominant remaining real consumer.

test('an active PREMATCH reservation defers the automatic cron cycle with zero real API-Football calls', async () => {
  const scanAndCacheMatches = await loadScanAndCacheMatches();
  const kv = new MemoryKV();
  await reserveCriticalWindow({ LIVE_KV: kv }, Date.now());
  const originalFetch = global.fetch;
  global.fetch = () => { throw new Error('scanAndCacheMatches must make zero real calls while a PREMATCH reservation is active'); };
  try {
    const debug = await scanAndCacheMatches(envWithKv(kv));
    assert.equal(debug.deferredReason, 'PREMATCH_PRIORITY_RESERVATION');
    assert.equal(debug.totalLive, 0);
    assert.equal(debug.scanned, 0);
  } finally { global.fetch = originalFetch; }
});

test('an active reservation records the defer reason in lastScanDebug for observability', async () => {
  const scanAndCacheMatches = await loadScanAndCacheMatches();
  const kv = new MemoryKV();
  await reserveCriticalWindow({ LIVE_KV: kv }, Date.now());
  const originalFetch = global.fetch;
  global.fetch = () => { throw new Error('must not call fetch'); };
  try {
    await scanAndCacheMatches(envWithKv(kv));
    const persisted = JSON.parse(await kv.get('lastScanDebug'));
    assert.equal(persisted.deferredReason, 'PREMATCH_PRIORITY_RESERVATION');
  } finally { global.fetch = originalFetch; }
});

test('an active reservation never defers an express (manual, user-requested) scan', async () => {
  const scanAndCacheMatches = await loadScanAndCacheMatches();
  const kv = new MemoryKV();
  await reserveCriticalWindow({ LIVE_KV: kv }, Date.now());
  const originalFetch = global.fetch;
  let fetchCalled = false;
  global.fetch = async () => { fetchCalled = true; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [] }) }; };
  try {
    const debug = await scanAndCacheMatches(envWithKv(kv), { express: true });
    assert.equal(debug.deferredReason, undefined);
    assert.equal(fetchCalled, true, 'express scans must always reach the real provider call, reservation or not');
  } finally { global.fetch = originalFetch; }
});

test('no reservation present leaves the automatic cron cycle behavior exactly as before', async () => {
  const scanAndCacheMatches = await loadScanAndCacheMatches();
  const kv = new MemoryKV();
  const originalFetch = global.fetch;
  let fetchCalled = false;
  global.fetch = async () => { fetchCalled = true; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [] }) }; };
  try {
    const debug = await scanAndCacheMatches(envWithKv(kv));
    assert.equal(debug.deferredReason, undefined);
    assert.equal(fetchCalled, true, 'with no reservation, the cron cycle must reach the real provider exactly as before this change');
  } finally { global.fetch = originalFetch; }
});

test('an expired reservation no longer defers the cron cycle', async () => {
  const scanAndCacheMatches = await loadScanAndCacheMatches();
  const kv = new MemoryKV();
  await reserveCriticalWindow({ LIVE_KV: kv }, Date.now() - 10 * 60 * 1000, 60_000); // reserved 10 min ago, 60s TTL -- long expired
  const originalFetch = global.fetch;
  let fetchCalled = false;
  global.fetch = async () => { fetchCalled = true; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [] }) }; };
  try {
    const debug = await scanAndCacheMatches(envWithKv(kv));
    assert.equal(debug.deferredReason, undefined);
    assert.equal(fetchCalled, true);
  } finally { global.fetch = originalFetch; }
});

test('missing LIVE_KV fails closed to normal (undeferred) behavior rather than throwing', async () => {
  const scanAndCacheMatches = await loadScanAndCacheMatches();
  const originalFetch = global.fetch;
  let fetchCalled = false;
  global.fetch = async () => { fetchCalled = true; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [] }) }; };
  try {
    const debug = await scanAndCacheMatches({ API_SPORTS_KEY: 'fake-key' });
    assert.equal(debug.deferredReason, undefined);
    assert.equal(fetchCalled, true);
  } finally { global.fetch = originalFetch; }
});

test('a corrupted reservation entry fails closed to normal (undeferred) behavior rather than throwing', async () => {
  const scanAndCacheMatches = await loadScanAndCacheMatches();
  const kv = new MemoryKV();
  await kv.put(RESERVATION_KEY, 'not-json');
  const originalFetch = global.fetch;
  let fetchCalled = false;
  global.fetch = async () => { fetchCalled = true; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ response: [] }) }; };
  try {
    const debug = await scanAndCacheMatches(envWithKv(kv));
    assert.equal(debug.deferredReason, undefined);
    assert.equal(fetchCalled, true);
  } finally { global.fetch = originalFetch; }
});
