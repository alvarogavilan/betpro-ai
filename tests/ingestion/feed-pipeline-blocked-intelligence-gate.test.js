const assert = require('node:assert/strict');
const test = require('node:test');

const { enrichWithIntelligence, stillPlausiblePick } = require('../../src/ingestion/feed-pipeline');

// stillPlausiblePick (the cheap governed boundary before expensive intelligence evidence) checks
// real consensus/Bet365/EV fields that buildMarketConsensus always populates for a real ANALYZE/
// PASSED candidate by the time it reaches enrichWithIntelligence -- this fixture mirrors that
// real shape (not a simplified stand-in) so these tests exercise the actual governed boundary.
function candidate(overrides = {}) {
  const now = new Date().toISOString();
  return {
    opportunityId: overrides.opportunityId || 'candidate-1',
    eventId: overrides.eventId || 'event-1',
    homeTeam: 'Real Sociedad',
    awayTeam: 'Villarreal',
    kickoff: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    market: 'match_winner',
    family: 'match_winner',
    period: 'full_match',
    selection: 'home',
    bookmaker: 'Bet365',
    radarState: 'ANALYZE',
    ruleStatus: 'PASSED',
    modelProbabilityPct: 55,
    fairOdd: 1.82,
    expectedValue: 8,
    expectedEdge: 4,
    availableOdds: [
      { bookmaker: 'Bet365', decimalOdd: 2.05, quoteTimestamp: now },
      { bookmaker: 'Marathonbet', decimalOdd: 1.95, quoteTimestamp: now },
      { bookmaker: 'Unibet', decimalOdd: 2, quoteTimestamp: now }
    ],
    consensusTrace: { model: 'market-consensus-v2-exact-identity', validBookmakers: 3 },
    ...overrides
  };
}

test('does not enrich candidates already blocked upstream', async () => {
  let fetchCalls = 0;
  const blocked = candidate({
    opportunityId: 'blocked-1',
    radarState: 'BLOCKED',
    ruleStatus: 'BLOCKED',
    reasonCodes: ['NON_POSITIVE_EXPECTED_VALUE'],
    blockedReasons: ['NON_POSITIVE_EXPECTED_VALUE']
  });

  const result = await enrichWithIntelligence({
    accepted: [blocked],
    source: 'remote',
    env: {},
    fetchImpl: async () => {
      fetchCalls += 1;
      throw new Error('unexpected provider call');
    }
  });

  assert.equal(fetchCalls, 0);
  assert.equal(result.accepted.length, 1);
  assert.deepEqual(result.accepted[0], blocked);
  assert.equal(result.metrics.requested, false);
  assert.equal(result.metrics.skippedBlocked, 1);
  assert.equal(result.metrics.candidatesRequested, 0);
});

test('preserves blocked candidates and order while routing only eligible candidates', async () => {
  const firstBlocked = candidate({ opportunityId: 'blocked-first', radarState: 'BLOCKED', ruleStatus: 'BLOCKED' });
  const eligible = candidate({ opportunityId: 'eligible-middle', eventId: 'event-2' });
  const lastBlocked = candidate({ opportunityId: 'blocked-last', eventId: 'event-3', radarState: 'BLOCKED', ruleStatus: 'BLOCKED' });

  const result = await enrichWithIntelligence({
    accepted: [firstBlocked, eligible, lastBlocked],
    source: 'remote',
    env: {}
  });

  assert.deepEqual(result.accepted.map(item => item.opportunityId), ['blocked-first', 'eligible-middle', 'blocked-last']);
  assert.equal(result.accepted[0].radarState, 'BLOCKED');
  assert.equal(result.accepted[2].radarState, 'BLOCKED');
  assert.equal(result.metrics.skippedBlocked, 2);
  assert.equal(result.metrics.candidatesRequested, 1);
  assert.equal(result.metrics.requested, false);
});

// 2026-08-14 CEO architecture directive: expensive per-fixture sporting evidence must be spent
// ONLY on candidates that could still realistically become a real pick -- stillPlausiblePick is
// the explicit, governed boundary. These cover the checks that governedConsensusCandidate alone
// never verified (kickoff still in the future at THIS exact point, real Bet365 freshness, real
// >=3-bookmaker consensus depth, a real computable fair probability, real positive EV).
test('stillPlausiblePick rejects a candidate whose kickoff has already passed, even if never explicitly BLOCKED', () => {
  const started = candidate({ kickoff: new Date(Date.now() - 60_000).toISOString() });
  assert.equal(stillPlausiblePick(started), false);
});

test('stillPlausiblePick rejects a candidate with no valid fresh Bet365 reference', () => {
  const noBet365 = candidate({ availableOdds: [{ bookmaker: 'Marathonbet', decimalOdd: 1.95, quoteTimestamp: new Date().toISOString() }, { bookmaker: 'Unibet', decimalOdd: 2, quoteTimestamp: new Date().toISOString() }] });
  assert.equal(stillPlausiblePick(noBet365), false);
});

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): MIN_VALID_BOOKMAKERS is now 1
// (Bet365 alone is sufficient), not 3 -- a candidate with validBookmakers:2 (or 1) is no longer
// rejected on this basis. Only a candidate with genuinely zero valid bookmakers fails this check.
test('stillPlausiblePick accepts a candidate with only 1-2 real valid bookmakers under Bet365-only policy', () => {
  const withTwo = candidate({ consensusTrace: { model: 'market-consensus-v3-bet365-only-exact-identity', validBookmakers: 2 } });
  assert.equal(stillPlausiblePick(withTwo), true);
  const withOne = candidate({ consensusTrace: { model: 'market-consensus-v3-bet365-only-exact-identity', validBookmakers: 1 } });
  assert.equal(stillPlausiblePick(withOne), true);
});

test('stillPlausiblePick rejects a candidate with zero valid bookmakers in its own consensus trace', () => {
  const empty = candidate({ consensusTrace: { model: 'market-consensus-v3-bet365-only-exact-identity', validBookmakers: 0 } });
  assert.equal(stillPlausiblePick(empty), false);
});

test('stillPlausiblePick rejects a candidate with non-positive expected value or edge', () => {
  assert.equal(stillPlausiblePick(candidate({ expectedValue: 0 })), false);
  assert.equal(stillPlausiblePick(candidate({ expectedEdge: -1 })), false);
});

test('stillPlausiblePick rejects a candidate missing a computable fair probability', () => {
  assert.equal(stillPlausiblePick(candidate({ modelProbabilityPct: undefined })), false);
  assert.equal(stillPlausiblePick(candidate({ fairOdd: undefined })), false);
});

test('stillPlausiblePick accepts a real, complete, still-future, EV-positive, Bet365-verified candidate', () => {
  assert.equal(stillPlausiblePick(candidate()), true);
});

test('the pipeline never caps the NUMBER of eligible candidates -- every one that passes the cheap gates gets full evidence, no global top-K', async () => {
  const calls = [];
  const eligibleCandidates = Array.from({ length: 5 }, (_, i) => candidate({ opportunityId: `evt-${i}`, eventId: `event-${i}`, homeTeam: `Team ${i}A`, awayTeam: `Team ${i}B` }));
  const result = await enrichWithIntelligence({
    accepted: eligibleCandidates,
    source: 'remote',
    env: { BETPRO_API_FOOTBALL_KEY: 'test' },
    fetchImpl: async url => { calls.push(url); return { ok: true, status: 200, json: async () => ({ response: [] }) }; }
  });
  assert.equal(result.metrics.candidatesRequested, 5, 'all 5 real eligible candidates must be sent to evidence gathering, never truncated by a global top-K');
});
