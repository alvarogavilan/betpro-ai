const test = require('node:test');
const assert = require('node:assert/strict');
const feed = require('../../src/ingestion/feed-pipeline');
const { buildMarketConsensus, appendBet365ReferenceQuotes, crossProviderCoverage } = feed;
const readiness = require('../../src/operations/readiness-service');

const NOW = Date.parse('2026-08-12T12:00:00.000Z');
const TS = new Date(NOW - 60_000).toISOString();

function row({ bookmaker, selection, odd, eventId = 'evt-1' }) {
  return { eventId, market: 'match_winner', family: 'match_winner', period: 'full_match', line: null, selection, bookmaker, odd, decimalOdd: odd, quoteTimestamp: TS };
}

test('an insufficient_bookmakers rejection carries a real per-bookmaker breakdown instead of just a count', () => {
  const accepted = [
    row({ bookmaker: 'Bet365', selection: 'home', odd: 2.1 }),
    row({ bookmaker: 'Bet365', selection: 'draw', odd: 3.3 }),
    row({ bookmaker: 'Bet365', selection: 'away', odd: 3.6 }),
    row({ bookmaker: 'Pinnacle', selection: 'home', odd: 2.2 }),
    row({ bookmaker: 'Pinnacle', selection: 'draw', odd: 3.25 }),
    row({ bookmaker: 'Pinnacle', selection: 'away', odd: 3.5 }),
    // Unibet only quoted two of the three required selections for this market: a genuine incomplete peer.
    row({ bookmaker: 'Unibet', selection: 'home', odd: 2.15 })
  ];
  const rejected = [];
  const output = buildMarketConsensus(accepted, rejected, NOW);

  const blocked = output.filter(item => item.reasonCodes.includes('INSUFFICIENT_BOOKMAKERS'));
  assert.equal(blocked.length > 0, true);
  const sample = blocked[0];
  assert.equal(sample.validBookmakerCount, 2);
  assert.equal(sample.requiredBookmakerCount, 3);
  assert.equal(Array.isArray(sample.bookmakerBreakdown), true);
  assert.equal(sample.bookmakerBreakdown.length, 3);

  const bet365Entry = sample.bookmakerBreakdown.find(entry => entry.canonicalBookmaker === 'bet365');
  const unibetEntry = sample.bookmakerBreakdown.find(entry => entry.canonicalBookmaker === 'unibet');
  assert.equal(bet365Entry.complete, true);
  assert.equal(unibetEntry.complete, false);
  assert.deepEqual(unibetEntry.selectionsMissing.sort(), ['away', 'draw']);

  const incompleteMarketRejections = rejected.filter(entry => entry.reason === 'market_incomplete');
  assert.equal(incompleteMarketRejections.length, 1, 'the single incomplete Unibet row is rejected individually with its own diagnostics');
});

test('boundedBlockedCandidates surfaces the breakdown and respects the default 5-item cap', () => {
  const blocked = Array.from({ length: 8 }, (_, index) => ({
    eventId: `evt-${index}`,
    market: 'match_winner',
    selection: 'home',
    bookmaker: 'Bet365',
    reasonCodes: ['INSUFFICIENT_BOOKMAKERS'],
    marketIdentity: `evt-${index}|match_winner|full_match`,
    validBookmakerCount: 1,
    requiredBookmakerCount: 3,
    bookmakerBreakdown: [{ canonicalBookmaker: 'bet365', complete: true }]
  }));
  const bounded = readiness.boundedBlockedCandidates(blocked);
  assert.equal(bounded.length, readiness.MAX_BLOCKED_CANDIDATE_DIAGNOSTICS);
  assert.equal(bounded[0].marketIdentity, 'evt-0|match_winner|full_match');
  assert.equal(bounded[0].validBookmakerCount, 1);
  assert.equal(bounded[0].requiredBookmakerCount, 3);
  assert.deepEqual(bounded[0].bookmakerBreakdown, [{ canonicalBookmaker: 'bet365', complete: true }]);
});

test('when zero candidates carry real Bet365 coverage this cycle, crossProviderCoverage filters out every row -- but the pre-coverage bookmakerBreakdown diagnostics still exist on buildMarketConsensus output', () => {
  // Real production evidence (workflow run 31610647035, post-#1018): a governed cycle with
  // insufficient_bookmakers:40 in rejectionReasons still returned blockedCandidates:[] from the
  // readiness endpoint, because result.blocked only ever contains candidates that already passed
  // this same coverage gate. Reproduces that exact shape: two real peers, zero Bet365 reference.
  const accepted = [
    row({ bookmaker: 'Pinnacle', selection: 'home', odd: 2.1 }),
    row({ bookmaker: 'Pinnacle', selection: 'draw', odd: 3.3 }),
    row({ bookmaker: 'Pinnacle', selection: 'away', odd: 3.6 }),
    row({ bookmaker: 'Unibet', selection: 'home', odd: 2.15 }),
    row({ bookmaker: 'Unibet', selection: 'draw', odd: 3.25 }),
    row({ bookmaker: 'Unibet', selection: 'away', odd: 3.5 })
  ];
  const consensusAccepted = buildMarketConsensus(appendBet365ReferenceQuotes(accepted), [], NOW);
  const preCoverageBlocked = consensusAccepted.filter(item => item.radarState === 'BLOCKED');
  assert.ok(preCoverageBlocked.length > 0, 'buildMarketConsensus still blocks the group for insufficient_bookmakers');
  assert.ok(preCoverageBlocked[0].bookmakerBreakdown, 'the real breakdown is attached at this stage');

  const coverage = crossProviderCoverage(consensusAccepted, { required: true });
  assert.equal(coverage.covered.length, 0, 'every row is coverage-filtered when no real Bet365 reference exists this cycle');

  const combined = readiness.combineBlockedSources(coverage.covered, preCoverageBlocked);
  assert.equal(combined.length, preCoverageBlocked.length, 'preCoverageBlocked recovers the diagnostics that coverage filtering would otherwise discard entirely');
});

test('combineBlockedSources merges two blocked lists without duplicating shared object references', () => {
  const shared = { eventId: 'shared' };
  const onlyPrimary = { eventId: 'primary-only' };
  const onlySecondary = { eventId: 'secondary-only' };
  const combined = readiness.combineBlockedSources([shared, onlyPrimary], [shared, onlySecondary]);
  assert.equal(combined.length, 3);
  assert.ok(combined.includes(shared));
  assert.ok(combined.includes(onlyPrimary));
  assert.ok(combined.includes(onlySecondary));
});

test('an explicit diagnosticsLimit request expands the sample up to the safety cap', () => {
  const blocked = Array.from({ length: 12 }, (_, index) => ({ eventId: `evt-${index}`, reasonCodes: [] }));
  assert.equal(readiness.blockedCandidateDiagnosticsLimit({ diagnosticsLimit: 10 }), 10);
  assert.equal(readiness.blockedCandidateDiagnosticsLimit({ diagnosticsLimit: 9999 }), readiness.MAX_BLOCKED_CANDIDATE_DIAGNOSTICS_CAP);
  assert.equal(readiness.blockedCandidateDiagnosticsLimit({}), readiness.MAX_BLOCKED_CANDIDATE_DIAGNOSTICS);
  const bounded = readiness.boundedBlockedCandidates(blocked, readiness.blockedCandidateDiagnosticsLimit({ diagnosticsLimit: 10 }));
  assert.equal(bounded.length, 10);
});
