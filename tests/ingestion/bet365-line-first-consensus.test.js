const test = require('node:test');
const assert = require('node:assert/strict');
const { buildMarketConsensus } = require('../../src/ingestion/feed-pipeline');

const NOW = Date.parse('2026-07-30T12:00:00.000Z');
const TS = new Date(NOW - 60_000).toISOString();

function quote({ bookmaker, line, over, under, eventId = 'evt-1' }) {
  return [
    { eventId, market: 'totals', family: 'total_goals', period: 'full_match', line, selection: 'over', bookmaker, odd: over, decimalOdd: over, quoteTimestamp: TS },
    { eventId, market: 'totals', family: 'total_goals', period: 'full_match', line, selection: 'under', bookmaker, odd: under, decimalOdd: under, quoteTimestamp: TS }
  ];
}

// Realistic fragmentation: Bet365 and two other books quote the standard 2.5 line; two more
// books only quote alternate lines (2.25, 2.75) that Bet365 never offers for this fixture.
// Those alternate-line candidates could never pass Bet365 verification downstream regardless
// (BET365_REFERENCE_NOT_COVERED), so they are dead ends either way -- the fix's real, honest
// effect is routing them to a clear, correct rejection reason instead of letting them churn
// through as ordinary "insufficient_bookmakers" noise indistinguishable from a genuine
// depth shortfall on the line that actually matters.
const accepted = [
  ...quote({ bookmaker: 'Bet365', line: 2.5, over: 1.9, under: 1.95 }),
  ...quote({ bookmaker: 'Pinnacle', line: 2.5, over: 1.88, under: 1.98 }),
  ...quote({ bookmaker: 'Unibet', line: 2.5, over: 1.92, under: 1.93 }),
  ...quote({ bookmaker: 'William Hill', line: 2.25, over: 1.7, under: 2.15 }),
  ...quote({ bookmaker: 'Betway', line: 2.75, over: 2.1, under: 1.72 })
];

test('restricts candidate generation to the exact line Bet365 quotes, never merging distinct lines', () => {
  const rejected = [];
  const output = buildMarketConsensus(accepted, rejected, NOW);
  assert.equal(output.some(item => item.line === 2.5 && item.family === 'total_goals'), true, 'the Bet365-matching line still produces a candidate');
  assert.equal(output.some(item => item.line === 2.25), false, 'a line Bet365 never quotes for this fixture is never turned into a candidate');
  assert.equal(output.some(item => item.line === 2.75), false);
  const skipped = rejected.filter(entry => entry.reason === 'non_bet365_line_skipped');
  assert.equal(skipped.length, 4, 'the 2.25 and 2.75 quotes (over+under each) are rejected under their own clear reason');
  assert.ok(skipped.every(entry => [2.25, 2.75].includes(entry.item.line)));
});

test('when Bet365 does not quote the market at all, every line is still considered exactly as before', () => {
  const rejected = [];
  const noBet365 = accepted.filter(item => item.bookmaker !== 'Bet365');
  const output = buildMarketConsensus(noBet365, rejected, NOW);
  assert.equal(rejected.some(entry => entry.reason === 'non_bet365_line_skipped'), false);
});

test('honest limit: this does not manufacture bookmaker depth on the Bet365 line -- it only stops doomed alternate-line candidates from consuming insufficient_bookmakers churn', () => {
  const rejected = [];
  const output = buildMarketConsensus(accepted, rejected, NOW);
  // Only 3 real bookmakers (Bet365, Pinnacle, Unibet) ever agreed on 2.5 -- the fix does not
  // and cannot conjure a 4th. MIN_VALID_BOOKMAKERS is unchanged and no line was merged.
  const line25 = output.find(item => item.line === 2.5 && item.selection === 'over');
  assert.equal(line25.consensusTrace.validBookmakers, 3);
  assert.equal(line25.consensusTrace.minValidBookmakers, 3);
});
