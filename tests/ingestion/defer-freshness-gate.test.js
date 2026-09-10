const test = require('node:test');
const assert = require('node:assert/strict');
const feed = require('../../src/ingestion/feed-pipeline');

// 2026-09-10 (P0, CTO directive): the clone/mirror-driven full-market audit must be able to run
// historical/sporting-model evaluation over markets whose Bet365 quote is genuinely old (a stale
// clone snapshot, not a fresh live fetch), and only the real FINAL exact-quote gate (<=900s,
// bet365-exact-quote-gate.js) should ever reject a candidate for staleness -- not the early
// consensus-building step. buildMarketConsensus/normalizeFeed's new deferFreshnessGate option
// proves this split, while defaulting to false everywhere so the real ingestion pipeline
// (runFeedPickPipeline) keeps its exact prior behavior byte-for-byte.
function row(overrides = {}) {
  const kickoff = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
  return {
    eventId: 'evt-1', sport: 'football', competition: 'La Liga',
    startTime: kickoff, kickoff, homeTeam: 'Real Betis', awayTeam: 'Girona',
    market: 'match_winner', family: 'match_winner', period: 'full_match', line: null,
    bookmaker: 'Bet365', provider: 'Bet365', status: 'PRE_MATCH',
    ...overrides
  };
}
function selections(staleAgeMs) {
  const quoteTimestamp = new Date(Date.now() - staleAgeMs).toISOString();
  const odds = { home: 2.2, draw: 3.3, away: 3.4 };
  return ['home', 'draw', 'away'].map(selection => row({
    selection, odd: odds[selection], entryOdd: odds[selection], currentOdd: odds[selection],
    quoteTimestamp, opportunityId: `evt-1-${selection}`
  }));
}

test('buildMarketConsensus: default behavior (no option) still rejects a stale quote exactly as before', () => {
  const staleRows = selections(20 * 60 * 1000); // 20 minutes, well past the 900s limit
  const rejected = [];
  const out = feed.buildMarketConsensus(staleRows, rejected, Date.now());
  assert.equal(out.length, 0, 'no candidate must survive without opting into deferFreshnessGate');
  assert.ok(rejected.some(r => r.reason === 'stale_quote'), 'the real stale_quote rejection must still fire by default');
});

test('buildMarketConsensus: deferFreshnessGate lets a stale quote through, tagged quoteFreshnessOk:false', () => {
  const staleRows = selections(20 * 60 * 1000);
  const rejected = [];
  const out = feed.buildMarketConsensus(staleRows, rejected, Date.now(), { deferFreshnessGate: true });
  assert.equal(out.length, 3, 'all three selections must survive consensus building despite staleness');
  assert.equal(rejected.some(r => r.reason === 'stale_quote'), false, 'deferred candidates must not be rejected as stale_quote');
  for (const item of out) {
    assert.equal(item.quoteFreshnessOk, false, 'a genuinely stale candidate must be tagged, not silently treated as fresh');
    assert.ok(Number(item.quoteAgeMs) >= 20 * 60 * 1000 - 1000, 'the real quote age must be preserved, never fabricated');
  }
});

test('buildMarketConsensus: deferFreshnessGate still lets a genuinely fresh quote through as fresh', () => {
  const freshRows = selections(30 * 1000); // 30 seconds, well within 900s
  const rejected = [];
  const out = feed.buildMarketConsensus(freshRows, rejected, Date.now(), { deferFreshnessGate: true });
  assert.equal(out.length, 3);
  for (const item of out) assert.equal(item.quoteFreshnessOk, true);
});

test('buildMarketConsensus: deferFreshnessGate never lets through a genuinely invalid timestamp', () => {
  const badRows = selections(30 * 1000).map(item => ({ ...item, quoteTimestamp: 'not-a-real-timestamp' }));
  const rejected = [];
  const out = feed.buildMarketConsensus(badRows, rejected, Date.now(), { deferFreshnessGate: true });
  assert.equal(out.length, 0, 'an invalid/unparseable timestamp is a data integrity problem, not staleness -- it must still be rejected');
  assert.ok(rejected.some(r => r.reason === 'stale_quote'));
});

test('normalizeFeed: deferFreshnessGate option reaches buildMarketConsensus through requireRealMetrics', () => {
  const kickoff = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
  const staleTime = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  const raw = {
    source: 'clone-first-manual-audit', fetchedAt: new Date().toISOString(),
    events: [{
      id: 'evt-clone-1', sport: 'football', competition: 'Serie A', startsAt: kickoff,
      homeTeam: 'Roma', awayTeam: 'Lazio', status: 'scheduled',
      odds: ['home', 'draw', 'away'].map(selection => ({
        market: 'match_winner', selection, decimalOdd: selection === 'home' ? 2.1 : selection === 'draw' ? 3.2 : 3.6,
        bookmaker: 'Bet365', timestamp: staleTime
      }))
    }]
  };
  const withoutDefer = feed.normalizeFeed(raw, { requireRealMetrics: true });
  assert.equal(withoutDefer.accepted.length, 0, 'without the option, staleness must reject exactly as before');
  const withDefer = feed.normalizeFeed(raw, { requireRealMetrics: true, deferFreshnessGate: true });
  assert.equal(withDefer.accepted.length, 3, 'with the option, the stale clone quote must still reach a built candidate');
  assert.ok(withDefer.accepted.every(item => item.quoteFreshnessOk === false));
});
