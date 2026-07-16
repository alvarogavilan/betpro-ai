import test from 'node:test';
import assert from 'node:assert/strict';
import { buildManualPrivatePickCard } from '../../src/marketing/private-pick-card.js';

const approved = {
  humanReviewApproved: true,
  proposal: {
    status: 'PENDING_HUMAN_REVIEW',
    candidate: {
      homeTeam: 'Home FC',
      awayTeam: 'Away FC',
      market: 'Over 2.5 goals',
      selection: 'Over 2.5',
      odds: 1.91,
      bet365Verified: true
    },
    sportsThesis: 'El ritmo ofensivo, la producción de ocasiones y el contexto competitivo sostienen la selección.',
    historicalContext: { sample: 10 },
    marketAnalysis: { movement: 'stable' },
    committee: { approved: true }
  }
};

test('builds a copy-only private pick card after explicit human approval', () => {
  const result = buildManualPrivatePickCard(approved);
  assert.equal(result.ready, true);
  assert.equal(result.state, 'PRIVATE_PICK_CARD_READY_FOR_MANUAL_COPY');
  assert.match(result.card, /Bet365: 1\.91/);
  assert.equal(result.manualCopyRequired, true);
  assert.equal(result.telegramSendAllowed, false);
  assert.equal(result.externalEffectsExecuted, false);
});

test('blocks a card before human approval', () => {
  const result = buildManualPrivatePickCard({ ...approved, humanReviewApproved: false });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes('HUMAN_APPROVAL_REQUIRED'));
  assert.equal(result.telegramSendAllowed, false);
});

test('blocks unverified Bet365 or incomplete evidence', () => {
  const result = buildManualPrivatePickCard({
    humanReviewApproved: true,
    proposal: {
      ...approved.proposal,
      candidate: { ...approved.proposal.candidate, bet365Verified: false },
      historicalContext: null
    }
  });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes('BET365_VERIFICATION_REQUIRED'));
  assert.ok(result.blockers.includes('HISTORICAL_EVIDENCE_REQUIRED'));
});
