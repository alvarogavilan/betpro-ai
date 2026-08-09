const test = require('node:test');
const assert = require('node:assert/strict');
const {
  coverageEventKey,
  hasValidBet365Reference,
  crossProviderCoverage
} = require('../../src/ingestion/feed-pipeline');

function candidate(eventId, selection, overrides = {}) {
  return {
    eventId,
    homeTeam: eventId === 'covered' ? 'Real Betis' : 'France',
    awayTeam: eventId === 'covered' ? 'Sevilla' : 'Spain',
    kickoff: '2026-07-14T19:00:00.000Z',
    market: 'match_winner',
    selection,
    ...overrides
  };
}

function withBet365(item, odd = 2.1) {
  return {
    ...item,
    bet365Reference: {
      bookmaker: 'Bet365',
      decimalOdd: odd,
      quoteTimestamp: new Date(Date.now() - 120_000).toISOString()
    }
  };
}

test('accepts only candidates carrying a fresh executable Bet365 reference when coverage is required', () => {
  const input = [
    withBet365(candidate('covered', 'home')),
    withBet365(candidate('covered', 'draw'), 3.2),
    withBet365(candidate('covered', 'away'), 4.1),
    candidate('uncovered', 'home'),
    candidate('uncovered', 'draw'),
    candidate('uncovered', 'away')
  ];
  const result = crossProviderCoverage(input, { required: true });
  assert.equal(result.covered.length, 3);
  assert.equal(result.rejected.length, 3);
  assert.equal(result.metrics.eventsReceived, 2);
  assert.equal(result.metrics.eventsCovered, 1);
  assert.equal(result.metrics.eventsRejected, 1);
  assert.equal(result.metrics.reason, 'BET365_REFERENCE_NOT_COVERED');
  assert.ok(result.covered.every(hasValidBet365Reference));
});

test('does not enforce Bet365 coverage for fixture and non-The-Odds-API paths', () => {
  const input = [candidate('fixture', 'home')];
  const result = crossProviderCoverage(input, { required: false });
  assert.deepEqual(result.covered, input);
  assert.deepEqual(result.rejected, []);
  assert.equal(result.metrics.required, false);
});

test('rejects malformed or non-executable Bet365 references', () => {
  assert.equal(hasValidBet365Reference(candidate('a', 'home')), false);
  assert.equal(hasValidBet365Reference(withBet365(candidate('b', 'home'), 1)), false);
  assert.equal(hasValidBet365Reference({
    ...candidate('c', 'home'),
    bet365Reference: { bookmaker: 'Other', decimalOdd: 2, quoteTimestamp: new Date(Date.now() - 120_000).toISOString() }
  }), false);
});

test('coverage event identity is stable across market selections', () => {
  assert.equal(
    coverageEventKey(candidate('same', 'home')),
    coverageEventKey(candidate('same', 'away'))
  );
});
