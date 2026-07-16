import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketScanCoverageReport } from '../../src/operations/market-scan-coverage-report.js';

test('does not claim full-market coverage without an independent inventory', () => {
  const result = buildMarketScanCoverageReport({
    source: 'remote',
    events: [
      { competition: 'A', markets: ['1X2'], within24Hours: true, blockers: ['BET365_VERIFICATION_REQUIRED'] }
    ]
  });

  assert.equal(result.coverage.coverageKnown, false);
  assert.equal(result.coverage.completeMarketCoverage, false);
  assert.equal(result.coverage.claimAllowed, false);
  assert.equal(result.counts.bet365Verified, 0);
  assert.equal(result.blockerCounts.BET365_VERIFICATION_REQUIRED, 1);
});

test('reports a reviewable candidate without enabling external effects', () => {
  const result = buildMarketScanCoverageReport({
    source: 'remote',
    totalKnownToday: 2,
    providerReturned: 2,
    events: [
      {
        competition: 'A', markets: ['1X2'], within24Hours: true,
        bet365Verified: true, committeeApproved: true, state: 'PENDING_HUMAN_REVIEW'
      },
      { competition: 'B', markets: ['TOTALS'], within24Hours: true, blockers: ['SPORTING_THESIS_REQUIRED'] }
    ]
  });

  assert.equal(result.state, 'MARKET_SCAN_HAS_REVIEWABLE_CANDIDATE');
  assert.equal(result.coverage.completeMarketCoverage, true);
  assert.equal(result.counts.pendingHumanReview, 1);
  assert.equal(result.safety.telegramAutomaticSending, false);
  assert.equal(result.safety.externalEffectsAllowed, false);
});
