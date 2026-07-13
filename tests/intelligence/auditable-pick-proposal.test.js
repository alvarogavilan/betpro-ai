import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFootballMemoryRecord } from '../../src/intelligence/football-memory-engine.js';
import { buildAuditablePickProposal } from '../../src/intelligence/auditable-pick-proposal.js';

function memory(id, outcome = 'won') {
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
    dataQualityScore: 92
  });
}

const baseCandidate = {
  fixtureId: 'fixture-1',
  competitionId: 'api-football:league:357',
  market: 'over-2.5',
  selection: 'over-2.5',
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
  bet365Verified: true,
  liveMode: true
};

const memories = [memory('1'), memory('2'), memory('3'), memory('4'), memory('5', 'lost')];
const thesis = 'El ritmo ofensivo, los tiros a puerta y el xG sostienen una expectativa razonable de otro gol.';

test('strong evidence creates only a pending human-review proposal', () => {
  const result = buildAuditablePickProposal({
    candidate: baseCandidate,
    memories,
    sportsThesis: thesis,
    dataQualityScore: 90,
    minimumSample: 5,
    minimumWinRate: 60,
    now: '2026-07-13T17:30:00.000Z'
  });

  assert.equal(result.status, 'PENDING_HUMAN_REVIEW');
  assert.equal(result.readyForHumanReview, true);
  assert.equal(result.humanReviewRequired, true);
  assert.equal(result.humanDecision, null);
  assert.equal(result.publicationAuthorized, false);
  assert.equal(result.executionAuthorized, false);
  assert.equal(result.safety.telegram, false);
  assert.equal(result.safety.betting, false);
});

test('committee veto keeps proposal blocked', () => {
  const result = buildAuditablePickProposal({
    candidate: { ...baseCandidate, bet365Verified: false },
    memories,
    sportsThesis: thesis,
    dataQualityScore: 90
  });

  assert.equal(result.status, 'BLOCKED');
  assert.ok(result.blockers.includes('BET365_MARKET_REQUIRED'));
  assert.equal(result.proposalId, null);
});

test('prematch proposals outside 24 hours are blocked', () => {
  const result = buildAuditablePickProposal({
    candidate: {
      ...baseCandidate,
      liveMode: false,
      kickoffAt: '2026-07-15T18:00:00.000Z'
    },
    memories,
    sportsThesis: thesis,
    dataQualityScore: 90,
    minimumSample: 5,
    now: '2026-07-13T17:30:00.000Z'
  });

  assert.ok(result.blockers.includes('PREMATCH_WINDOW_EXCEEDED'));
  assert.equal(result.readyForHumanReview, false);
});

test('prematch proposals inside 24 hours may reach human review', () => {
  const result = buildAuditablePickProposal({
    candidate: {
      ...baseCandidate,
      liveMode: false,
      kickoffAt: '2026-07-14T16:00:00.000Z'
    },
    memories,
    sportsThesis: thesis,
    dataQualityScore: 90,
    minimumSample: 5,
    minimumWinRate: 60,
    now: '2026-07-13T17:30:00.000Z'
  });

  assert.equal(result.status, 'PENDING_HUMAN_REVIEW');
  assert.ok(result.hoursUntilKickoff <= 24);
});

test('invalid market identity and odds are blocked', () => {
  const result = buildAuditablePickProposal({
    candidate: { ...baseCandidate, market: '', selection: '', odds: 1 },
    memories,
    sportsThesis: thesis,
    dataQualityScore: 90
  });

  assert.ok(result.blockers.includes('MARKET_REQUIRED'));
  assert.ok(result.blockers.includes('SELECTION_REQUIRED'));
  assert.ok(result.blockers.includes('VALID_ODDS_REQUIRED'));
  assert.equal(result.status, 'BLOCKED');
});
