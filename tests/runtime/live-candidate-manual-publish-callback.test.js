import test from 'node:test';
import assert from 'node:assert/strict';
import { handleManualLivePublishCallback, manualCandidateKey } from '../../src/runtime/live-candidate-manual-publish.js';
import { settlementDestinations } from '../../src/operations/automatic-shadow-settlement.js';

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
}

function baseEnv(overrides = {}) {
  return {
    BETPRO_ADMIN_TOKEN: 'secret',
    PRIVATE_BOT_TOKEN: 'private-token',
    PRIVATE_CHAT_ID: 'ceo-chat',
    BETPRO_TELEGRAM_BOT_TOKEN: 'public-token',
    BETPRO_TELEGRAM_PREMIUM_CHAT_ID: 'premium-chat',
    BETPRO_TELEGRAM_FREE_CHAT_ID: 'free-chat',
    LIVE_KV: new MemoryKV(),
    ...overrides
  };
}

function storedCandidate(overrides = {}) {
  return {
    visible: true, fixtureId: 'fx-sassuolo-1', homeTeam: 'Sassuolo', awayTeam: 'Parma',
    market: 'total_goals_live', selection: 'over', line: 2.5, period: 'live',
    scoreline: '1-0', minute: 55, modelProbability: 0.7, shadowRecordId: 'shadow-sassuolo-1',
    bet365: { verified: true, price: 1.8, ageSeconds: 3, timestamp: new Date().toISOString() },
    ...overrides
  };
}

const fixtureRevalidator = async () => ({ ok: true, aligned: true, minute: 55, scoreline: '1-0', status: '2H', checkedAt: new Date().toISOString() });
const bet365Revalidator = async () => ({ ok: true, eventId: 'evt-1', price: 1.8, timestamp: new Date().toISOString(), ageSeconds: 2, impliedProbability: 1 / 1.8, edge: 0.7 - 1 / 1.8, expectedValue: 0.7 * 1.8 - 1, fairOdds: 1 / 0.7, checkedAt: new Date().toISOString(), eventResolutionSource: 'live_catalog_recovery' });

function approveCallbackRequest(callbackQueryId, action = 'p') {
  return new Request('https://example.test/api/telegram/pick-review-webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      callback_query: {
        id: callbackQueryId,
        data: `ceopub:${action}:cand-1:will-be-replaced`,
        from: { id: 'ceo-user' },
        message: { message_id: 42, chat: { id: 'ceo-chat' } }
      }
    })
  });
}

async function signedRequest(env, callbackQueryId, action = 'p') {
  // Re-derive the real HMAC the handler expects instead of hand-rolling one, by importing the
  // same signing primitive indirectly: build the keyboard once and reuse its callback_data.
  const { buildManualPublishKeyboard } = await import('../../src/runtime/live-candidate-manual-publish.js');
  const keyboard = await buildManualPublishKeyboard(env.BETPRO_ADMIN_TOKEN, 'cand-1');
  const button = keyboard.inline_keyboard.flat().find(b => b.callback_data.startsWith(`ceopub:${action}:`));
  const request = approveCallbackRequest(callbackQueryId, action);
  const body = await request.clone().json();
  body.callback_query.data = button.callback_data;
  return new Request('https://example.test/api/telegram/pick-review-webhook', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

let telegramSendCount = 0;
function fetchImplCountingTelegram() {
  telegramSendCount = 0;
  return async (url) => {
    if (String(url).includes('/sendMessage')) { telegramSendCount += 1; return new Response(JSON.stringify({ ok: true, result: { message_id: 900 + telegramSendCount, chat: { id: 'premium-chat' } } }), { status: 200, headers: { 'content-type': 'application/json' } }); }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

// 2026-09-13 (real CEO report: "el de sassuolo lo has repetido 5 veces en el premium"): Telegram
// redelivers an unanswered callback_query, and the OLD per-action audit-key dedup was only marked
// 'completed' after two sequential external revalidation calls plus the sends themselves finished
// -- a multi-second window in which a redelivered callback found nothing yet and ran the whole
// publish again. Claiming callback_query.id as the very first KV write closes that race.
test('a redelivered callback_query.id (Telegram retry) is rejected before any revalidation or resend work happens', async () => {
  const env = baseEnv();
  await env.LIVE_KV.put(manualCandidateKey('cand-1'), JSON.stringify(storedCandidate()));
  const fetchImpl = fetchImplCountingTelegram();

  const first = await signedRequest(env, 'retry-storm-1', 'p');
  const firstResponse = await handleManualLivePublishCallback(first, env, { fetchImpl, fixtureRevalidator, bet365Revalidator });
  const firstBody = await firstResponse.json();
  assert.equal(firstBody.ok, true);
  assert.equal(telegramSendCount, 1);

  // Simulate Telegram redelivering the SAME callback_query (same id) again -- as if the first
  // invocation had been slow enough for Telegram's own retry to fire mid-flight.
  const retry = await signedRequest(env, 'retry-storm-1', 'p');
  const retryResponse = await handleManualLivePublishCallback(retry, env, { fetchImpl, fixtureRevalidator, bet365Revalidator });
  const retryBody = await retryResponse.json();
  assert.equal(retryBody.ok, true);
  assert.equal(retryBody.duplicate, true);
  assert.equal(retryBody.reason, 'CALLBACK_ALREADY_CLAIMED');
  assert.equal(telegramSendCount, 1, 'the retried callback must not send a second Telegram message');
});

test('two DIFFERENT callback_query ids for the same candidate are each processed independently (claim is per-tap, not per-candidate)', async () => {
  const env = baseEnv();
  await env.LIVE_KV.put(manualCandidateKey('cand-1'), JSON.stringify(storedCandidate()));
  const fetchImpl = fetchImplCountingTelegram();
  const revalidate = await signedRequest(env, 'tap-revalidate', 'r');
  const revalidateResponse = await handleManualLivePublishCallback(revalidate, env, { fetchImpl, fixtureRevalidator, bet365Revalidator });
  assert.equal((await revalidateResponse.json()).revalidated, true);
  const approve = await signedRequest(env, 'tap-approve', 'p');
  const approveResponse = await handleManualLivePublishCallback(approve, env, { fetchImpl, fixtureRevalidator, bet365Revalidator });
  const approveBody = await approveResponse.json();
  assert.equal(approveBody.ok, true);
  assert.equal(approveBody.duplicate, undefined);
  assert.equal(telegramSendCount, 1);
});

// 2026-09-13 (real CEO report: "no has enviado el veredicto de los picks"): the manual button flow
// used to only ever write its own audit blob, never the actual Shadow Ledger record that
// automatic-shadow-settlement.js's successfulTelegramDeliveries()/settlementDestinations() read --
// so a pick approved through these buttons could never receive a WON/LOST/PUSH verdict.
test('approving via the PREMIUM button persists a delivery receipt onto the real Shadow Ledger record, not just the audit blob', async () => {
  const env = baseEnv();
  await env.LIVE_KV.put(manualCandidateKey('cand-1'), JSON.stringify(storedCandidate()));
  const shadowRecord = { recordId: 'shadow-sassuolo-1', state: 'SHADOW_APPROVED_FOR_BOTH', market: 'total_goals_live', selection: 'over', publication: { homeTeam: 'Sassuolo', awayTeam: 'Parma', market: 'total_goals_live', selection: 'over', line: 2.5 } };
  await env.LIVE_KV.put('betpro:shadow:picks:shadow-sassuolo-1', JSON.stringify(shadowRecord));
  const fetchImpl = fetchImplCountingTelegram();

  const request = await signedRequest(env, 'tap-premium-1', 'p');
  const response = await handleManualLivePublishCallback(request, env, { fetchImpl, fixtureRevalidator, bet365Revalidator });
  const body = await response.json();
  assert.equal(body.ok, true);

  const updatedRaw = await env.LIVE_KV.get('betpro:shadow:picks:shadow-sassuolo-1');
  const updated = JSON.parse(updatedRaw);
  assert.ok(Array.isArray(updated.delivery?.publicFanout));
  const premiumReceipt = updated.delivery.publicFanout.find(item => item.channel === 'premium');
  assert.equal(premiumReceipt?.ok, true);
  assert.ok(premiumReceipt.messageId);

  // This is the real, direct proof the fix closes the settlement gap: the settlement module's own
  // destination-discovery function must now actually find this delivery.
  assert.deepEqual(settlementDestinations(updated), ['premium']);
});

test('discarding a candidate never touches the Shadow Ledger record', async () => {
  const env = baseEnv();
  await env.LIVE_KV.put(manualCandidateKey('cand-1'), JSON.stringify(storedCandidate()));
  const shadowRecord = { recordId: 'shadow-sassuolo-1', state: 'SHADOW_PENDING_HUMAN_REVIEW' };
  await env.LIVE_KV.put('betpro:shadow:picks:shadow-sassuolo-1', JSON.stringify(shadowRecord));
  const request = await signedRequest(env, 'tap-discard-1', 'd');
  const response = await handleManualLivePublishCallback(request, env, { fetchImpl: fetchImplCountingTelegram(), fixtureRevalidator, bet365Revalidator });
  assert.equal((await response.json()).discarded, true);
  const stillRaw = await env.LIVE_KV.get('betpro:shadow:picks:shadow-sassuolo-1');
  assert.deepEqual(JSON.parse(stillRaw), shadowRecord);
});
