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

const accepted = [
  ...quote({ bookmaker: 'Bet365', line: 2.5, over: 1.9, under: 1.95 }),
  ...quote({ bookmaker: 'Pinnacle', line: 2.5, over: 1.88, under: 1.98 }),
  ...quote({ bookmaker: 'Unibet', line: 2.5, over: 1.92, under: 1.93 }),
  ...quote({ bookmaker: 'William Hill', line: 2.25, over: 1.7, under: 2.15 }),
  ...quote({ bookmaker: 'Betway', line: 2.75, over: 2.1, under: 1.72 })
];

test('restricts candidate generation to exact lines genuinely quoted by Bet365, never merging distinct lines', () => {
  const rejected = [];
  const output = buildMarketConsensus(accepted, rejected, NOW);
  assert.equal(output.some(item => item.line === 2.5 && item.family === 'total_goals'), true, 'the Bet365-matching line still produces a candidate');
  assert.equal(output.some(item => item.line === 2.25), false, 'a line Bet365 never quotes for this fixture is never turned into a candidate');
  assert.equal(output.some(item => item.line === 2.75), false);
  const skipped = rejected.filter(entry => entry.reason === 'non_bet365_line_skipped');
  assert.equal(skipped.length, 4, 'the 2.25 and 2.75 quotes (over+under each) are rejected under their own clear reason');
  assert.ok(skipped.every(entry => [2.25, 2.75].includes(entry.item.line)));
});

test('preserves every exact Bet365 line when Bet365 legitimately quotes multiple lines for one market family', () => {
  const rejected = [];
  const multiLine = [
    ...quote({ bookmaker: 'Bet365', line: 2.5, over: 1.9, under: 1.95 }),
    ...quote({ bookmaker: 'Pinnacle', line: 2.5, over: 1.88, under: 1.98 }),
    ...quote({ bookmaker: 'Unibet', line: 2.5, over: 1.92, under: 1.93 }),
    ...quote({ bookmaker: 'Bet365', line: 3.5, over: 2.15, under: 1.7 }),
    ...quote({ bookmaker: 'Pinnacle', line: 3.5, over: 2.12, under: 1.72 }),
    ...quote({ bookmaker: 'Unibet', line: 3.5, over: 2.18, under: 1.69 }),
    ...quote({ bookmaker: 'William Hill', line: 4.5, over: 3.1, under: 1.35 })
  ];
  const output = buildMarketConsensus(multiLine, rejected, NOW);
  const genuineSecondLine = output.filter(item => item.line === 3.5);
  assert.equal(genuineSecondLine.length > 0, true, 'the second exact Bet365 line remains eligible');
  assert.ok(genuineSecondLine.every(item => item.consensusTrace.validBookmakers === 1));
  assert.ok(genuineSecondLine.every(item => item.availableOdds.every(quote => quote.bookmaker === 'Bet365')));
  assert.ok(genuineSecondLine.every(item => !Object.hasOwn(item.consensusTrace, 'peerBookmakersObserved')));
  assert.equal(rejected.some(entry => entry.reason === 'non_bet365_line_skipped' && entry.item.line === 3.5), false);
  assert.equal(rejected.some(entry => entry.reason === 'non_bet365_line_skipped' && entry.item.line === 4.5), true, 'an unquoted line remains fail-closed');
});

test('when Bet365 does not quote the market at all, every line is still considered exactly as before', () => {
  const rejected = [];
  const noBet365 = accepted.filter(item => item.bookmaker !== 'Bet365');
  buildMarketConsensus(noBet365, rejected, NOW);
  assert.equal(rejected.some(entry => entry.reason === 'non_bet365_line_skipped'), false);
});

test('strict Bet365-only output discards peer bookmaker rows on the Bet365 line', () => {
  const rejected = [];
  const output = buildMarketConsensus(accepted, rejected, NOW);
  const line25 = output.find(item => item.line === 2.5 && item.selection === 'over');
  assert.equal(line25.consensusTrace.validBookmakers, 1);
  assert.equal(line25.consensusTrace.minValidBookmakers, 1);
  assert.deepEqual(line25.availableOdds.map(quote => quote.bookmaker), ['Bet365']);
});
