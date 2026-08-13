import test from 'node:test';
import assert from 'node:assert/strict';
import { handleShadowPickHistoryAdmin } from '../../src/operations/shadow-pick-history-admin.js';

// 2026-08-13: a real governed scan-now cycle (post-#1029) reported a stuck candidate's
// privateReview failing with the bare code TELEGRAM_SEND_FAILED, with no way to tell whether
// Telegram itself rejected the send (bad chat, blocked bot, malformed message) from any other
// failure -- pick-review-handoff.js already computes and persists the real
// httpStatus/errorCode/description onto record.telegram.lastNotificationErrorDetail, but this
// read-only history endpoint silently dropped it. This test locks in that the diagnostic detail
// (never the token or chat ID) survives to the API response.
function baseRecord(overrides = {}) {
  return {
    recordId: 'rec-1',
    state: 'SHADOW_PENDING_HUMAN_REVIEW',
    createdAt: '2026-08-13T07:00:00.000Z',
    fixtureId: 'fx-1',
    market: '1X2',
    selection: 'HOME',
    odds: 1.9,
    publication: { homeTeam: 'Team A', awayTeam: 'Team B' },
    ...overrides
  };
}

test('shadow pick history exposes real Telegram send-failure diagnostics without leaking chat/token', async () => {
  const record = baseRecord({
    telegram: {
      sent: false,
      reviewRequested: false,
      notificationStatus: 'NOTIFICATION_FAILED',
      lastNotificationError: 'TELEGRAM_SEND_FAILED',
      lastNotificationErrorDetail: { code: 'TELEGRAM_SEND_FAILED', httpStatus: 400, errorCode: 400, description: 'Bad Request: chat not found' },
      reviewChatId: 'super-secret-chat-id'
    }
  });
  const env = {
    BETPRO_ADMIN_TOKEN: 'test-admin-token',
    LIVE_KV: {
      async list() { return { keys: [{ name: 'betpro:shadow:picks:rec-1' }] }; },
      async get(key) { return key === 'betpro:shadow:picks:rec-1' ? JSON.stringify(record) : null; }
    }
  };
  const request = new Request('https://example.com/api/admin/picks/history', { headers: { 'x-admin-token': 'test-admin-token' } });
  const response = await handleShadowPickHistoryAdmin(request, env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.results.length, 1);
  assert.deepEqual(body.results[0].telegram, {
    sent: false,
    reviewRequested: false,
    notificationStatus: 'NOTIFICATION_FAILED',
    lastNotificationError: 'TELEGRAM_SEND_FAILED',
    lastNotificationErrorDetail: { code: 'TELEGRAM_SEND_FAILED', httpStatus: 400, errorCode: 400, description: 'Bad Request: chat not found' }
  });
  const serialized = JSON.stringify(body);
  assert.ok(!serialized.includes('super-secret-chat-id'), 'must never expose the real chat id');
});

test('shadow pick history reports null Telegram diagnostics when a record never attempted a send', async () => {
  const record = baseRecord();
  const env = {
    BETPRO_ADMIN_TOKEN: 'test-admin-token',
    LIVE_KV: {
      async list() { return { keys: [{ name: 'betpro:shadow:picks:rec-1' }] }; },
      async get(key) { return key === 'betpro:shadow:picks:rec-1' ? JSON.stringify(record) : null; }
    }
  };
  const request = new Request('https://example.com/api/admin/picks/history', { headers: { 'x-admin-token': 'test-admin-token' } });
  const response = await handleShadowPickHistoryAdmin(request, env);
  const body = await response.json();
  assert.deepEqual(body.results[0].telegram, {
    sent: false,
    reviewRequested: false,
    notificationStatus: null,
    lastNotificationError: null,
    lastNotificationErrorDetail: null
  });
});
