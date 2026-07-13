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

const thesis = 'La presión ofensiva y el xG sostienen una probabilidad elevada de otro gol.';
const reliableData = {
  model: 'data-reliability-engine-v1',
  reliable: true,
  reliabilityScore: 91,
  minimumReliabilityScore: 75,
  blockers: []
};

function strongInput(overrides = {}) {
  return {
    query,
    memories: [memory('1'), memory('2'), memory('3'), memory('4'), memory('5', 'lost')],
    sportsThesis: thesis,
    dataQualityScore: 90,
    minimumSample: 5,
    minimumWinRate: 60,
    dataReliability: reliableData,
    ...overrides
  };
}

test('strong historical and reliability evidence reaches human review but never bypasses it', () => {
  const result = evaluateMemoryCommitteeEvidence(strongInput());

  assert.equal(result.vetoed, false);
  assert.equal(result.readyForHumanReview, true);
  assert.equal(result.humanReviewRequired, true);
  assert.equal(result.votes.dataReliabilityOfficer, 'APPROVE');
  assert.equal(result.votes.historicalAnalyst, 'APPROVE');
  assert.equal(result.sportsThesis, thesis);
  assert.equal(result.safety.telegram, false);
  assert.equal(result.safety.betting, false);
});

test('missing or failed reliability evidence triggers a committee veto', () => {
  const missing = evaluateMemoryCommitteeEvidence(strongInput({ dataReliability: null }));
  assert.ok(missing.blockers.includes('DATA_RELIABILITY_REQUIRED'));
  assert.ok(missing.blockers.includes('DATA_RELIABILITY_VETO'));
  assert.equal(missing.votes.dataReliabilityOfficer, 'VETO');

  const failed = evaluateMemoryCommitteeEvidence(strongInput({
    dataReliability: { ...reliableData, reliable: false, blockers: ['PROVIDER_DISAGREEMENT'] }
  }));
  assert.ok(failed.blockers.includes('PROVIDER_DISAGREEMENT'));
  assert.ok(failed.blockers.includes('DATA_RELIABILITY_VETO'));
});

test('missing Bet365 evidence triggers a real veto', () => {
  const result = evaluateMemoryCommitteeEvidence(strongInput({
    query: { ...query, bet365Verified: false }
  }));

  assert.equal(result.vetoed, true);
  assert.ok(result.blockers.includes('BET365_MARKET_REQUIRED'));
  assert.equal(result.votes.devilAdvocate, 'VETO');
});

test('missing or trivial sports thesis triggers a real veto', () => {
  const missing = evaluateMemoryCommitteeEvidence(strongInput({ sportsThesis: '' }));
  assert.ok(missing.blockers.includes('SPORTS_THESIS_REQUIRED'));
  assert.equal(missing.readyForHumanReview, false);

  const trivial = evaluateMemoryCommitteeEvidence(strongInput({ sportsThesis: 'Buen partido' }));
  assert.ok(trivial.blockers.includes('SPORTS_THESIS_REQUIRED'));
});

test('small or weak historical evidence cannot approve a proposal', () => {
  const small = evaluateMemoryCommitteeEvidence(strongInput({
    memories: [memory('1')],
    minimumSample: 5
  }));
  assert.ok(small.blockers.includes('HISTORICAL_SAMPLE_INSUFFICIENT'));

  const weak = evaluateMemoryCommitteeEvidence(strongInput({
    memories: [memory('1', 'lost'), memory('2', 'lost'), memory('3', 'lost'), memory('4', 'won'), memory('5', 'lost')],
    minimumSample: 5,
    minimumWinRate: 55
  }));
  assert.ok(weak.blockers.includes('HISTORICAL_EDGE_NOT_CONFIRMED'));
  assert.equal(weak.vetoed, true);
});

test('duplicate memories cannot inflate the historical sample', () => {
  const duplicated = memory('same');
  const result = evaluateMemoryCommitteeEvidence(strongInput({
    memories: [duplicated, duplicated, duplicated, duplicated, duplicated],
    minimumSample: 5
  }));

  assert.equal(result.historicalEvidence.sampleSize, 1);
  assert.ok(result.blockers.includes('HISTORICAL_SAMPLE_INSUFFICIENT'));
});

test('poor data quality triggers a real veto even with strong history', () => {
  const result = evaluateMemoryCommitteeEvidence(strongInput({ dataQualityScore: 40 }));

  assert.ok(result.blockers.includes('DATA_QUALITY_TOO_LOW'));
  assert.equal(result.readyForHumanReview, false);
});
