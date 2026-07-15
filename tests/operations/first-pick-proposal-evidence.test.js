import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildFirstPickProposalRequest,
  selectFirstVerifiedCandidate
} from '../../src/operations/first-pick-proposal-evidence.js';

test('selectFirstVerifiedCandidate requires identity and a recommended market', () => {
  const result = selectFirstVerifiedCandidate({
    verifiedCandidates: [
      { fixtureId: '1', homeTeam: 'Home', awayTeam: 'Away', radar: { recommendedMarkets: [] } },
      {
        fixtureId: '2',
        homeTeam: 'Betis',
        awayTeam: 'Sevilla',
        radar: { recommendedMarkets: [{ market: 'over_2_5', selection: 'over', odd: 1.95 }] }
      }
    ]
  });
  assert.equal(result.fixtureId, '2');
});

test('buildFirstPickProposalRequest fails closed without a verified candidate', () => {
  const result = buildFirstPickProposalRequest({ verifiedCandidates: [] });
  assert.equal(result.ok, false);
  assert.deepEqual(result.blockers, ['NO_VERIFIED_LIVE_CANDIDATE']);
  assert.equal(result.request, null);
});

test('buildFirstPickProposalRequest creates a safe dry-run request', () => {
  const result = buildFirstPickProposalRequest({
    verifiedCandidates: [
      {
        fixtureId: '99',
        homeTeam: 'Betis',
        awayTeam: 'Villarreal',
        competition: 'LaLiga',
        minute: 63,
        score: { home: 1, away: 1 },
        radar: {
          recommendedMarkets: [{ market: 'next_goal', selection: 'Betis', odd: 2.2 }],
          marketCoverage: { completeForPick: true }
        }
      }
    ]
  });

  assert.equal(result.ok, true);
  assert.equal(result.request.candidate.fixtureId, '99');
  assert.equal(result.request.candidate.market.market, 'next_goal');
  assert.equal(result.request.publish, false);
  assert.equal(result.request.telegramSend, false);
  assert.equal(result.request.xPublish, false);
  assert.equal(result.request.betting, false);
  assert.equal(result.request.payments, false);
  assert.equal(result.request.humanReviewRequired, true);
});
