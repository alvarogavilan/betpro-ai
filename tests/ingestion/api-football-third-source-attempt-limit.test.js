const assert = require('node:assert/strict');
const test = require('node:test');

const {
  MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,
  MAX_CONFIGURED_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,
  apiFootballThirdSourceAttemptLimit
} = require('../../src/ingestion/odds-api-io-selected-consensus');

test('permanently disables every third-source bookmaker attempt', () => {
  assert.equal(MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS, 0);
  assert.equal(MAX_CONFIGURED_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS, 0);
  assert.equal(apiFootballThirdSourceAttemptLimit({}), 0);
});

test('cannot be re-enabled by production configuration', () => {
  for (const configuredValue of ['0', '1', '3', '12', '99', '3.9', '-1', 'unlimited']) {
    assert.equal(
      apiFootballThirdSourceAttemptLimit({
        BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS: configuredValue
      }),
      0
    );
  }
});
