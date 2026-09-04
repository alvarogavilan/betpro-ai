import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiFootballBackpressure } from '../../src/intelligence/api-football-backpressure.js';

// Companion to tests/intelligence/api-football-backpressure.test.js's own requestRows/
// requestStatus coverage: /teams/statistics is a real, documented API-Football v3 endpoint whose
// `response` field is a single OBJECT, not an array -- requestRows() would reject every real
// successful call to it (its own `if (!Array.isArray(payload?.response)) throw` check). This
// proves requestObject() shares the same serialized queue/pacing/rate-limit classification while
// tolerating the real object-shaped response.

function fetchImplFor(status, body, headers = {}) {
  return async () => ({ ok: status >= 200 && status < 300, status, headers: { get: (name) => headers[name.toLowerCase()] ?? null }, json: async () => body });
}

test('requestObject returns the real object-shaped response verbatim, never asserting it is an array', async () => {
  const backpressure = createApiFootballBackpressure({ sleepImpl: async () => {} });
  const result = await backpressure.requestObject({ url: 'https://v3.football.api-sports.io/teams/statistics?league=39&season=2025&team=33', fetchImpl: fetchImplFor(200, { response: { team: { id: 33 }, fixtures: { played: { total: 19 } } } }) });
  assert.equal(result.httpStatus, 200);
  assert.deepEqual(result.response, { team: { id: 33 }, fixtures: { played: { total: 19 } } });
});

test('requestObject requires a url, same discipline as requestRows/requestStatus', async () => {
  const backpressure = createApiFootballBackpressure({ sleepImpl: async () => {} });
  await assert.rejects(() => backpressure.requestObject({}), /api_football_url_required/);
});

test('requestObject classifies and forces a conservative window on a real rate-limited response, without retrying', async () => {
  const backpressure = createApiFootballBackpressure({ sleepImpl: async () => {} });
  const fetchImpl = fetchImplFor(429, { errors: { rateLimit: 'Too many requests. You have exceeded the limit of requests per minute of your subscription.' } });
  await assert.rejects(
    () => backpressure.requestObject({ url: 'https://v3.football.api-sports.io/teams/statistics?league=39&season=2025&team=33', fetchImpl }),
    (error) => {
      assert.equal(error.classification, 'MINUTE_RATE_LIMITED');
      assert.equal(error.rateLimited, true);
      return true;
    }
  );
  const snapshot = backpressure.snapshot();
  assert.equal(snapshot.remaining, 0);
  assert.ok(snapshot.windowStartedAt > 0);
});

test('requestObject propagates a real functional provider error honestly (e.g. an invalid team/league/season triple) rather than masking it as a valid empty object', async () => {
  const backpressure = createApiFootballBackpressure({ sleepImpl: async () => {} });
  const fetchImpl = fetchImplFor(200, { errors: { team: 'The team field is required.' } });
  await assert.rejects(
    () => backpressure.requestObject({ url: 'https://v3.football.api-sports.io/teams/statistics?league=39&season=2025', fetchImpl }),
    (error) => { assert.ok(error.message.includes('The team field is required')); return true; }
  );
});
