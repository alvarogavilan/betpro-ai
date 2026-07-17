import test from 'node:test';
import assert from 'node:assert/strict';
import { publishApprovedToTelegram, validateApprovedPublication } from '../../src/marketing/controlled-social-publisher.js';

const approved = (overrides = {}) => ({
  channels: ['TELEGRAM'],
  state: 'PENDING_HUMAN_REVIEW',
  content: 'Pick revisado y aprobado.',
  humanReviewApproved: true,
  approvedBy: 'CEO',
  approvalReference: 'approval-1',
  evidenceReference: 'shadow-1',
  externalEffectsExecuted: false,
  ...overrides
});

const telegramEnv = {
  BETPRO_TELEGRAM_BOT_TOKEN: 'test-token',
  BETPRO_TELEGRAM_FREE_CHANNEL_ID: '@betpro_free'
};

test('blocks publication without pending review, approval and credentials', () => {
  const result = validateApprovedPublication(approved({ state: 'DRAFT', humanReviewApproved: false }), {});
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('PENDING_HUMAN_REVIEW_REQUIRED'));
  assert.ok(result.blockers.includes('HUMAN_APPROVAL_REQUIRED'));
  assert.ok(result.blockers.includes('TELEGRAM_BOT_TOKEN_REQUIRED'));
  assert.ok(result.blockers.includes('TELEGRAM_FREE_CHANNEL_ID_REQUIRED'));
});

test('accepts an evidence-bound approved Telegram publication', () => {
  const result = validateApprovedPublication(approved(), telegramEnv);
  assert.equal(result.ok, true);
  assert.deepEqual(result.blockers, []);
});

test('publishes approved content to Telegram and returns an audit result', async () => {
  let request = null;
  const result = await publishApprovedToTelegram(approved(), telegramEnv, {
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 42 } }) };
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.externalEffectsExecuted, true);
  assert.equal(result.messageId, 42);
  assert.match(request.url, /api\.telegram\.org/);
});
