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

test('allows production to use four bounded attempts without permitting an unbounded value', () => {
  assert.equal(MAX_CONFIGURED_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS, 4);
  assert.equal(apiFootballThirdSourceAttemptLimit({ BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS: '4' }), 4);
  assert.equal(apiFootballThirdSourceAttemptLimit({ BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS: '99' }), 4);
  assert.equal(apiFootballThirdSourceAttemptLimit({ BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS: '0' }), 1);
  assert.equal(apiFootballThirdSourceAttemptLimit({ BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS: '3.9' }), 3);
});
