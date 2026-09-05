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

test('non-Bet365 rows are discarded before governed diagnostics and pricing', () => {
  const accepted = [
    row({ bookmaker: 'Bet365', selection: 'home', odd: 2.1 }),
    row({ bookmaker: 'Bet365', selection: 'draw', odd: 3.3 }),
    row({ bookmaker: 'Bet365', selection: 'away', odd: 3.6 }),
    row({ bookmaker: 'Pinnacle', selection: 'home', odd: 2.2 }),
    row({ bookmaker: 'Pinnacle', selection: 'draw', odd: 3.25 }),
    row({ bookmaker: 'Pinnacle', selection: 'away', odd: 3.5 }),
    row({ bookmaker: 'Unibet', selection: 'home', odd: 2.15 })
  ];
  const rejected = [];
  const output = buildMarketConsensus(accepted, rejected, NOW);

  assert.equal(output.length, 3);
  assert.equal(output.every(item => item.bookmaker === 'Bet365'), true);
  assert.equal(output.every(item => item.consensusTrace.validBookmakers === 1), true);
  assert.equal(output.every(item => item.consensusTrace.minValidBookmakers === 1), true);
  assert.equal(output.every(item => item.availableOdds.length === 1), true);
  assert.equal(output.every(item => item.availableOdds[0].bookmaker === 'Bet365'), true);
  assert.equal(rejected.some(item => ['Pinnacle','Unibet'].includes(item.bookmaker)), false);
});

test('boundedBlockedCandidates surfaces diagnostics and respects the default 5-item cap', () => {
  const blocked = Array.from({ length: 8 }, (_, index) => ({
    eventId: `evt-${index}`,
    market: 'match_winner',
    selection: 'home',
    bookmaker: 'Bet365',
    reasonCodes: ['BET365_VERIFICATION_REQUIRED'],
    marketIdentity: `evt-${index}|match_winner|full_match`,
    validBookmakerCount: 0,
    requiredBookmakerCount: 1,
    bookmakerBreakdown: []
  }));
  const bounded = readiness.boundedBlockedCandidates(blocked);
  assert.equal(bounded.length, readiness.MAX_BLOCKED_CANDIDATE_DIAGNOSTICS);
  assert.equal(bounded[0].marketIdentity, 'evt-0|match_winner|full_match');
  assert.equal(bounded[0].validBookmakerCount, 0);
  assert.equal(bounded[0].requiredBookmakerCount, 1);
  assert.deepEqual(bounded[0].bookmakerBreakdown, []);
});

test('peer-only input produces no governed candidate or coverage', () => {
  const accepted = [
    row({ bookmaker: 'Pinnacle', selection: 'home', odd: 2.1 }),
    row({ bookmaker: 'Pinnacle', selection: 'draw', odd: 3.3 }),
    row({ bookmaker: 'Pinnacle', selection: 'away', odd: 3.6 }),
    row({ bookmaker: 'Unibet', selection: 'home', odd: 2.15 }),
    row({ bookmaker: 'Unibet', selection: 'draw', odd: 3.25 }),
    row({ bookmaker: 'Unibet', selection: 'away', odd: 3.5 })
  ];
  const consensusAccepted = buildMarketConsensus(appendBet365ReferenceQuotes(accepted), [], NOW);
  assert.deepEqual(consensusAccepted, []);

  const coverage = crossProviderCoverage(consensusAccepted, { required: true });
  assert.equal(coverage.covered.length, 0);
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
