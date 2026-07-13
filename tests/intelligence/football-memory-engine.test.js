import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFootballMemoryRecord,
  footballSimilarityScore,
  findSimilarFootballMemories
} from '../../src/intelligence/football-memory-engine.js';

function memory(overrides = {}) {
  return buildFootballMemoryRecord({
    fixtureId: 'historical-1',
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
    outcome: 'won',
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

test('memory records preserve mandatory safety fields', () => {
  const record = memory();
  assert.equal(record.bet365Verified, true);
  assert.equal(record.market, 'over-2.5');
  assert.equal(record.outcome, 'won');
});

test('missing numeric evidence remains null instead of becoming a false zero', () => {
  const record = buildFootballMemoryRecord({ fixtureId: 'missing', bet365Verified: true });
  assert.equal(record.xgHome, null);
  assert.equal(record.shotsOnTargetHome, null);
  assert.equal(record.odds, null);
});

test('similarity rejects memories without verified Bet365 evidence', () => {
  const result = footballSimilarityScore(query, memory({ bet365Verified: false }));
  assert.equal(result.score, 0);
  assert.ok(result.blockers.includes('BET365_MEMORY_REQUIRED'));
});

test('similarity rejects a query without verified Bet365 evidence', () => {
  const result = footballSimilarityScore({ ...query, bet365Verified: false }, memory());
  assert.equal(result.score, 0);
  assert.ok(result.blockers.includes('BET365_QUERY_REQUIRED'));
});

test('similarity rejects incomplete live evidence instead of treating it as zero', () => {
  const result = footballSimilarityScore({ ...query, xgHome: null }, memory());
  assert.equal(result.score, 0);
  assert.ok(result.blockers.includes('QUERY_STATE_INCOMPLETE'));
});

test('closely matching live state receives a high similarity score', () => {
  const result = footballSimilarityScore(query, memory());
  assert.ok(result.score >= 90);
  assert.deepEqual(result.blockers, []);
});

test('memory search filters weak and unverified records', () => {
  const result = findSimilarFootballMemories(query, [
    memory(),
    memory({ fixtureId: 'unverified', bet365Verified: false }),
    memory({ fixtureId: 'different-market', market: 'under-1.5', minute: 10, dataQualityScore: 20 })
  ], { minimumScore: 80, minimumSample: 1 });

  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].memory.fixtureId, 'historical-1');
  assert.equal(result.sampleSize, 1);
  assert.equal(result.winRate, 100);
  assert.equal(result.insufficientSample, false);
  assert.deepEqual(result.blockers, []);
  assert.equal(result.humanReviewRequired, true);
  assert.equal(result.safety.betting, false);
});

test('memory search exposes query blockers and returns no evidence', () => {
  const result = findSimilarFootballMemories({ ...query, bet365Verified: false }, [memory()]);
  assert.deepEqual(result.matches, []);
  assert.ok(result.blockers.includes('BET365_QUERY_REQUIRED'));
});

test('small historical samples are explicitly marked insufficient', () => {
  const result = findSimilarFootballMemories(query, [memory()], { minimumScore: 80, minimumSample: 5 });
  assert.equal(result.sampleSize, 1);
  assert.equal(result.insufficientSample, true);
});
