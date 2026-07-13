const test = require('node:test');
const assert = require('node:assert/strict');
const {
  publishabilityGate,
  buildCanonicalPick,
  selectionLabel
} = require('../../src/orchestration/pick-pipeline-orchestrator');

function consensusEvent(overrides = {}) {
  const now = Date.now();
  return {
    eventId: 'evt-real-1',
    sport: 'football',
    competition: 'Test League',
    homeTeam: 'Arsenal',
    awayTeam: 'Coventry City',
    kickoff: new Date(now + 2 * 60 * 60 * 1000).toISOString(),
    status: 'PRE_MATCH',
    market: 'match_winner',
    selection: 'away',
    odd: 20,
    bookmaker: '1xBet',
    fairOdd: 15.92,
    metricsSource: { mode: 'market_consensus_v1' },
    consensusTrace: { model: 'market-consensus-v1' },
    availableOdds: [
      { bookmaker: '1xBet', decimalOdd: 20, quoteTimestamp: new Date(now - 60_000).toISOString() },
      { bookmaker: 'Pinnacle', decimalOdd: 16.2, quoteTimestamp: new Date(now - 60_000).toISOString() }
    ],
    ...overrides
  };
}

function opportunity() {
  return {
    opportunityId: 'CONSENSUS-evt-real-1-match_winner-away',
    eventId: 'evt-real-1',
    market: 'match_winner',
    selection: 'away',
    overallScore: 80,
    priority: 'HIGH',
    confidence: 72,
    risk: 35,
    expectedValue: 4,
    expectedEdge: 2,
    explanation: { summary: 'review' }
  };
}

test('rejects the Arsenal-Coventry @20 case when Bet365 is absent', () => {
  const gate = publishabilityGate(consensusEvent());
  assert.equal(gate.allowed, false);
  assert.ok(gate.blockers.includes('REFERENCE_BOOKMAKER_ODD_MISSING'));
});

test('rejects remote prematch events outside the next 24 hours', () => {
  const event = consensusEvent({
    kickoff: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
    availableOdds: [
      { bookmaker: 'Bet365', decimalOdd: 14.5, quoteTimestamp: new Date(Date.now() - 30_000).toISOString() }
    ]
  });
  const gate = publishabilityGate(event);
  assert.equal(gate.allowed, false);
  assert.ok(gate.blockers.includes('OUTSIDE_SAME_DAY_WINDOW'));
});

test('uses the fresh Bet365 quote as the only publication price', () => {
  const event = consensusEvent({
    availableOdds: [
      { bookmaker: '1xBet', decimalOdd: 20, quoteTimestamp: new Date(Date.now() - 30_000).toISOString() },
      { bookmaker: 'Bet365', decimalOdd: 14.5, quoteTimestamp: new Date(Date.now() - 30_000).toISOString() }
    ]
  });
  const gate = publishabilityGate(event);
  assert.equal(gate.allowed, true);
  const pick = buildCanonicalPick(event, opportunity(), null, null, gate);
  assert.equal(pick.odds.referenceBookmaker, 'Bet365');
  assert.equal(pick.odds.referenceBookmakerOdd, 14.5);
  assert.equal(pick.odds.price, 14.5);
  assert.equal(pick.odds.referenceBookmakerVerified, true);
  assert.equal(pick.odds.bestAvailableOdd, 20);
  assert.equal(pick.odds.bestAvailableBookmaker, '1xBet');
  assert.equal(pick.intelligence.clvPct, null);
  assert.equal(pick.intelligence.kellyRecommendedPct, null);
});

test('renders canonical selections with real team names', () => {
  const event = consensusEvent();
  assert.equal(selectionLabel(event, 'away'), 'Coventry City');
  assert.equal(selectionLabel(event, 'home'), 'Arsenal');
});

test('live remote picks require live statistics and a sporting thesis', () => {
  const event = consensusEvent({
    status: 'IN_PROGRESS',
    availableOdds: [
      { bookmaker: 'Bet365', decimalOdd: 2.1, quoteTimestamp: new Date(Date.now() - 30_000).toISOString() }
    ]
  });
  const gate = publishabilityGate(event);
  assert.equal(gate.allowed, false);
  assert.ok(gate.blockers.includes('LIVE_STATS_MISSING'));
  assert.ok(gate.blockers.includes('SPORTING_THESIS_MISSING'));
});
