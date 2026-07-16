import test from 'node:test';
import assert from 'node:assert/strict';
import { bridgeShadowRecordToDistribution } from '../../src/distribution/shadow-to-multichannel-bridge.js';

function record(overrides = {}) {
  return {
    id: 'shadow-1',
    state: 'SHADOW_PENDING_HUMAN_REVIEW',
    evidenceHash: 'sha256:verified',
    bet365Verified: true,
    safety: {
      externalEffectsExecuted: false,
      humanReviewRequired: true
    },
    proposal: {
      status: 'PENDING_HUMAN_REVIEW',
      sportsThesis: 'Both teams sustain attacking volume, concede quality chances and retain verified market value at the observed Bet365 price.',
      candidate: {
        fixtureId: 'fixture-1',
        homeTeam: 'Home FC',
        awayTeam: 'Away FC',
        market: 'TOTAL_GOALS',
        selection: 'Over 2.5',
        odds: 1.91,
        bet365Verified: true
      }
    },
    ...overrides
  };
}

test('bridges a valid shadow record into Telegram and X drafts', () => {
  const result = bridgeShadowRecordToDistribution({ record: record() });
  assert.equal(result.ok, true);
  assert.equal(result.state, 'MULTICHANNEL_DRAFTS_STAGED');
  assert.equal(result.channels.telegramFree.enabled, false);
  assert.equal(result.channels.x.enabled, false);
  assert.equal(result.releaseGate.requiresHumanApproval, true);
});

test('fails closed for a non-shadow pending state', () => {
  const result = bridgeShadowRecordToDistribution({ record: record({ state: 'APPROVED' }) });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('SHADOW_PENDING_HUMAN_REVIEW_REQUIRED'));
});

test('fails closed if external effects were already executed', () => {
  const result = bridgeShadowRecordToDistribution({
    record: record({ safety: { externalEffectsExecuted: true, humanReviewRequired: true } })
  });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('EXTERNAL_EFFECTS_ALREADY_EXECUTED'));
});
