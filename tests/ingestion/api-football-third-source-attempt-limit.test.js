const assert = require('node:assert/strict');
const test = require('node:test');

const {
  MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,
  MAX_CONFIGURED_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,
  apiFootballThirdSourceAttemptLimit
} = require('../../src/ingestion/odds-api-io-selected-consensus');

test('keeps the historical two-attempt default outside configured production', () => {
  assert.equal(MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS, 2);
  assert.equal(apiFootballThirdSourceAttemptLimit({}), 2);
});

// 2026-08-12 CEO architectural directive: API-Football is a paid provider (75,000 req/day
// budget) that was being capped as if it were as scarce as odds-api.io's free tier -- a full
// governed cycle can scan up to MAX_SCAN_LIMIT (12) candidates, so the ceiling now matches
// that instead of silently leaving most of them with no real third-bookmaker attempt at all.
test('allows production to use up to twelve bounded attempts (matching MAX_SCAN_LIMIT) without permitting an unbounded value', () => {
  assert.equal(MAX_CONFIGURED_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS, 12);
  assert.equal(apiFootballThirdSourceAttemptLimit({ BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS: '12' }), 12);
  assert.equal(apiFootballThirdSourceAttemptLimit({ BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS: '99' }), 12);
  assert.equal(apiFootballThirdSourceAttemptLimit({ BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS: '0' }), 1);
  assert.equal(apiFootballThirdSourceAttemptLimit({ BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS: '3.9' }), 3);
});
