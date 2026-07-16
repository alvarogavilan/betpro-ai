import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWatcherReviewSummary } from '../scripts/first-pick-watch-summary.mjs';

test('surfaces a persisted verified candidate awaiting human review', () => {
  const result = buildWatcherReviewSummary({
    coverage: { counts: { providerReturned: 8, bet365Verified: 1, committeeApproved: 1, pendingHumanReview: 1 }, coverage: { completeMarketCoverage: true } },
    shadow: {
      record: {
        humanReviewApproved: false,
        proposal: {
          status: 'PENDING_HUMAN_REVIEW',
          candidate: { homeTeam: 'Home FC', awayTeam: 'Away FC', market: 'TOTALS', selection: 'Over 2.5', odds: 1.91, bet365Verified: true },
          sportsThesis: 'Historical, sporting and market evidence support review.',
          committee: { approved: true }
        }
      }
    }
  });
  assert.equal(result.state, 'FIRST_PICK_AWAITING_HUMAN_REVIEW');
  assert.equal(result.candidate.bet365Verified, true);
  assert.equal(result.safety.externalEffectsExecuted, false);
});

test('preserves concrete blockers when no shadow candidate exists', () => {
  const result = buildWatcherReviewSummary({
    coverage: { counts: { providerReturned: 6, bet365Verified: 0 }, blockerCounts: { BET365_VERIFICATION_REQUIRED: 6 } },
    diagnostic: { blockers: ['BET365_VERIFICATION_REQUIRED'] }
  });
  assert.equal(result.state, 'FIRST_PICK_NOT_READY');
  assert.deepEqual(result.blockers, ['BET365_VERIFICATION_REQUIRED']);
  assert.equal(result.candidate, null);
  assert.equal(result.safety.telegramAutomaticSending, false);
});
