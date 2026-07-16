import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWatcherCoverageReport } from '../scripts/first-pick-watch-normalize.mjs';

test('reports provider coverage and Bet365 blockers from watcher readiness', () => {
  const result = buildWatcherCoverageReport({
    source: 'remote',
    providerReturned: 2,
    totalKnownToday: 3,
    events: [
      {
        competition: 'League A',
        kickoff: '2026-07-16T14:00:00.000Z',
        markets: ['1X2'],
        blockers: ['BET365_VERIFICATION_REQUIRED']
      },
      {
        competition: 'League B',
        kickoff: '2026-07-16T18:00:00.000Z',
        market: { name: 'TOTALS' },
        odds: { referenceBookmaker: 'bet365', referenceBookmakerVerified: true },
        committee: { approved: false },
        blockers: ['COMMITTEE_APPROVAL_REQUIRED']
      }
    ]
  }, '2026-07-16T08:00:00.000Z');

  assert.equal(result.counts.providerReturned, 2);
  assert.equal(result.counts.totalKnownToday, 3);
  assert.equal(result.counts.within24Hours, 2);
  assert.equal(result.counts.bet365Verified, 1);
  assert.equal(result.coverage.completeMarketCoverage, false);
  assert.equal(result.blockerCounts.BET365_VERIFICATION_REQUIRED, 1);
  assert.equal(result.blockerCounts.COMMITTEE_APPROVAL_REQUIRED, 1);
  assert.equal(result.safety.externalEffectsAllowed, false);
});

test('marks a canonical best pick as reviewable only in the coverage report', () => {
  const result = buildWatcherCoverageReport({
    ready: true,
    source: 'remote',
    bestPick: {
      fixture: { competition: 'League C' },
      market: { name: '1X2' },
      odds: { referenceBookmaker: 'bet365', referenceBookmakerVerified: true },
      committee: { approved: true }
    }
  }, '2026-07-16T08:00:00.000Z');

  assert.equal(result.counts.pendingHumanReview, 1);
  assert.equal(result.counts.bet365Verified, 1);
  assert.equal(result.counts.committeeApproved, 1);
  assert.equal(result.safety.telegramAutomaticSending, false);
  assert.equal(result.safety.xAutomaticPublishing, false);
});
