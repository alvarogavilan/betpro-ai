const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createApiFootballBackpressure,
  classifyApiFootballError
} = require('../../src/intelligence/api-football-backpressure');

function headers(values = {}) {
  const normalized = new Map(Object.entries(values).map(([key, value]) => [key.toLowerCase(), String(value)]));
  return { get(name) { return normalized.get(String(name).toLowerCase()) ?? null; } };
}

function response({ status = 200, remaining = 0, limit = 300, payload = { response: [] } } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: headers({
      'x-ratelimit-limit': limit,
      'x-ratelimit-remaining': remaining
    }),
    async json() { return payload; }
  };
}

test('explicit per-minute provider message wins over a zero minute-bucket header', () => {
  const classification = classifyApiFootballError({
    status: 200,
    headerRemaining: 0,
    bodyErrorText: 'Too many requests. You have exceeded the limit of requests per minute of your subscription.'
  });

  assert.equal(classification, 'MINUTE_RATE_LIMITED');
});

test('requestRows exposes MINUTE_RATE_LIMITED after the bounded retry also hits the minute cap', async () => {
  let now = 1_000;
  const limiter = createApiFootballBackpressure({
    now: () => now,
    sleepImpl: async milliseconds => { now += milliseconds; }
  });
  let calls = 0;

  await assert.rejects(() => limiter.requestRows({
    url: 'https://v3.football.api-sports.io/fixtures?live=all',
    fetchImpl: async () => {
      calls += 1;
      return response({
        payload: {
          errors: {
            requests: 'Too many requests. You have exceeded the limit of requests per minute of your subscription.'
          },
          response: []
        }
      });
    }
  }), error => {
    assert.equal(error.classification, 'MINUTE_RATE_LIMITED');
    return true;
  });

  assert.equal(calls, 2);
  assert.equal(limiter.snapshot().lastObserved.classification, 'MINUTE_RATE_LIMITED');
  assert.equal(limiter.snapshot().lastObserved.headerRequestsLimit, 300);
  assert.equal(limiter.snapshot().lastObserved.headerRequestsRemaining, 0);
});
