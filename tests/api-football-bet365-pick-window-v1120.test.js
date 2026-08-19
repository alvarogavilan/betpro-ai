const test = require('node:test');
const assert = require('node:assert/strict');

const {
  MAX_QUOTE_AGE_MS,
  PICK_RECOVERY_MAX_QUOTE_AGE_MS,
  quoteAgeLimit
} = require('../src/ingestion/api-football-bet365-reference');

test('API-Football generic capability window remains 3 hours', () => {
  assert.equal(MAX_QUOTE_AGE_MS, 3 * 60 * 60 * 1000);
  assert.equal(quoteAgeLimit({}), MAX_QUOTE_AGE_MS);
});

test('governed batched Bet365 pick recovery defaults to strict 900 seconds', () => {
  assert.equal(PICK_RECOVERY_MAX_QUOTE_AGE_MS, 15 * 60 * 1000);
  assert.equal(quoteAgeLimit({ stopAtFirstMatch: false }), 15 * 60 * 1000);
});

test('an explicit stricter recovery freshness window remains respected', () => {
  assert.equal(quoteAgeLimit({ stopAtFirstMatch: false, maxQuoteAgeMs: 60_000 }), 60_000);
});

test('an explicit larger window cannot exceed provider capability maximum', () => {
  assert.equal(quoteAgeLimit({ maxQuoteAgeMs: 24 * 60 * 60 * 1000 }), MAX_QUOTE_AGE_MS);
});
