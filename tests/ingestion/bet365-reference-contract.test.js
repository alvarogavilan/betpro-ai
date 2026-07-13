import test from 'node:test';
import assert from 'node:assert/strict';
import contract from '../../src/ingestion/bet365-reference-contract.js';

const { validateBet365ReferenceQuote, joinBet365Reference } = contract;
const now = Date.parse('2026-07-14T10:00:00.000Z');

function validQuote(overrides = {}) {
  return {
    eventId:'evt-1', kickoff:'2026-07-14T20:00:00.000Z', market:'match_winner', selection:'home',
    bookmaker:'Bet365', decimalOdd:2.05, quoteTimestamp:'2026-07-14T09:55:00.000Z', source:'reference-test',
    ...overrides
  };
}

test('accepts a fresh Bet365 quote inside the 24-hour prematch window', () => {
  const result = validateBet365ReferenceQuote(validQuote(), now);
  assert.equal(result.valid, true);
  assert.equal(result.quote.bookmaker, 'Bet365');
  assert.equal(result.quote.decimalOdd, 2.05);
});

test('rejects non-Bet365, stale and outside-window references', () => {
  const result = validateBet365ReferenceQuote(validQuote({
    bookmaker:'Other Book',
    kickoff:'2026-07-16T20:00:00.000Z',
    quoteTimestamp:'2026-07-14T09:30:00.000Z'
  }), now);
  assert.equal(result.valid, false);
  assert.deepEqual(result.blockers.sort(), [
    'BET365_BOOKMAKER_IDENTITY_INVALID',
    'BET365_OUTSIDE_24H_WINDOW',
    'BET365_QUOTE_STALE'
  ]);
});

test('joins only an exact event, market and selection match', () => {
  const opportunity = { eventId:'evt-1', market:'match_winner', selection:'home', availableOdds:[{bookmaker:'Book A',decimalOdd:2}] };
  const joined = joinBet365Reference(opportunity, validQuote(), now);
  assert.equal(joined.joined, true);
  assert.equal(joined.opportunity.availableOdds.some(item => item.bookmaker === 'Bet365'), true);

  const mismatch = joinBet365Reference(opportunity, validQuote({ selection:'away' }), now);
  assert.equal(mismatch.joined, false);
  assert.deepEqual(mismatch.blockers, ['BET365_SELECTION_MISMATCH']);
});
