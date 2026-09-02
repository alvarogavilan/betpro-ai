const test = require('node:test');
const assert = require('node:assert/strict');
const { deliverPendingRecord } = require('../../src/orchestration/pick-review-handoff');

function kv() {
  const store = new Map();
  return {
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) { store.set(key, value); },
    _store: store
  };
}

// Each record fixture below carries a real publication.kickoff so it clears
// pendingReviewFreshness()'s PREMATCH window gate (#565) before reaching the Telegram delivery
// path this test exists to exercise -- without it deliverPendingRecord short-circuits with
// skipped:'pending_review_not_fresh' before ever calling loaded.sendPendingReviewTelegram.
//
// Real production evidence (issue #254, autonomous controller): privateReview.error kept
// reporting the bare code "TELEGRAM_SEND_FAILED" on every cycle with no way to tell a bad
// bot token apart from a wrong chat id or a bot blocked by the user. sendPendingReviewTelegram
// already receives Telegram's own httpStatus/errorCode/description (see
// private-telegram-pick-admin.js's sendPrivateTelegram) -- this asserts that detail actually
// survives both the returned status and the persisted Shadow Ledger record instead of being
// silently dropped down to the generic code.
test('a real Telegram send failure keeps its httpStatus/errorCode/description in both the returned status and the persisted record', async () => {
  const LIVE_KV = kv();
  const key = 'shadow:record:r1';
  const record = { recordId: 'r1', state: 'SHADOW_PENDING_HUMAN_REVIEW', telegram: {}, publication: { kickoff: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString() } };
  const loaded = {
    sendPendingReviewTelegram: async () => ({
      ok: false,
      error: 'TELEGRAM_SEND_FAILED',
      httpStatus: 400,
      errorCode: 400,
      detail: 'Bad Request: chat not found'
    })
  };
  const result = await deliverPendingRecord({ env: { LIVE_KV }, record, key, loaded, safety: {} });

  assert.equal(result.ok, false);
  assert.equal(result.error, 'TELEGRAM_SEND_FAILED');
  assert.deepEqual(result.errorDetail, { code: 'TELEGRAM_SEND_FAILED', httpStatus: 400, errorCode: 400, description: 'Bad Request: chat not found' });

  const persisted = JSON.parse(await LIVE_KV.get(key));
  assert.equal(persisted.telegram.notificationStatus, 'NOTIFICATION_FAILED');
  assert.equal(persisted.telegram.lastNotificationError, 'TELEGRAM_SEND_FAILED');
  assert.deepEqual(persisted.telegram.lastNotificationErrorDetail, { code: 'TELEGRAM_SEND_FAILED', httpStatus: 400, errorCode: 400, description: 'Bad Request: chat not found' });
  assert.equal(persisted.auditTrail.at(-1).httpStatus, 400);
  assert.equal(persisted.auditTrail.at(-1).errorCode, 400);
});

test('a failure with no Telegram-side detail still persists a well-formed diagnostics object instead of throwing', async () => {
  const LIVE_KV = kv();
  const key = 'shadow:record:r2';
  const record = { recordId: 'r2', state: 'SHADOW_PENDING_HUMAN_REVIEW', telegram: {}, publication: { kickoff: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString() } };
  const loaded = { sendPendingReviewTelegram: async () => ({ ok: false, error: 'PRIVATE_REVIEW_DESTINATION_REQUIRED' }) };
  const result = await deliverPendingRecord({ env: { LIVE_KV }, record, key, loaded, safety: {} });

  assert.equal(result.error, 'PRIVATE_REVIEW_DESTINATION_REQUIRED');
  assert.deepEqual(result.errorDetail, { code: 'PRIVATE_REVIEW_DESTINATION_REQUIRED', httpStatus: null, errorCode: null, description: null });
});

test('a successful send still reports ok with no leftover error diagnostics', async () => {
  const LIVE_KV = kv();
  const key = 'shadow:record:r3';
  const record = { recordId: 'r3', state: 'SHADOW_PENDING_HUMAN_REVIEW', telegram: {}, publication: { kickoff: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString() } };
  const loaded = { sendPendingReviewTelegram: async () => ({ ok: true, messageId: 55, chatId: 'chat-1' }) };
  const result = await deliverPendingRecord({ env: { LIVE_KV }, record, key, loaded, safety: {} });

  assert.equal(result.ok, true);
  assert.equal(result.messageId, 55);
  assert.equal(result.errorDetail, undefined);
});
