import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFootballMemoryRecord } from '../../src/intelligence/football-memory-engine.js';
import { evaluateMemoryCommitteeEvidence } from '../../src/intelligence/memory-committee-engine.js';

function memory(id, outcome = 'won', overrides = {}) {
  return buildFootballMemoryRecord({
    fixtureId: id,
    competitionId: 'api-football:league:357',
    market: 'over-2.5',
    minute: 62,
    scoreHome: 1,
    scoreAway: 0,
    shotsHome: 12,
    shotsAway: 7,
    shotsOnTargetHome: 5,
    shotsOnTargetAway: 2,
    xgHome: 1.45,
    xgAway: 0.62,
    odds: 1.92,
    outcome,
    bet365Verified: true,
    dataQualityScore: 92,
    ...overrides
  });
}

const query = {
  fixtureId: 'live-1',
  competitionId: 'api-football:league:357',
  market: 'over-2.5',
  minute: 64,
  scoreHome: 1,
  scoreAway: 0,
  shotsHome: 13,
  shotsAway: 7,
  shotsOnTargetHome: 5,
  shotsOnTargetAway: 2,
  xgHome: 1.52,
  xgAway: 0.66,
  odds: 1.9,
  bet365Verified: true
};

test('strong historical evidence reaches human review but never bypasses it', () => {
  const result = evaluateMemoryCommitteeEvidence({
    query,
    memories: [memory('1'), memory('2'), memory('3'), memory('4'), memory('5', 'lost')],
    sportsThesisPresent: true,
    dataQualityScore: 90,
    minimumSample: 5,
    minimumWinRate: 60
  });

  assert.equal(result.vetoed, false);
  assert.equal(result.readyForHumanReview, true);
  assert.equal(result.humanReviewRequired, true);
  assert.equal(result.votes.historicalAnalyst, 'APPROVE');
  assert.equal(result.safety.telegram, false);
  assert.equal(result.safety.betting, false);
});

test('missing Bet365 evidence triggers a real veto', () => {
  const result = evaluateMemoryCommitteeEvidence({
    query: { ...query, bet365Verified: false },
    memories: [memory('1'), memory('2'), memory('3'), memory('4'), memory('5')],
    sportsThesisPresent: true,
    dataQualityScore: 90
  });

  assert.equal(result.vetoed, true);
  assert.ok(result.blockers.includes('BET365_MARKET_REQUIRED'));
  assert.equal(result.votes.devilAdvocate, 'VETO');
});

test('missing sports thesis triggers a real veto', () => {
  const result = evaluateMemoryCommitteeEvidence({
    query,
    memories: [memory('1'), memory('2'), memory('3'), memory('4'), memory('5')],
    sportsThesisPresent: false,
    dataQualityScore: 90
  });

  assert.ok(result.blockers.includes('SPORTS_THESIS_REQUIRED'));
  assert.equal(result.readyForHumanReview, false);
});

test('small or weak historical evidence cannot approve a proposal', () => {
  const small = evaluateMemoryCommitteeEvidence({
    query,
    memories: [memory('1')],
    sportsThesisPresent: true,
    dataQualityScore: 90,
    minimumSample: 5
  });
  assert.ok(small.blockers.includes('HISTORICAL_SAMPLE_INSUFFICIENT'));

  const weak = evaluateMemoryCommitteeEvidence({
    query,
    memories: [memory('1', 'lost'), memory('2', 'lost'), memory('3', 'lost'), memory('4', 'won'), memory('5', 'lost')],
    sportsThesisPresent: true,
    dataQualityScore: 90,
    minimumSample: 5,
    minimumWinRate: 55
  });
  assert.ok(weak.blockers.includes('HISTORICAL_EDGE_NOT_CONFIRMED'));
  assert.equal(weak.vetoed, true);
});

test('poor data quality triggers a real veto even with strong history', () => {
  const result = evaluateMemoryCommitteeEvidence({
    query,
    memories: [memory('1'), memory('2'), memory('3'), memory('4'), memory('5')],
    sportsThesisPresent: true,
    dataQualityScore: 40,
    minimumSample: 5
  });

  assert.ok(result.blockers.includes('DATA_QUALITY_TOO_LOW'));
  assert.equal(result.readyForHumanReview, false);
});
