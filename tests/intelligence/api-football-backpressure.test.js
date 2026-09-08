const test = require('node:test');
const assert = require('node:assert/strict');
const { createApiFootballBackpressure, classifyApiFootballError } = require('../../src/intelligence/api-football-backpressure');

function headers(values = {}) {
  const normalized = new Map(Object.entries(values).map(([key,value]) => [key.toLowerCase(),String(value)]));
  return { get(name) { return normalized.get(String(name).toLowerCase()) ?? null; } };
}

function response({ status = 200, remaining = 9, limit = 10, retryAfter = null, payload = { response: [] } } = {}) {
  const values = { 'x-ratelimit-limit': limit, 'x-ratelimit-remaining': remaining };
  if (retryAfter !== null) values['retry-after'] = retryAfter;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: headers(values),
    async json() { return payload; }
  };
}

function fakeClock() {
  let current = 1000;
  const waits = [];
  return {
    now: () => current,
    waits,
    async sleep(ms) { waits.push(ms); current += ms; }
  };
}

test('serializes concurrent evidence requests and spaces them from the observed per-minute limit', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  const calls = [];
  const fetchImpl = async url => { calls.push(url); return response({ remaining:9 }); };
  await Promise.all([
    limiter.requestRows({ url:'https://api.test/first', fetchImpl }),
    limiter.requestRows({ url:'https://api.test/second', fetchImpl })
  ]);
  assert.deepEqual(calls,['https://api.test/first','https://api.test/second']);
  assert.equal(clock.waits.length,1);
  assert.ok(clock.waits[0] >= 6000);
  const day = new Date(clock.now()).toISOString().slice(0,10);
  assert.deepEqual(limiter.snapshot(),{
    lastRequestAt:clock.now(),windowStartedAt:1000,limit:10,remaining:9,lastObserved:null,
    metrics:{ planned:2,executed:2,retried:0,rateLimited:0,successful:2,blockedByBudget:0 },
    dailyQuota:{
      day,
      totalRequestsToday:2,
      byLane:{ live:0,prematch:0,settlement:0,backfill:0,calibration:0,warehouse:0,other_explicit:0,unspecified:2 },
      exhaustion:{ active:false,day:null,observedAt:null,requestsAtExhaustion:null },
      reservation:{ criticalLanes:['live','prematch','settlement'],backfillReserveRatio:5/95,criticalRequestsToday:2,backfillRequestsToday:0,backfillAllowedToday:0,backfillRemainingToday:0 }
    }
  });
});

// PRIORITY 2 (2026-08-03, "exponer métricas"): a real, live audit trail of what this module
// actually did with the provider -- planned vs executed (retries make these diverge),
// retried, rateLimited and successful -- so a scan's provider usage is auditable from
// snapshot() alone, without re-deriving it from logs.
test('snapshot().metrics counts planned/executed/retried/rateLimited/successful across a real retry-then-succeed cycle', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  let calls = 0;
  await limiter.requestRows({
    url:'https://api.test/retry-metrics',
    fetchImpl:async () => {
      calls += 1;
      return calls === 1
        ? response({ status:429,remaining:0,retryAfter:0,payload:{ errors:{ rateLimit:'Too many requests per minute' } } })
        : response({ remaining:9,payload:{ response:[{ fixture:{ id:1 } }] } });
    }
  });
  assert.deepEqual(limiter.snapshot().metrics,{ planned:1,executed:2,retried:1,rateLimited:1,successful:1,blockedByBudget:0 });
});
test('snapshot().metrics counts a requestStatus call identically to requestRows, without ever incrementing retried', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  await limiter.requestStatus({
    url:'https://v3.football.api-sports.io/status',
    fetchImpl:async () => response({ status:200,remaining:9,payload:{ response:{ subscription:{ active:true }, requests:{ current:1,limit_day:7500 } } } })
  });
  assert.deepEqual(limiter.snapshot().metrics,{ planned:1,executed:1,retried:0,rateLimited:0,successful:1,blockedByBudget:0 });
});

test('waits for the next provider window and retries a real HTTP 429 only once', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  let calls = 0;
  const rows = await limiter.requestRows({
    url:'https://api.test/rate-limited',
    fetchImpl:async () => {
      calls += 1;
      return calls === 1
        ? response({ status:429,remaining:0,retryAfter:0,payload:{ errors:{ rateLimit:'Too many requests per minute' } } })
        : response({ remaining:9,payload:{ response:[{ fixture:{ id:42 } }] } });
    }
  });
  assert.equal(calls,2);
  assert.equal(rows[0].fixture.id,42);
  assert.ok(clock.waits.reduce((sum,value)=>sum+value,0) >= 60000);
});

// 2026-08-06 real evidence (audit-only scan run 31130500220): a real API-Football rate-limit
// error inside a 200 payload, with no Retry-After header, still triggered the one bounded retry
// -- which waited ~60s for a window real concurrent traffic kept saturated, failed again, and
// discarded 4 already-successful responses when the caller (fetchApiFootballPrematchFeed)
// treated the whole attempt as failed. That reasoning assumed a bare MINUTE_RATE_LIMITED with no
// Retry-After always meant OUR OWN account had genuinely exhausted its real per-minute window.
//
// 2026-08-09 (issue #837, CEO-directed follow-up, authoritative dashboard evidence): a real
// production cycle hit exactly this response shape after only 2-3 real requests from this
// module's own paced queue -- far too few to exhaust a real 450/min account window -- while the
// live dashboard confirmed only 321/75,000 daily requests used. API-Football's own docs confirm
// rate limiting factors in the calling IP address, and Cloudflare Workers share a rotating
// egress IP pool across every tenant, so a brief IP-scoped block unrelated to our own account
// usage is the evidence-consistent explanation, and should clear in seconds -- so a MINUTE_RATE_
// LIMITED response with no Retry-After now gets one short, bounded retry instead of failing fast.
test('retries once, with a short bounded delay, a MINUTE_RATE_LIMITED response with no Retry-After header', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep, randomImpl:() => 0 });
  let calls = 0;
  const rows = await limiter.requestRows({
    url:'https://api.test/payload-limit',
    fetchImpl:async () => {
      calls += 1;
      return calls === 1
        ? response({ status:200,remaining:0,payload:{ errors:{ requests:'Too many requests. You have exceeded the limit of requests per minute of your subscription.' },response:[] } })
        : response({ remaining:9,payload:{ response:[{ fixture:{ id:99 } }] } });
    }
  });
  assert.equal(calls,2,'a short bounded retry now gets a real second chance');
  assert.equal(rows[0].fixture.id,99);
  // The short retry delay itself (exactly SHORT_RETRY_BASE_MS with randomImpl stubbed to 0) must
  // be present; any other wait is just this fixture's normal inter-request gap pacing (derived
  // from the default test limit), not a near-full-window wait -- the whole point of the fix.
  assert.ok(clock.waits.includes(1500),`expected the short retry delay (1500ms) among the waits, got ${JSON.stringify(clock.waits)}`);
  assert.ok(clock.waits.every(ms => ms < 10000),`no wait should approach a near-full-window delay, got ${JSON.stringify(clock.waits)}`);
});

test('still fails fast without retrying when a MINUTE_RATE_LIMITED response repeats even after the short retry', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep, randomImpl:() => 0 });
  let calls = 0;
  await assert.rejects(
    limiter.requestRows({
      url:'https://api.test/payload-limit-still-limited',
      fetchImpl:async () => {
        calls += 1;
        return response({ status:200,remaining:0,payload:{ errors:{ requests:'Too many requests. You have exceeded the limit of requests per minute of your subscription.' },response:[] } });
      }
    }),
    error => { assert.equal(error.message,'api_football_rate_limited'); return true; }
  );
  assert.equal(calls,2,'bounded to exactly one retry, matching MAX_RETRIES');
});

// A genuine DAILY_QUOTA_EXHAUSTED cannot possibly clear within seconds -- the short-retry
// mitigation must never apply to it, preserving the original fail-fast behavior for a real
// non-recoverable-soon case. Uses a literal 429 (rather than a bare 200+body, which never even
// enters the rate-limited branch for this exact daily-only phrasing -- see isRateLimited) so this
// exercises the same branch and retry decision as the MINUTE_RATE_LIMITED tests above, isolating
// exactly the one variable under test: the classification.
test('does not retry a DAILY_QUOTA_EXHAUSTED response even without a Retry-After header', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep, randomImpl:() => 0 });
  let calls = 0;
  await assert.rejects(
    limiter.requestRows({
      url:'https://api.test/daily-quota',
      fetchImpl:async () => {
        calls += 1;
        return response({ status:429,remaining:0,payload:{ errors:{ requests:'You have reached the request limit for the day, Go to https://dashboard.api-football.com to upgrade your plan.' },response:[] } });
      }
    }),
    error => { assert.equal(error.message,'api_football_rate_limited'); assert.equal(error.classification,'DAILY_QUOTA_EXHAUSTED'); return true; }
  );
  assert.equal(calls,1,'no retry at all for a real daily quota exhaustion');
  assert.equal(clock.waits.length,0);
});

test('retries a rate-limit error inside a 200 payload when an explicit, actionable Retry-After header is present', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  let calls = 0;
  const rows = await limiter.requestRows({
    url:'https://api.test/payload-limit',
    fetchImpl:async () => {
      calls += 1;
      return calls === 1
        ? response({ status:200,remaining:0,retryAfter:1,payload:{ errors:{ requests:'Too many requests. You have exceeded the limit of requests per minute of your subscription.' },response:[] } })
        : response({ remaining:9,payload:{ response:[{ team:{ id:7 } }] } });
    }
  });
  assert.equal(calls,2);
  assert.equal(rows[0].team.id,7);
});

// provider-adapters.js's own pagination/error handling needs paging.total and errors from the
// full raw payload, unlike every other consumer which only needs the parsed response rows -- this
// option lets it share the same queue/gating state without losing that metadata.
test('returnPayload exposes the full parsed body instead of just the response rows, without changing the default contract', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  const payload = { response:[{ fixture:{ id:1 } }], paging:{ current:1,total:3 }, errors:{} };
  const fetchImpl = async () => response({ remaining:9, payload });
  const rowsOnly = await limiter.requestRows({ url:'https://api.test/rows-only', fetchImpl });
  assert.deepEqual(rowsOnly, payload.response);
  const fullPayload = await limiter.requestRows({ url:'https://api.test/full-payload', fetchImpl, returnPayload:true });
  assert.deepEqual(fullPayload, payload);
});

// 2026-07-31 diagnosis: classification must be evidence-based, never inferred from a bare
// HTTP 403 or a generic "rate limit"-sounding phrase alone. Each case below pins exactly the
// evidence required for its category, per the explicit anti-inference rule for 403s.
test('classifyApiFootballError: 403 explicitly naming a plan/subscription restriction is ENDPOINT_NOT_INCLUDED_IN_PLAN', () => {
  assert.equal(classifyApiFootballError({ status:403, bodyErrorText:'This endpoint is not included in your subscription plan.' }), 'ENDPOINT_NOT_INCLUDED_IN_PLAN');
});
test('classifyApiFootballError: 403 explicitly naming permission/access denial is FORBIDDEN_OR_PERMISSION_DENIED', () => {
  assert.equal(classifyApiFootballError({ status:403, bodyErrorText:'Access denied for this account.' }), 'FORBIDDEN_OR_PERMISSION_DENIED');
});
test('classifyApiFootballError: a bare 403 with no conclusive body text is FORBIDDEN_OR_PLAN_RESTRICTION_UNCONFIRMED, never guessed', () => {
  assert.equal(classifyApiFootballError({ status:403, bodyErrorText:'' }), 'FORBIDDEN_OR_PLAN_RESTRICTION_UNCONFIRMED');
  assert.equal(classifyApiFootballError({ status:403, bodyErrorText:'Something went wrong.' }), 'FORBIDDEN_OR_PLAN_RESTRICTION_UNCONFIRMED');
});
// 2026-08-03: corrected after real production evidence (audit-only scan run 30824642011) showed
// the EXACT real minute-limit message classified as DAILY_QUOTA_EXHAUSTED because headerRemaining
// was checked (and matched) before the minute-scoped text/429 check. X-RateLimit-Remaining is
// confirmed to be API-Football's PER-MINUTE counter (limit observed as 300, not the 7500/day
// budget), so it must never by itself imply a DAILY exhaustion.
test('classifyApiFootballError: HTTP 429, a minute-scoped rate-limit phrase, or a bare remaining=0 header is MINUTE_RATE_LIMITED, never DAILY_QUOTA_EXHAUSTED', () => {
  assert.equal(classifyApiFootballError({ status:429, bodyErrorText:'' }), 'MINUTE_RATE_LIMITED');
  assert.equal(classifyApiFootballError({ status:200, bodyErrorText:'Too many requests. You have exceeded the limit of requests per minute of your subscription.' }), 'MINUTE_RATE_LIMITED');
  // The exact real production case: the real minute-limit message AND a zero header together
  // must still resolve to MINUTE_RATE_LIMITED, never DAILY_QUOTA_EXHAUSTED.
  assert.equal(classifyApiFootballError({ status:200, bodyErrorText:'Too many requests. You have exceeded the limit of requests per minute of your subscription.', headerRemaining:0 }), 'MINUTE_RATE_LIMITED');
  // A bare remaining=0 header with no daily-specific text at all is also MINUTE_RATE_LIMITED --
  // the header itself is never a daily signal.
  assert.equal(classifyApiFootballError({ status:200, bodyErrorText:'Some unrelated functional error', headerRemaining:0 }), 'MINUTE_RATE_LIMITED');
});
test('classifyApiFootballError: DAILY_QUOTA_EXHAUSTED only fires on an explicit daily-limit message, never on the per-minute header alone', () => {
  assert.equal(classifyApiFootballError({ status:200, bodyErrorText:'You have reached the request limit for the day, Go to https://dashboard.api-football.com to upgrade your plan.' }), 'DAILY_QUOTA_EXHAUSTED');
  // A real daily-limit message must still win even if a stale/zero header is also present.
  assert.equal(classifyApiFootballError({ status:200, bodyErrorText:'You have reached the request limit for the day, Go to https://dashboard.api-football.com to upgrade your plan.', headerRemaining:0 }), 'DAILY_QUOTA_EXHAUSTED');
  // The same generic "rate limit" wording without the word "day"/"daily" must NOT be
  // misclassified as a daily quota -- it stays MINUTE_RATE_LIMITED.
  assert.notEqual(classifyApiFootballError({ status:200, bodyErrorText:'rate limit exceeded' }), 'DAILY_QUOTA_EXHAUSTED');
});
test('classifyApiFootballError: HTTP 401 or an explicit invalid-key message is INVALID_API_KEY', () => {
  assert.equal(classifyApiFootballError({ status:401, bodyErrorText:'' }), 'INVALID_API_KEY');
  assert.equal(classifyApiFootballError({ status:200, bodyErrorText:'Invalid API key provided.' }), 'INVALID_API_KEY');
});
test('classifyApiFootballError: an explicit internal cooldown flag is COOLDOWN_ACTIVE regardless of any other field', () => {
  assert.equal(classifyApiFootballError({ status:200, bodyErrorText:'', cooldownActive:true }), 'COOLDOWN_ACTIVE');
});
test('classifyApiFootballError: no HTTP response at all (network failure) or a 5xx is PROVIDER_UNAVAILABLE', () => {
  assert.equal(classifyApiFootballError({ status:null, bodyErrorText:'' }), 'PROVIDER_UNAVAILABLE');
  assert.equal(classifyApiFootballError({ status:503, bodyErrorText:'' }), 'PROVIDER_UNAVAILABLE');
});
test('classifyApiFootballError: an unrecognized non-403 error with body text is FUNCTIONAL_ENDPOINT_ERROR; with none at all is UNKNOWN_PROVIDER_ERROR', () => {
  assert.equal(classifyApiFootballError({ status:400, bodyErrorText:'Invalid fixture id supplied.' }), 'FUNCTIONAL_ENDPOINT_ERROR');
  assert.equal(classifyApiFootballError({ status:400, bodyErrorText:'' }), 'UNKNOWN_PROVIDER_ERROR');
});

test('requestRows records a redacted, differentiated observation on a real daily-quota-style failure, exposed via snapshot()', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  await assert.rejects(() => limiter.requestRows({
    url:'https://v3.football.api-sports.io/fixtures?team=501&last=20',
    fetchImpl: async () => response({ status:200, remaining:9, payload:{ errors:{ requests:'You have reached the request limit for the day, Go to https://dashboard.api-football.com to upgrade your plan.' } } })
  }));
  const observed = limiter.snapshot().lastObserved;
  assert.equal(observed.endpoint, '/fixtures');
  assert.equal(observed.httpStatus, 200);
  assert.match(observed.providerErrorText, /request limit for the day/);
  assert.equal(observed.classification, 'DAILY_QUOTA_EXHAUSTED');
  assert.ok(observed.observedAt);
});

// 2026-07-31: requestStatus() -- the minimal, single-call /status diagnostic used to confirm
// a plan renewal without running any market scan. Unlike requestRows(), it accepts an object
// (account/subscription/requests), never an array, and never retries.
test('requestStatus returns the real account/subscription/requests shape on success, without recording a misleading error observation', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  const { account, httpStatus } = await limiter.requestStatus({
    url:'https://v3.football.api-sports.io/status',
    fetchImpl: async () => response({ status:200, remaining:9, payload:{ response:{ subscription:{ plan:'Pro', end:'2027-01-01', active:true }, requests:{ current:12, limit_day:7500 } } } })
  });
  assert.equal(account.subscription.active, true);
  assert.equal(account.requests.limit_day, 7500);
  assert.equal(httpStatus, 200);
  // A clean success must never populate lastObserved with a fabricated error classification.
  assert.equal(limiter.snapshot().lastObserved, null);
});

test('requestStatus classifies a real daily-quota-exhausted /status failure identically to requestRows', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  await assert.rejects(() => limiter.requestStatus({
    url:'https://v3.football.api-sports.io/status',
    fetchImpl: async () => response({ status:200, remaining:9, payload:{ errors:{ requests:'You have reached the request limit for the day, Go to https://dashboard.api-football.com to upgrade your plan.' } } })
  }), error => { assert.equal(error.classification, 'DAILY_QUOTA_EXHAUSTED'); return true; });
});

// Issue #837 (CEO directive, cross-isolate rate coordination): the singleton's own per-minute
// state previously lived ONLY in this module's in-memory closure -- invisible to any other
// Cloudflare isolate (a fresh HTTP request, the native scheduled() cron, a concurrent
// GitHub-Actions-triggered admin call) hitting the SAME real API-Football account. An optional
// KV-backed store now lets isolates share real cross-visibility on a best-effort basis.
function memoryKv(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, value) { map.set(key, value); }
  };
}

test('hydrates a more restrictive remaining count from a KV store within the same real window before pacing', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  // First call establishes this isolate's own window at t=1000 with remaining=9.
  await limiter.requestRows({ url: 'https://api.test/first', fetchImpl: async () => response({ remaining: 9 }) });
  // Another isolate already spent almost all of the SAME real window and persisted it to KV.
  const store = memoryKv({ 'provider:api-football:rate-state:v1': JSON.stringify({ limit: 10, remaining: 1, windowStartedAt: 1000 }) });
  await limiter.requestRows({ url: 'https://api.test/second', fetchImpl: async () => response({ remaining: 0 }), store });
  // The hydrate step must have adopted remaining<=1 BEFORE this call, forcing a full-window wait
  // instead of firing immediately as if 9 were still available.
  assert.ok(clock.waits.some(ms => ms >= 55000), 'a stale, over-optimistic local view must not skip the wait a real concurrent isolate already earned');
});

test('adopts a newer window from KV when this isolate has not observed the reset yet', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  await limiter.requestRows({ url: 'https://api.test/first', fetchImpl: async () => response({ remaining: 1 }) });
  const store = memoryKv({ 'provider:api-football:rate-state:v1': JSON.stringify({ limit: 10, remaining: 8, windowStartedAt: 5000 }) });
  const calls = [];
  await limiter.requestRows({ url: 'https://api.test/second', fetchImpl: async url => { calls.push(url); return response({ remaining: 7 }); }, store });
  assert.deepEqual(calls, ['https://api.test/second']);
  // A short inter-request pacing gap (derived from the limit) is expected and unrelated to this
  // scenario -- what must NOT happen is a full ~61s wait for a window reset the KV state already
  // proved unnecessary (remaining=8, well above the low-remaining threshold).
  assert.ok(clock.waits.every(ms => ms < 55000), 'a newer real window observed by another isolate must be trusted, not re-waited for a full reset');
});

test('persists real observed state to the store after a response so other isolates can adopt it', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  const store = memoryKv();
  await limiter.requestRows({ url: 'https://api.test/persist', fetchImpl: async () => response({ limit: 300, remaining: 42 }), store });
  const saved = JSON.parse(store.map.get('provider:api-football:rate-state:v1'));
  assert.equal(saved.limit, 300);
  assert.equal(saved.remaining, 42);
  assert.equal(saved.windowStartedAt, clock.now());
});

test('requestRows behaves identically to before when no store is passed -- zero behavior change for existing callers', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  const calls = [];
  const fetchImpl = async url => { calls.push(url); return response({ remaining: 9 }); };
  await Promise.all([
    limiter.requestRows({ url: 'https://api.test/first', fetchImpl }),
    limiter.requestRows({ url: 'https://api.test/second', fetchImpl })
  ]);
  assert.deepEqual(calls, ['https://api.test/first', 'https://api.test/second']);
  assert.equal(clock.waits.length, 1);
});

test('a malformed or unreadable KV entry is ignored rather than breaking the request', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  const store = { async get() { return 'not-json{{'; }, async put() { throw new Error('kv unavailable'); } };
  const rows = await limiter.requestRows({ url: 'https://api.test/resilient', fetchImpl: async () => response({ remaining: 9, payload: { response: [{ ok: true }] } }), store });
  assert.deepEqual(rows, [{ ok: true }]);
});

test('requestStatus never retries, unlike requestRows -- a single real call only', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  let calls = 0;
  await assert.rejects(() => limiter.requestStatus({
    url:'https://v3.football.api-sports.io/status',
    fetchImpl: async () => { calls += 1; return response({ status:429, remaining:0, payload:{ errors:{ rateLimit:'Too many requests per minute' } } }); }
  }));
  assert.equal(calls, 1);
});

// 2026-08-09 real evidence (audit-only scan run 31285230532, issue #837): API-Football
// returned a bare 429 with NO X-RateLimit-Limit/X-RateLimit-Remaining headers at all
// (real observation: headerRequestsLimit=null, headerRequestsRemaining=0 only because the
// module fabricated it after the fact). Before this fix, updateRateState() only ever set
// windowStartedAt from a real header-based observation, so a headerless 429 left
// windowStartedAt at its default 0 -- untilResetMs() then fell back to FALLBACK_RETRY_MS (1s,
// meant for transient 5xx) instead of a real ~60s wait, and persistToStore() silently skipped
// writing to KV (guarded on the same falsy windowStartedAt). Real production symptom: two
// consecutive real requests in the same cycle, both rate-limited, zero gap, zero successes.
test('a bare 429 with no rate-limit headers still forces a real full-window wait on the next request, not the 1s fallback', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep, randomImpl: () => 0 });
  let calls = 0;
  await assert.rejects(limiter.requestRows({
    url: 'https://api.test/bare-429',
    fetchImpl: async () => { calls += 1; return response({ status: 429, remaining: null, limit: null, payload: { errors: { rateLimit: 'Too many requests per minute' } } }); }
  }));
  // 2 calls, not 1: the first rate-limited response now also spends its one short, bounded
  // retry (see the short-retry evidence comment in requestRows()) before genuinely failing.
  assert.equal(calls, 2);
  await limiter.requestRows({
    url: 'https://api.test/bare-429-second',
    fetchImpl: async () => { calls += 1; return response({ remaining: 9, payload: { response: [{ fixture: { id: 1 } }] } }); }
  });
  assert.equal(calls, 3);
  assert.ok(clock.waits.some(ms => ms >= 55000), `expected a real full-window wait before the next request, got ${JSON.stringify(clock.waits)}`);
});

test('persists the exhaustion to the shared store even when the 429 carried no rate-limit headers', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  const store = memoryKv();
  await assert.rejects(limiter.requestRows({
    url: 'https://api.test/bare-429-persist',
    fetchImpl: async () => response({ status: 429, remaining: null, limit: null, payload: { errors: { rateLimit: 'Too many requests per minute' } } }),
    store
  }));
  const raw = store.map.get('provider:api-football:rate-state:v1');
  assert.ok(raw, 'expected the real exhaustion to be persisted to the shared store even without header data');
  const saved = JSON.parse(raw);
  assert.equal(saved.remaining, 0);
  assert.ok(saved.windowStartedAt > 0, 'windowStartedAt must not stay at the falsy default of 0');
});

test('a repeated headerless 429 inside the same already-tracked window does not keep pushing the wait deadline forward', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  await limiter.requestRows({ url: 'https://api.test/establish-window', fetchImpl: async () => response({ remaining: 9 }) });
  const windowStartedAt = limiter.snapshot().windowStartedAt;
  await assert.rejects(limiter.requestRows({
    url: 'https://api.test/bare-429-same-window',
    fetchImpl: async () => response({ status: 429, remaining: null, limit: null, payload: { errors: { rateLimit: 'Too many requests per minute' } } })
  }));
  assert.equal(limiter.snapshot().windowStartedAt, windowStartedAt, 'a still-active, header-established window must not be overwritten by a later headerless 429');
});

// 2026-08-09 real evidence (issue #837, PR #919 validation run 31324821631 against main
// 42507cba, fetchTargetedCandidateBet365's paginated Bet365 recovery): API-Football's real
// per-minute limit was signaled with HTTP 200 (not 429) and a body message ("Too many requests.
// You have exceeded the limit of requests per minute of your subscription."), with no
// X-RateLimit-* headers either. requestRows()'s isRateLimited(status, detail) already detects
// this via its text-pattern fallback and correctly throws, but before this fix, only a literal
// 429 status ever forced a conservative windowStartedAt -- a 200-status rate-limit message left
// windowStartedAt at its falsy default, so the exhaustion never persisted cross-isolate and the
// very next request retried almost immediately (real symptom: this exact call was the one
// blocking the paginated Bet365 recovery that #918 added).
function rateLimitedOkResponse() {
  return response({ status: 200, remaining: null, limit: null, payload: { errors: { rateLimit: 'Too many requests. You have exceeded the limit of requests per minute of your subscription.' } } });
}
test('a real per-minute limit signaled via HTTP 200 with a body message still forces a real full-window wait, not the 1s fallback', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep, randomImpl: () => 0 });
  let calls = 0;
  await assert.rejects(limiter.requestRows({
    url: 'https://api.test/200-rate-limited',
    fetchImpl: async () => { calls += 1; return rateLimitedOkResponse(); }
  }));
  // 2 calls, not 1: the one short, bounded retry runs first (and fails again here, since this
  // fetchImpl always returns the same rate-limited response) before the real fail-fast.
  assert.equal(calls, 2);
  await limiter.requestRows({
    url: 'https://api.test/200-rate-limited-second',
    fetchImpl: async () => { calls += 1; return response({ remaining: 9, payload: { response: [{ fixture: { id: 1 } }] } }); }
  });
  assert.equal(calls, 3);
  assert.ok(clock.waits.some(ms => ms >= 55000), `expected a real full-window wait before the next request, got ${JSON.stringify(clock.waits)}`);
});

test('persists the exhaustion to the shared store even when the rate limit was signaled via HTTP 200 with a body message', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  const store = memoryKv();
  await assert.rejects(limiter.requestRows({
    url: 'https://api.test/200-rate-limited-persist',
    fetchImpl: async () => rateLimitedOkResponse(),
    store
  }));
  const raw = store.map.get('provider:api-football:rate-state:v1');
  assert.ok(raw, 'expected the real exhaustion to be persisted to the shared store even for a 200-status rate-limit message');
  const saved = JSON.parse(raw);
  assert.equal(saved.remaining, 0);
  assert.ok(saved.windowStartedAt > 0, 'windowStartedAt must not stay at the falsy default of 0');
});

test('requestStatus also forces a real window and persists when the rate limit is signaled via HTTP 200 with a body message', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  const store = memoryKv();
  await assert.rejects(limiter.requestStatus({
    url: 'https://v3.football.api-sports.io/status',
    fetchImpl: async () => rateLimitedOkResponse(),
    store
  }));
  assert.equal(limiter.snapshot().metrics.rateLimited, 1);
  const raw = store.map.get('provider:api-football:rate-state:v1');
  assert.ok(raw, 'expected requestStatus to persist the exhaustion too');
  const saved = JSON.parse(raw);
  assert.ok(saved.windowStartedAt > 0);
});
