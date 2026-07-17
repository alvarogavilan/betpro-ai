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
  assert.equal(result.providerIncident.active, false);
  assert.equal(result.safety.externalEffectsExecuted, false);
});

test('preserves concrete blockers when no shadow candidate exists', () => {
  const result = buildWatcherReviewSummary({
    coverage: { counts: { providerReturned: 6, bet365Verified: 0 }, blockerCounts: { BET365_VERIFICATION_REQUIRED: 6 } },
    diagnostic: { blockers: ['BET365_VERIFICATION_REQUIRED'] }
  });
  assert.equal(result.state, 'FIRST_PICK_NOT_READY');
  assert.deepEqual(result.blockers, ['BET365_VERIFICATION_REQUIRED']);
  assert.equal(result.nearestBlocker, 'BET365_VERIFICATION_REQUIRED');
  assert.equal(result.candidate, null);
  assert.equal(result.safety.telegramAutomaticSending, false);
});

test('surfaces the Bet365-first provider gate blocker when the pipeline stops early', () => {
  const result = buildWatcherReviewSummary({
    bet365: {
      ok: false,
      blocker: 'BET365_PROVIDER_CAPABILITY_REQUIRED',
      httpStatus: 403,
      error: 'ODDS_API_IO_AUTH_OR_PLAN_DENIED',
      detail: 'provider access denied',
      safety: { externalEffectsExecuted: false }
    }
  });
  assert.equal(result.state, 'FIRST_PICK_NOT_READY');
  assert.deepEqual(result.blockers, ['BET365_PROVIDER_CAPABILITY_REQUIRED']);
  assert.equal(result.nearestBlocker, 'BET365_PROVIDER_CAPABILITY_REQUIRED');
  assert.equal(result.providerIncident.type, 'AUTH_OR_PLAN_DENIED');
  assert.equal(result.providerIncident.operatorAction, 'VERIFY_ODDS_API_IO_KEY_AND_PLAN');
  assert.equal(result.candidate, null);
  assert.equal(result.safety.externalEffectsExecuted, false);
});

test('classifies a persisted provider cooldown with its automatic retry time', () => {
  const result = buildWatcherReviewSummary({
    bet365: {
      ok: false,
      blocker: 'BET365_PROVIDER_CAPABILITY_REQUIRED',
      httpStatus: 429,
      error: 'ODDS_API_IO_RATE_LIMIT_COOLDOWN',
      detail: 'Provider verification paused after repeated HTTP 429 responses.',
      cooldown: { until: '2026-07-17T18:30:00.000Z', remainingMs: 600000 },
      safety: { externalEffectsExecuted: false }
    }
  });
  assert.equal(result.providerIncident.active, true);
  assert.equal(result.providerIncident.type, 'RATE_LIMIT_COOLDOWN');
  assert.equal(result.providerIncident.retryAt, '2026-07-17T18:30:00.000Z');
  assert.equal(result.providerIncident.retryRemainingMs, 600000);
  assert.equal(result.providerIncident.operatorAction, 'WAIT_FOR_AUTOMATIC_RETRY');
});

test('surfaces the exact intelligence evidence join failure as the nearest blocker', () => {
  const result = buildWatcherReviewSummary({
    diagnostic: {
      stage: 'CONTEXTUAL_PROPOSAL',
      intelligenceEvidence: {
        requested: true,
        joined: 0,
        failed: 3,
        uniqueFixtures: 3,
        errors: [
          {
            eventId: 'event-1',
            error: 'api_football_fixture_match_not_found',
            diagnostics: { target: { homeTeam: 'Home', awayTeam: 'Away' }, rowsReceived: 12 }
          }
        ]
      }
    }
  });
  assert.equal(result.state, 'FIRST_PICK_NOT_READY');
  assert.equal(result.stage, 'CONTEXTUAL_PROPOSAL');
  assert.equal(result.nearestBlocker, 'INTELLIGENCE_EVIDENCE_JOIN_REQUIRED');
  assert.deepEqual(result.blockers, ['INTELLIGENCE_EVIDENCE_JOIN_REQUIRED']);
  assert.equal(result.intelligenceEvidence.joined, 0);
  assert.equal(result.intelligenceEvidence.failed, 3);
  assert.equal(result.intelligenceEvidence.nearestError, 'api_football_fixture_match_not_found');
  assert.equal(result.intelligenceEvidence.errors[0].diagnostics.rowsReceived, 12);
  assert.equal(result.safety.externalEffectsExecuted, false);
});
