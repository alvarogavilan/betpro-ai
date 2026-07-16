import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDistributionStaging } from '../../src/distribution/pick-distribution-staging.js';

function pick(overrides = {}) {
  return {
    pickId: 'pick-1',
    fixtureId: 'fixture-1',
    homeTeam: 'Home FC',
    awayTeam: 'Away FC',
    market: 'TOTAL_GOALS',
    selection: 'Over 2.5',
    odds: 1.91,
    status: 'PENDING_HUMAN_REVIEW',
    evidenceHash: 'sha256:test',
    thesis: 'Both teams generate sustained attacking volume, concede high-quality chances and retain verified market value at the observed Bet365 price.',
    bet365Verified: true,
    externalEffectsExecuted: false,
    ...overrides
  };
}

test('stages Telegram and X copy without enabling publication', () => {
  const result = buildDistributionStaging({ pick: pick() });
  assert.equal(result.ok, true);
  assert.equal(result.state, 'STAGED_FOR_HUMAN_REVIEW');
  assert.equal(result.channels.telegramFree.enabled, false);
  assert.equal(result.channels.x.enabled, false);
  assert.equal(result.safety.canPublish, false);
  assert.equal(result.safety.humanReviewRequired, true);
});

test('blocks unverified Bet365 picks', () => {
  const result = buildDistributionStaging({ pick: pick({ bet365Verified: false }) });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('BET365_VERIFICATION_REQUIRED'));
});

test('blocks any attempt to publish from staging', () => {
  const result = buildDistributionStaging({ pick: pick(), telegramSend: true });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('PUBLISHING_DISABLED'));
});

test('blocks premature approval metadata', () => {
  const result = buildDistributionStaging({ pick: pick(), approval: { approved: true, approvedBy: 'system' } });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('LIVE_APPROVAL_NOT_ACCEPTED_IN_STAGING'));
  assert.ok(result.blockers.includes('APPROVER_MUST_BE_EMPTY_IN_STAGING'));
});
