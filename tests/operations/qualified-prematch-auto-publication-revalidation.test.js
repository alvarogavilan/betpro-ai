import test from 'node:test';
import assert from 'node:assert/strict';
import { revalidateExactBet365BeforePublish, publishOne, publicationBlockers } from '../../src/operations/qualified-prematch-auto-publication.js';

// 2026-09-16 (real CEO forensic report, P0): "FC Bunyodkor vs Lokomotiv Tashkent... Bet365
// verificada" published Over 2.5 @2.08/2.075, but the CEO could not find that match/price live on
// Bet365 España; separately, a table-tennis pick published "Bet365 Under 92.5" while the CEO
// observed 77.5 live. Root cause: publicationBlockers() only trusts a `bet365Verified` flag
// stamped once at candidate-creation time -- possibly minutes/hours before this cron actually
// sends -- with no re-check of the live quote. This locks in the fix: a real, fail-closed
// revalidation (reusing the already-existing bet365-exact-quote-gate.js /
// rapid-sports-exact-quote-gate.js -- the same gate already used at candidate-creation time,
// mirroring the fix live-direct-publication-policy.js already got on 2026-09-14) runs
// immediately before publish, and blocks the send outright if it fails.

const NOW = Date.parse('2026-09-16T12:00:00.000Z');
function footballRecord(overrides = {}) {
  return {
    recordId: 'rec-bunyodkor', state: 'SHADOW_PENDING_HUMAN_REVIEW', observedAt: new Date(NOW - 60_000).toISOString(),
    publication: {
      homeTeam: 'FC Bunyodkor', awayTeam: 'Lokomotiv Tashkent', competition: 'Uzbekistan Cup',
      market: 'total_goals', selection: 'over', line: 2.5, odds: 2.08, modelProbability: 0.532,
      kickoff: '2026-09-20T15:00:00.000Z', bet365Verified: true, committeeApproved: true, edge: 0.05, expectedValue: 0.08,
      evidence: { historical: { samples: 20 }, sporting: { thesis: 'x' }, market: { bet365Reference: {} } },
      ...overrides
    }
  };
}
function tableTennisRecord(overrides = {}) {
  return {
    recordId: 'rec-tt', state: 'SHADOW_PENDING_HUMAN_REVIEW', observedAt: new Date(NOW - 60_000).toISOString(),
    publication: {
      homeTeam: 'Grmela, Tomas', awayTeam: 'Krenek, Tomas', competition: 'International - TT Cup',
      market: 'Totals', selection: 'Under 92.5', line: 92.5, odds: 1.909, modelProbability: 0.57,
      bet365Verified: true, committeeApproved: true, edge: 0.05, expectedValue: 0.08,
      evidence: { sporting: { sport: 'table_tennis' }, historical: { samples: 136 }, market: {} },
      kickoff: '2026-09-20T15:00:00.000Z',
      ...overrides
    }
  };
}

test('revalidateExactBet365BeforePublish builds the exact football candidate and delegates to the football gate', async () => {
  let received = null;
  const verifier = async (env, candidate) => { received = candidate; return { ok: true, blockers: [] }; };
  const result = await revalidateExactBet365BeforePublish({}, footballRecord(), Date.now(), { exactQuoteVerifier: verifier });
  assert.equal(result.ok, true);
  assert.deepEqual(received, {
    fixtureId: '', homeTeam: 'FC Bunyodkor', awayTeam: 'Lokomotiv Tashkent', kickoff: '2026-09-20T15:00:00.000Z',
    market: 'total_goals', period: 'full_match', selection: 'over', line: 2.5, odds: 2.08, live: false
  });
});

test('revalidateExactBet365BeforePublish routes a table-tennis record to the rapid-sports gate instead', async () => {
  let received = null;
  const verifier = async (env, candidate) => { received = candidate; return { ok: true, blockers: [] }; };
  await revalidateExactBet365BeforePublish({}, tableTennisRecord(), Date.now(), { rapidExactQuoteVerifier: verifier });
  assert.equal(received.sport, 'TABLE_TENNIS');
  assert.equal(received.marketName, 'Totals');
  assert.equal(received.selection, 'Under 92.5');
  assert.equal(received.line, 92.5);
  assert.equal(received.odds, 1.909);
});

test('revalidateExactBet365BeforePublish propagates a real odd-mismatch block instead of trusting the stale candidate price', async () => {
  const verifier = async () => ({ ok: false, blockers: ['BET365_EXACT_ODD_MISMATCH'], currentOdd: 1.62 });
  const result = await revalidateExactBet365BeforePublish({}, footballRecord(), Date.now(), { exactQuoteVerifier: verifier });
  assert.equal(result.ok, false);
  assert.deepEqual(result.blockers, ['BET365_EXACT_ODD_MISMATCH']);
});

test('publishOne blocks the send entirely -- closing the real Bunyodkor-class bug -- when the final revalidation fails, and never touches Telegram/KV delivery keys', async () => {
  const puts = [];
  const env = { LIVE_KV: {
    async get(key) { assert.ok(!key.startsWith('betpro:telegram:prematch-auto:'), 'must never check/send a Telegram delivery key when revalidation is blocked'); return null; },
    async put(key, value) { puts.push(key); }
  } };
  const record = footballRecord();
  const verifier = async () => ({ ok: false, blockers: ['BET365_EXACT_ODD_MISMATCH'] });
  const result = await publishOne(env, 'betpro:shadow:picks:rec-bunyodkor', record, NOW, { exactQuoteVerifier: verifier });
  assert.equal(result.ok, false);
  assert.equal(result.attempted, false);
  assert.deepEqual(result.blockers, ['BET365_EXACT_ODD_MISMATCH']);
  assert.equal(puts.filter(k => k.startsWith('betpro:telegram:')).length, 0);
});

test('publishOne still requires the base publicationBlockers gate before ever reaching revalidation', () => {
  const record = footballRecord({ bet365Verified: undefined });
  delete record.publication.modelProbability;
  const blockers = publicationBlockers(record, NOW);
  assert.ok(blockers.includes('BET365_VERIFICATION_REQUIRED'));
});

// 2026-09-17 (real CEO report: "sigo sin recibir a Telegram los resultados de todos los picks"):
// publishOne() used to always flip the record's state to SHADOW_APPROVED_FOR_BOTH regardless of
// whether the premium Telegram send actually succeeded. That put a record whose original
// announcement failed into automatic-shadow-settlement.js's APPROVED_STATES, so it later got a
// real verdict computed but its result was silently dropped forever (NO_ORIGINAL_PUBLIC_DESTINATION),
// since no successful delivery was ever recorded. This locks in the fix: on a failed premium send,
// the record must stay in SHADOW_PENDING_HUMAN_REVIEW so the very next cron tick retries the real
// send, instead of being handed off to settlement with nothing to notify.
test('publishOne keeps a record retryable (does not fake-approve it) when the premium Telegram send actually fails', async () => {
  const store = new Map();
  const env = {
    LIVE_KV: { async get(key) { return store.has(key) ? store.get(key) : null; }, async put(key, value) { store.set(key, value); } },
    BETPRO_TELEGRAM_PREMIUM_CHAT_ID: '-100999', BETPRO_TELEGRAM_BOT_TOKEN: 'bot-token'
  };
  const originalFetch = globalThis.fetch;
  let telegramCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('api.telegram.org')) {
      telegramCalls += 1;
      if (telegramCalls === 1) return { ok: false, status: 500, json: async () => ({ description: 'Internal Server Error' }) };
      return { ok: true, json: async () => ({ ok: true, result: { message_id: 777, chat: { id: '-100999' } } }) };
    }
    return { ok: false, json: async () => ({}) };
  };
  try {
    const record = footballRecord();
    const key = 'betpro:shadow:picks:rec-bunyodkor';
    const verifier = async () => ({ ok: true, blockers: [], verified: { decimalOdd: 2.08 } });

    const firstAttempt = await publishOne(env, key, record, NOW, { exactQuoteVerifier: verifier });
    assert.equal(firstAttempt.premium.ok, false, 'the mocked first send must actually fail');
    const afterFailure = JSON.parse(store.get(key));
    assert.equal(afterFailure.state, 'SHADOW_PENDING_HUMAN_REVIEW', 'a failed original send must never be treated as approved/delivered');
    assert.equal(afterFailure.humanReviewApproved, undefined, 'must not silently flip approval flags on a failed send');

    const secondAttempt = await publishOne(env, key, afterFailure, NOW + 60_000, { exactQuoteVerifier: verifier });
    assert.equal(secondAttempt.premium.ok, true, 'the next tick must actually retry and succeed once the send works');
    const afterSuccess = JSON.parse(store.get(key));
    assert.equal(afterSuccess.state, 'SHADOW_APPROVED_FOR_BOTH');
    assert.equal(telegramCalls, 2, 'must not have skipped or duplicated the retry');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publishOne proceeds to a normal publish when the final revalidation genuinely passes (no regression)', async () => {
  const store = new Map();
  const env = { LIVE_KV: {
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) { store.set(key, value); }
  } };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('api.telegram.org')) {
      return { ok: true, json: async () => ({ ok: true, result: { message_id: 555, chat: { id: '-100999' } } }) };
    }
    return { ok: false, json: async () => ({}) };
  };
  try {
    const record = { ...footballRecord(), state: 'SHADOW_PENDING_HUMAN_REVIEW', publication: { ...footballRecord().publication, bet365Verified: true, committeeApproved: true, edge: 0.05, expectedValue: 0.08 } };
    store.set('betpro:config:telegram:premium:chat-id', undefined);
    const verifier = async () => ({ ok: true, blockers: [], verified: { decimalOdd: 2.08 } });
    const result = await publishOne(env, 'betpro:shadow:picks:rec-bunyodkor', record, NOW, { exactQuoteVerifier: verifier });
    assert.equal(result.attempted, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
