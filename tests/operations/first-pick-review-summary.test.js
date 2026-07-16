import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFirstPickReviewSummary } from '../../src/operations/first-pick-review-summary.js';

test('shows a verified candidate awaiting human review without external effects', () => {
  const result = buildFirstPickReviewSummary({
    coverage: {
      counts: {
        providerReturned: 12,
        totalKnownToday: 12,
        competitions: 4,
        markets: 3,
        within24Hours: 9,
        bet365Verified: 1,
        committeeApproved: 1,
        pendingHumanReview: 1
      },
      coverage: { completeMarketCoverage: true }
    },
    record: {
      humanReviewApproved: false,
      proposal: {
        status: 'PENDING_HUMAN_REVIEW',
        candidate: {
          homeTeam: 'Home FC',
          awayTeam: 'Away FC',
          market: 'TOTALS',
          selection: 'Over 2.5',
          odds: 1.91,
          bet365Verified: true
        },
        sportsThesis: 'The sporting and market evidence support the selection.',
        committee: { approved: true }
      }
    }
  });

  assert.equal(result.state, 'FIRST_PICK_AWAITING_HUMAN_REVIEW');
  assert.equal(result.candidate.bet365Verified, true);
  assert.equal(result.candidate.humanReviewApproved, false);
  assert.equal(result.coverage.completeMarketCoverage, true);
  assert.equal(result.safety.externalEffectsExecuted, false);
  assert.equal(result.safety.telegramAutomaticSending, false);
});

test('shows concrete blockers when no candidate is ready', () => {
  const result = buildFirstPickReviewSummary({
    coverage: {
      counts: { providerReturned: 20, bet365Verified: 0 },
      blockerCounts: { BET365_VERIFICATION_REQUIRED: 20 },
      coverage: { completeMarketCoverage: false }
    },
    diagnostic: { blockers: ['BET365_VERIFICATION_REQUIRED'] }
  });

  assert.equal(result.state, 'FIRST_PICK_NOT_READY');
  assert.equal(result.candidate, null);
  assert.deepEqual(result.blockers, ['BET365_VERIFICATION_REQUIRED']);
  assert.equal(result.safety.xAutomaticPublishing, false);
  assert.equal(result.safety.automaticBetting, false);
});
