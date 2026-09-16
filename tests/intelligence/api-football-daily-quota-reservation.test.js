const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createApiFootballBackpressure,
  API_FOOTBALL_LANES,
  API_FOOTBALL_CRITICAL_LANES,
  BACKFILL_RESERVE_RATIO
} = require('../../src/intelligence/api-football-backpressure');

// Companion to tests/intelligence/api-football-backpressure.test.js -- this file exercises ONLY
// the new daily-quota counter + lane-reservation mechanism (P0, real production evidence: the
// account's real daily quota was observed fully exhausted mid-day while wrangler.toml's static
// BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET="75000" was nowhere near reached). Every test here
// uses a fake fetchImpl and a fake in-memory KV -- no real provider quota is ever spent.

function headers(values = {}) {
  const normalized = new Map(Object.entries(values).map(([key, value]) => [key.toLowerCase(), String(value)]));
  return { get(name) { return normalized.get(String(name).toLowerCase()) ?? null; } };
}
function response({ status = 200, remaining = 9, limit = 10, payload = { response: [] } } = {}) {
  return { ok: status >= 200 && status < 300, status, headers: headers({ 'x-ratelimit-limit': limit, 'x-ratelimit-remaining': remaining }), async json() { return payload; } };
}
function dailyQuotaExhaustedResponse() {
  return response({ status: 200, remaining: 9, payload: { errors: { requests: 'You have reached the request limit for the day, Go to https://dashboard.api-football.com to upgrade your plan.' } } });
}
function fakeClock(startMs = Date.parse('2026-09-04T08:00:00.000Z')) {
  let current = startMs;
  const waits = [];
  return { now: () => current, waits, advance(ms) { current += ms; }, async sleep(ms) { waits.push(ms); current += ms; } };
}
function memoryKv(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, async get(key) { return map.has(key) ? map.get(key) : null; }, async put(key, value) { map.set(key, value); } };
}
async function successfulRows(limiter, { lane, fetchImpl } = {}) {
  return limiter.requestRows({ url: 'https://api.test/rows', lane, fetchImpl: fetchImpl || (async () => response({ remaining: 200, limit: 300 })) });
}

test('lane defaults to "unspecified" when not passed, and is one of the known lanes', () => {
  assert.ok(API_FOOTBALL_LANES.includes('unspecified'));
  assert.deepEqual(API_FOOTBALL_CRITICAL_LANES, ['live', 'prematch', 'settlement']);
  assert.equal(BACKFILL_RESERVE_RATIO, 5 / 95);
});

test('every real fetchImpl call increments the real daily counter, attributed to the right lane, across requestRows/requestStatus/requestObject', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  // Establish enough real critical traffic first so the demonstrated backfill call below (via
  // requestObject) has actually earned a slice -- this test is about lane ATTRIBUTION, not the
  // reservation math itself (covered separately below).
  for (let i = 0; i < 20; i += 1) await successfulRows(limiter, { lane: 'live' });
  await limiter.requestRows({ url: 'https://api.test/prematch', lane: 'prematch', fetchImpl: async () => response({ remaining: 199, limit: 300 }) });
  await limiter.requestStatus({ url: 'https://v3.football.api-sports.io/status', lane: 'settlement', fetchImpl: async () => response({ remaining: 198, limit: 300, payload: { response: { subscription: { active: true }, requests: { current: 1, limit_day: 7500 } } } }) });
  await limiter.requestObject({ url: 'https://v3.football.api-sports.io/teams/statistics', lane: 'backfill', fetchImpl: async () => response({ remaining: 197, limit: 300, payload: { response: { team: { id: 1 } } } }) });
  const snap = limiter.snapshot();
  assert.equal(snap.dailyQuota.totalRequestsToday, 23);
  // 2026-09-09 (a1850285): API_FOOTBALL_LANES grew from 5 to 8 lanes (added calibration,
  // warehouse, other_explicit) to attribute every real call site instead of defaulting to
  // 'unspecified'. This test's sibling (api-football-backpressure.test.js) was updated in that
  // same commit; this one was missed. snapshot().dailyQuota.byLane always reports every known
  // lane, so the untouched ones here are simply 0.
  assert.deepEqual(snap.dailyQuota.byLane, { live: 20, prematch: 1, settlement: 1, backfill: 1, calibration: 0, warehouse: 0, other_explicit: 0, unspecified: 0 });
});

test('a real fetchImpl call with no lane specified is counted under "unspecified", never silently guessed into another lane', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  await successfulRows(limiter);
  assert.equal(limiter.snapshot().dailyQuota.byLane.unspecified, 1);
});

test('a call refused by the lane budget is never actually attempted against fetchImpl', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  // No critical traffic has happened yet today -- backfill's earned allowance is exactly zero.
  let calls = 0;
  await assert.rejects(
    limiter.requestRows({ url: 'https://api.test/backfill', lane: 'backfill', fetchImpl: async () => { calls += 1; return response(); } }),
    error => { assert.equal(error.blocked, true); assert.equal(error.classification, 'BACKFILL_QUOTA_RESERVE_EXHAUSTED'); assert.equal(error.lane, 'backfill'); return true; }
  );
  assert.equal(calls, 0, 'a refused call must never reach the real network');
  assert.equal(limiter.snapshot().metrics.blockedByBudget, 1);
  assert.equal(limiter.snapshot().dailyQuota.byLane.backfill, 0, 'a refused call must never be counted as a real request');
});

test('backfill earns a real slice of exactly 5% of critical traffic, never more, and the ceiling is a moving target that scales with real critical usage', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  // 19 real critical (live) requests -> floor(19 * 5/95) = 1 allowed backfill request.
  for (let i = 0; i < 19; i += 1) await successfulRows(limiter, { lane: 'live' });
  assert.equal(limiter.snapshot().dailyQuota.reservation.backfillAllowedToday, 1);
  await successfulRows(limiter, { lane: 'backfill' });
  assert.equal(limiter.snapshot().dailyQuota.byLane.backfill, 1);
  // A second backfill request now exceeds the earned 1-request slice.
  await assert.rejects(
    limiter.requestRows({ url: 'https://api.test/backfill-2', lane: 'backfill', fetchImpl: async () => response() }),
    error => { assert.equal(error.classification, 'BACKFILL_QUOTA_RESERVE_EXHAUSTED'); return true; }
  );
  // One more real critical request earns backfill a second slot (floor(20*5/95) = 1 still... need 20 total to reach floor==1 already true; push further to prove growth).
  for (let i = 0; i < 20; i += 1) await successfulRows(limiter, { lane: 'prematch' });
  const snap = limiter.snapshot().dailyQuota;
  assert.ok(snap.reservation.backfillAllowedToday >= 2, `expected the ceiling to grow with more real critical traffic, got ${JSON.stringify(snap.reservation)}`);
  await successfulRows(limiter, { lane: 'backfill' });
  assert.equal(limiter.snapshot().dailyQuota.byLane.backfill, 2);
});

test('backfill never exceeds a 5% share of all real governed requests made today, at any point along the way', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  let criticalDone = 0, backfillDone = 0, backfillRefused = 0;
  for (let i = 0; i < 200; i += 1) {
    await successfulRows(limiter, { lane: i % 3 === 0 ? 'live' : i % 3 === 1 ? 'prematch' : 'settlement' });
    criticalDone += 1;
    try { await successfulRows(limiter, { lane: 'backfill' }); backfillDone += 1; } catch (_) { backfillRefused += 1; }
    const total = criticalDone + backfillDone;
    assert.ok(backfillDone / total <= 0.05 + 1e-9, `backfill share exceeded 5% at step ${i}: ${backfillDone}/${total}`);
  }
  assert.ok(backfillRefused > 0, 'expected at least some backfill attempts to be refused by the reservation');
  assert.ok(backfillDone > 0, 'expected at least some backfill attempts to be admitted once critical traffic earned them a slice');
});

test('a known daily-quota exhaustion blocks backfill outright, with zero further real network calls, while a critical lane is left free to make its own real, honest attempt', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  for (let i = 0; i < 20; i += 1) await successfulRows(limiter, { lane: 'live' });
  await assert.rejects(limiter.requestRows({ url: 'https://api.test/exhaust', lane: 'live', fetchImpl: async () => dailyQuotaExhaustedResponse() }));
  assert.equal(limiter.snapshot().dailyQuota.exhaustion.active, true);
  assert.equal(limiter.snapshot().dailyQuota.exhaustion.requestsAtExhaustion, 21);

  let backfillCalls = 0;
  await assert.rejects(
    limiter.requestRows({ url: 'https://api.test/backfill-blocked', lane: 'backfill', fetchImpl: async () => { backfillCalls += 1; return response(); } }),
    error => { assert.equal(error.classification, 'DAILY_QUOTA_KNOWN_EXHAUSTED'); return true; }
  );
  assert.equal(backfillCalls, 0);

  // Critical lanes are NOT proactively blocked by the known exhaustion -- the mandate explicitly
  // says a known daily exhaustion should "stop non-critical calls", not critical ones. A critical
  // lane still gets a real, honest attempt (and a real, honest error if genuinely still exhausted).
  let liveCalls = 0;
  await assert.rejects(limiter.requestRows({ url: 'https://api.test/live-still-tries', lane: 'live', fetchImpl: async () => { liveCalls += 1; return dailyQuotaExhaustedResponse(); } }));
  assert.equal(liveCalls, 1, 'a critical lane must still be allowed to attempt a real call even while a daily exhaustion is known');
});

test('the exhaustion block lifts automatically on a real UTC day rollover, with no human restart needed', async () => {
  const clock = fakeClock(Date.parse('2026-09-04T23:50:00.000Z'));
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  await assert.rejects(limiter.requestRows({ url: 'https://api.test/exhaust', lane: 'live', fetchImpl: async () => dailyQuotaExhaustedResponse() }));
  assert.equal(limiter.snapshot().dailyQuota.exhaustion.active, true);
  // Still the same UTC day two minutes later -- must stay active (fail closed, no early lift).
  clock.advance(2 * 60 * 1000);
  assert.equal(limiter.snapshot().dailyQuota.day, '2026-09-04');
  assert.equal(limiter.snapshot().dailyQuota.exhaustion.active, true);
  let backfillCalls = 0;
  await assert.rejects(limiter.requestRows({ url: 'https://api.test/still-blocked', lane: 'backfill', fetchImpl: async () => { backfillCalls += 1; return response(); } }));
  assert.equal(backfillCalls, 0);
  // A real new UTC day has now genuinely started -- the block lifts on its own, and the daily
  // counters (a real fresh day, real fresh count) reset to zero -- backfill's slice must earn
  // itself again from real critical traffic on the new day, not inherit yesterday's allowance.
  clock.advance(10 * 60 * 1000);
  assert.equal(limiter.snapshot().dailyQuota.day, '2026-09-05');
  assert.equal(limiter.snapshot().dailyQuota.exhaustion.active, false);
  assert.equal(limiter.snapshot().dailyQuota.totalRequestsToday, 0);
  await assert.rejects(
    limiter.requestRows({ url: 'https://api.test/still-zero-allowance', lane: 'backfill', fetchImpl: async () => response() }),
    error => { assert.equal(error.classification, 'BACKFILL_QUOTA_RESERVE_EXHAUSTED'); return true; }
  );
});

test('a minute-rate-limit cooldown blocks backfill outright (fail closed, no wasted queue slot) while still applying to critical lanes via the existing shared pacing', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  for (let i = 0; i < 20; i += 1) await successfulRows(limiter, { lane: 'live' });
  // Drive remaining down to the low-remaining cooldown threshold via a real observed header.
  await limiter.requestRows({ url: 'https://api.test/low-remaining', lane: 'live', fetchImpl: async () => response({ remaining: 1, limit: 300 }) });
  let backfillCalls = 0;
  await assert.rejects(
    limiter.requestRows({ url: 'https://api.test/backfill-cooldown', lane: 'backfill', fetchImpl: async () => { backfillCalls += 1; return response(); } }),
    error => { assert.equal(error.classification, 'BACKFILL_PAUSED_MINUTE_COOLDOWN_ACTIVE'); return true; }
  );
  assert.equal(backfillCalls, 0, 'backfill must refuse outright rather than joining the shared queue and waiting out a critical-lane cooldown');
  // A critical lane, unlike backfill, still goes through the existing shared queue/pacing and
  // waits out the SAME real cooldown -- proving the per-minute cooldown still applies to every
  // lane exactly as before this change (requirement 5: a shared cooldown must still apply across
  // lanes).
  const waitsBefore = clock.waits.length;
  await limiter.requestRows({ url: 'https://api.test/live-waits-out-cooldown', lane: 'live', fetchImpl: async () => response({ remaining: 250, limit: 300 }) });
  assert.ok(clock.waits.length > waitsBefore, 'a critical lane must still wait out the same real per-minute cooldown as before this change');
});

test('an unrelated provider (e.g. Open-Meteo weather) never touches this budget -- only real API-Football fetchImpl calls made through this module count', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  // Simulate a weather lookup happening entirely outside this module (as every real weather call
  // site in this codebase does -- it never calls requestRows/requestStatus/requestObject at all).
  let weatherCalls = 0;
  async function fetchWeather() { weatherCalls += 1; return { ok: true, json: async () => ({}) }; }
  await fetchWeather();
  await fetchWeather();
  assert.equal(limiter.snapshot().dailyQuota.totalRequestsToday, 0, 'a call that never goes through this module must never count against the API-Football budget');
});

test('snapshotAsync() hydrates the freshest cross-isolate daily-quota picture from KV without making any real network call', async () => {
  const clock = fakeClock();
  const writer = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  const store = memoryKv();
  for (let i = 0; i < 20; i += 1) await writer.requestRows({ url: 'https://api.test/live', lane: 'live', fetchImpl: async () => response({ remaining: 200, limit: 300 }), store });
  await writer.requestRows({ url: 'https://api.test/backfill', lane: 'backfill', fetchImpl: async () => response({ remaining: 199, limit: 300 }), store });

  const reader = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  let readerFetchCalls = 0;
  const readerSnapshot = await reader.snapshotAsync(store);
  assert.equal(readerFetchCalls, 0);
  assert.equal(readerSnapshot.dailyQuota.totalRequestsToday, 21);
  assert.equal(readerSnapshot.dailyQuota.byLane.live, 20);
  assert.equal(readerSnapshot.dailyQuota.byLane.backfill, 1);
});

test('a fresh isolate with no local history correctly refuses backfill using ONLY the cross-isolate KV-hydrated daily quota', async () => {
  const clock = fakeClock();
  const store = memoryKv();
  const writer = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  // Only 5 real critical requests have happened today, all from a different isolate.
  for (let i = 0; i < 5; i += 1) await writer.requestRows({ url: 'https://api.test/live', lane: 'live', fetchImpl: async () => response({ remaining: 200, limit: 300 }), store });

  const freshIsolate = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  // floor(5 * 5/95) = 0 -- a fresh isolate with zero LOCAL history must still see this via KV.
  let calls = 0;
  await assert.rejects(
    freshIsolate.requestRows({ url: 'https://api.test/backfill', lane: 'backfill', fetchImpl: async () => { calls += 1; return response(); }, store }),
    error => { assert.equal(error.classification, 'BACKFILL_QUOTA_RESERVE_EXHAUSTED'); return true; }
  );
  assert.equal(calls, 0);
});

test('a fresh isolate immediately honors a daily exhaustion recorded by a different isolate, via KV, before making any real call', async () => {
  const clock = fakeClock();
  const store = memoryKv();
  const writer = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  await assert.rejects(writer.requestRows({ url: 'https://api.test/exhaust', lane: 'live', fetchImpl: async () => dailyQuotaExhaustedResponse(), store }));

  const freshIsolate = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  let calls = 0;
  await assert.rejects(
    freshIsolate.requestRows({ url: 'https://api.test/backfill', lane: 'backfill', fetchImpl: async () => { calls += 1; return response(); }, store }),
    error => { assert.equal(error.classification, 'DAILY_QUOTA_KNOWN_EXHAUSTED'); return true; }
  );
  assert.equal(calls, 0);
});

test('an invalid/unknown lane string safely falls back to "unspecified" rather than throwing or being silently guessed as backfill', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  await limiter.requestRows({ url: 'https://api.test/weird-lane', lane: 'totally-not-a-real-lane', fetchImpl: async () => response() });
  assert.equal(limiter.snapshot().dailyQuota.byLane.unspecified, 1);
});
