const assert = require('node:assert/strict');
const test = require('node:test');

const { enrichWithIntelligence } = require('../../src/ingestion/feed-pipeline');

function candidate(overrides = {}) {
  return {
    opportunityId: overrides.opportunityId || 'candidate-1',
    eventId: overrides.eventId || 'event-1',
    homeTeam: 'Real Sociedad',
    awayTeam: 'Villarreal',
    kickoff: '2026-08-14T18:00:00.000Z',
    market: 'match_winner',
    family: 'match_winner',
    period: 'full_match',
    selection: 'home',
    bookmaker: 'Bet365',
    radarState: 'ANALYZE',
    ruleStatus: 'PASSED',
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
