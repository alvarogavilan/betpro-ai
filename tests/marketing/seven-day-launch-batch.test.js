import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSevenDayLaunchBatch } from '../../src/marketing/seven-day-launch-batch.js';

test('builds fourteen manual-review launch drafts across seven days', () => {
  const result = buildSevenDayLaunchBatch('2026-07-16T07:00:00.000Z');
  assert.equal(result.ok, true);
  assert.equal(result.state, 'SEVEN_DAY_LAUNCH_BATCH_READY_FOR_HUMAN_REVIEW');
  assert.equal(result.items.length, 14);
  assert.equal(result.items.filter((item) => item.channel === 'X').length, 7);
  assert.equal(result.items.filter((item) => item.channel === 'TELEGRAM_FREE').length, 7);
  assert.equal(result.items.every((item) => item.state === 'PENDING_HUMAN_REVIEW'), true);
  assert.equal(result.items.every((item) => item.humanReviewApproved === false), true);
  assert.equal(result.items.every((item) => item.externalEffectsExecuted === false), true);
  assert.equal(result.items.filter((item) => item.channel === 'X').every((item) => item.content.length <= 280), true);
});

test('keeps every external channel disabled', () => {
  const result = buildSevenDayLaunchBatch();
  assert.equal(result.safety.draftOnly, true);
  assert.equal(result.safety.xAutomaticPublishing, false);
  assert.equal(result.safety.telegramAutomaticSending, false);
  assert.equal(result.safety.externalEffectsAllowed, false);
  assert.equal(result.safety.humanReviewRequired, true);
});
