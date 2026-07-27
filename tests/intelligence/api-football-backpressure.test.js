const test = require('node:test');
const assert = require('node:assert/strict');
const { createApiFootballBackpressure } = require('../../src/intelligence/api-football-backpressure');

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
  assert.deepEqual(limiter.snapshot(),{ lastRequestAt:clock.now(),windowStartedAt:1000,limit:10,remaining:9 });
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

test('treats API-Football rate-limit errors inside a 200 payload as a bounded retry', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now:clock.now, sleepImpl:clock.sleep });
  let calls = 0;
  const rows = await limiter.requestRows({
    url:'https://api.test/payload-limit',
    fetchImpl:async () => {
      calls += 1;
      return calls === 1
        ? response({ status:200,remaining:0,payload:{ errors:{ requests:'Too many requests. You have exceeded the limit of requests per minute of your subscription.' },response:[] } })
        : response({ remaining:9,payload:{ response:[{ team:{ id:7 } }] } });
    }
  });
  assert.equal(calls,2);
  assert.equal(rows[0].team.id,7);
  assert.ok(clock.waits.reduce((sum,value)=>sum+value,0) >= 60000);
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
