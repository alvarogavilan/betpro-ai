const test = require('node:test');
const assert = require('node:assert/strict');
const { createApiFootballBackpressure } = require('../../src/intelligence/api-football-backpressure');

// 2026-09-15 (real production evidence: private-football-warehouse-backfill.js's coverage audit
// showed 8019 of 10414 requests failing, overwhelmingly in the 'detail' lane, with lastFailure
// "Cannot perform I/O on behalf of a different request... (I/O type: SpanParent)"). state.queue
// is a module-level singleton promise chain that persists across warm-isolate Cloudflare Workers
// invocations (by design, so concurrent same-tick calls get paced against each other) -- but a
// scheduled() cron fires roughly once a minute, and if the previous invocation's chained pacing
// wait never settles (its request context torn down mid-wait), the NEXT invocation's real network
// call used to get chained as a .then() on that dead promise -- exactly the observed error. This
// simulates that scenario with a fake clock: a first call's fetchImpl never resolves (standing in
// for an orphaned prior-invocation request), then once more time than any plausible same-tick
// pacing chain has passed, a second call must still complete on its own, never hanging on the
// first's dead chain.

function headers(values = {}) {
  const normalized = new Map(Object.entries(values).map(([key, value]) => [key.toLowerCase(), String(value)]));
  return { get(name) { return normalized.get(String(name).toLowerCase()) ?? null; } };
}
function response({ status = 200, remaining = 9, limit = 10, payload = { response: [] } } = {}) {
  return { ok: status >= 200 && status < 300, status, headers: headers({ 'x-ratelimit-limit': limit, 'x-ratelimit-remaining': remaining }), async json() { return payload; } };
}
function fakeClock(start = 1000) {
  let current = start;
  return {
    now: () => current,
    advance(ms) { current += ms; },
    async sleep(ms) { current += ms; }
  };
}

test('a real network call never chains onto a permanently-pending prior call once the queue is stale (simulated cross-invocation orphan)', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  // First call's fetchImpl never resolves -- standing in for a previous invocation's request
  // whose I/O context was torn down mid-flight, leaving state.queue's chain dangling forever.
  limiter.requestRows({ url: 'https://api.test/orphaned', fetchImpl: () => new Promise(() => {}) }).catch(() => {});
  // Let the first call's own microtask chain actually reach queuedRequest() and stamp its
  // "queue touched" timestamp at the current (pre-advance) clock value, so the staleness window
  // below is measured from when that call really entered the queue -- not from an artifact of
  // both calls' synchronous setup racing ahead of the first call's own awaits.
  await new Promise(resolve => setImmediate(resolve));
  // Simulate roughly a minute passing between cron ticks -- well past QUEUE_STALE_MS, but with
  // no real sleep() calls made (a genuinely dead chain never advances the clock on its own).
  clock.advance(56 * 1000);
  const secondCalls = [];
  const result = await Promise.race([
    limiter.requestRows({ url: 'https://api.test/next-tick', fetchImpl: async url => { secondCalls.push(url); return response({}); } }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('TIMED_OUT_WAITING_ON_STALE_QUEUE')), 2000))
  ]);
  assert.deepEqual(secondCalls, ['https://api.test/next-tick']);
  assert.deepEqual(result, []);
});
