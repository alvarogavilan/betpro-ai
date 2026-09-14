import test from 'node:test';
import assert from 'node:assert/strict';
import { runDirectLivePublication, publishLiveShadowRecord, publicationBlockers, ELIGIBLE_STATES, liveTelegramText, xText } from '../../src/operations/live-direct-publication-policy.js';

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
  async list({ prefix, limit } = {}) {
    const keys = [...this.map.keys()].filter(key => key.startsWith(prefix)).slice(0, limit).map(name => ({ name }));
    return { keys };
  }
}

function baseEnv(overrides = {}) {
  return {
    BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED: 'true',
    BETPRO_TELEGRAM_BOT_TOKEN: 'public-token',
    BETPRO_TELEGRAM_PREMIUM_CHAT_ID: 'premium-chat',
    BETPRO_TELEGRAM_FREE_CHAT_ID: 'free-chat',
    LIVE_KV: new MemoryKV(),
    ...overrides
  };
}

function liveRecord(overrides = {}) {
  return {
    recordId: 'shadow-live-1', state: 'SHADOW_PENDING_HUMAN_REVIEW', fixtureId: 'fx-1',
    market: 'total_goals_live', selection: 'over',
    observedAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(), // 10 minutes old on purpose
    odds: 1.8,
    publication: {
      live: true, status: 'live', homeTeam: 'Sassuolo', awayTeam: 'Parma', market: 'total_goals_live',
      selection: 'over', line: 2.5, odds: 1.8, bet365Verified: true, committeeApproved: true,
      modelProbability: 0.7, expectedValue: 0.1
    },
    ...overrides
  };
}

const freshBet365Revalidator = async () => ({ ok: true, price: 1.85, timestamp: new Date().toISOString(), ageSeconds: 1, impliedProbability: 1 / 1.85, edge: 0.7 - 1 / 1.85, expectedValue: 0.7 * 1.85 - 1, fairOdds: 1 / 0.7, eventId: 'evt-1', checkedAt: new Date().toISOString() });
const staleBet365Revalidator = async () => ({ ok: false, reason: 'EXACT_FRESH_BET365_QUOTE_REQUIRED' });

function fetchImplCountingTelegram() {
  let count = 0;
  const impl = async (url) => {
    if (String(url).includes('/sendMessage')) { count += 1; return new Response(JSON.stringify({ ok: true, result: { message_id: 100 + count, chat: { id: 'dest' } } }), { status: 200, headers: { 'content-type': 'application/json' } }); }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { impl, count: () => count };
}

// 2026-09-14 (real CEO report: "los lives no llegan automáticamente al grupo premium ... lo
// dicho en Twitter y gratis"): two independent production snapshots showed the OLD frozen-
// timestamp freshness check (record.observedAt vs a 60s window) rejected 100% of eligible
// records as LIVE_QUOTE_STALE, because a record legitimately sits in SHADOW_PENDING_HUMAN_REVIEW
// for minutes while awaiting human review. publicationBlockers() must no longer reject a record
// just because it has been sitting there for a while -- freshness is now verified live instead.
test('publicationBlockers no longer rejects a record just for having an old observedAt (that used to be LIVE_QUOTE_STALE)', () => {
  const record = liveRecord(); // observedAt is 10 minutes old
  const blockers = publicationBlockers(record, Date.now());
  assert.ok(!blockers.includes('LIVE_QUOTE_STALE'), `unexpected blockers: ${blockers.join(',')}`);
  assert.deepEqual(blockers, []);
});

test('publicationBlockers still fails closed for a record old enough to almost certainly be from a finished match', () => {
  const record = liveRecord({ observedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString() });
  const blockers = publicationBlockers(record, Date.now());
  assert.ok(blockers.includes('LIVE_RECORD_TOO_OLD_TO_REVALIDATE'));
});

test('a record whose frozen timestamp is old still publishes when a genuinely fresh Bet365 quote is available right now', async () => {
  const env = baseEnv();
  await env.LIVE_KV.put('betpro:shadow:picks:shadow-live-1', JSON.stringify(liveRecord()));
  const telegram = fetchImplCountingTelegram();
  const result = await runDirectLivePublication(env, { nowMs: Date.now(), fetchImpl: telegram.impl, bet365Revalidator: freshBet365Revalidator });
  assert.equal(result.ok, true);
  assert.equal(result.processed, 1);
  assert.equal(result.results[0].ok, true);
  assert.equal(result.funnel.identityAndQualityReady, 1);
  assert.equal(result.funnel.revalidationAttempted, 1);
  assert.equal(result.funnel.revalidationFresh, 1);
  assert.equal(result.funnel.publishedPremium, 1);
  assert.ok(telegram.count() >= 1);
});

test('a record whose live quote genuinely cannot be revalidated fresh right now is NOT published, with the real reason surfaced', async () => {
  const env = baseEnv();
  await env.LIVE_KV.put('betpro:shadow:picks:shadow-live-1', JSON.stringify(liveRecord()));
  const telegram = fetchImplCountingTelegram();
  const result = await runDirectLivePublication(env, { nowMs: Date.now(), fetchImpl: telegram.impl, bet365Revalidator: staleBet365Revalidator });
  assert.equal(result.processed, 1);
  assert.equal(result.results[0].ok, false);
  assert.deepEqual(result.results[0].blockers, ['EXACT_FRESH_BET365_QUOTE_REQUIRED']);
  assert.equal(telegram.count(), 0, 'must never publish without a genuinely fresh quote');
});

test('the published message and persisted record use the freshly revalidated price, not the old stored one', async () => {
  const env = baseEnv();
  await env.LIVE_KV.put('betpro:shadow:picks:shadow-live-1', JSON.stringify(liveRecord({ odds: 1.8 })));
  const telegram = fetchImplCountingTelegram();
  let sentText = null;
  const fetchImpl = async (url, init) => { if (String(url).includes('/sendMessage')) { sentText = JSON.parse(init.body).text; } return telegram.impl(url, init); };
  await runDirectLivePublication(env, { nowMs: Date.now(), fetchImpl, bet365Revalidator: freshBet365Revalidator });
  assert.match(sentText, /1\.85/);
  const stored = JSON.parse(await env.LIVE_KV.get('betpro:shadow:picks:shadow-live-1'));
  assert.equal(stored.publication.odds, 1.85);
});

test('ELIGIBLE_STATES still gates which shadow states are even considered', () => {
  assert.deepEqual(ELIGIBLE_STATES, ['SHADOW_PENDING_HUMAN_REVIEW', 'SHADOW_APPROVED', 'HUMAN_APPROVED', 'HUMAN_APPROVED_TELEGRAM_SENT']);
});

test('publishLiveShadowRecord respects the OTHER quality gates (e.g. below-minimum odds) before ever attempting live revalidation', async () => {
  const env = baseEnv();
  let revalidatorCalled = false;
  const record = liveRecord({ odds: 1.2, publication: { ...liveRecord().publication, odds: 1.2 } });
  const result = await publishLiveShadowRecord(env, 'betpro:shadow:picks:shadow-live-1', record, { bet365Revalidator: async () => { revalidatorCalled = true; return { ok: true, price: 1.2 }; } });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('MINIMUM_ODDS_1_40_REQUIRED'));
  assert.equal(revalidatorCalled, false, 'must not waste a live revalidation call on a record that already fails a static gate');
});

// 2026-09-14 (real CEO report: "no queda claro lo que deberíamos apostar") -- a raw market code
// that literally embeds "over" must never sit next to a genuine "under" selection.
test('liveTelegramText never shows a raw market code that contradicts the real selection', () => {
  const message = liveTelegramText({ publication: { homeTeam: 'Home', awayTeam: 'Away', market: 'total_goals_over_2_5', selection: 'under', line: 2.5, odds: 1.8, modelProbability: 0.7 } });
  assert.match(message, /Total de goles/);
  assert.doesNotMatch(message, /over/i);
  assert.match(message, /Menos de 2\.5/);
});

test('xText (live) never shows a raw market code that contradicts the real selection', () => {
  const post = xText({ publication: { homeTeam: 'Home', awayTeam: 'Away', market: 'total_goals_over_2_5', selection: 'under', line: 2.5, odds: 1.8, modelProbability: 0.7 } });
  assert.match(post, /Total de goles/);
  assert.doesNotMatch(post, /over/i);
  assert.match(post, /Menos de 2\.5/);
});

// 2026-09-14 (real CEO report, still open after the initial revalidation fix: "los lives no
// llegan directos al grupo premium"): three independent production snapshots after that fix all
// showed 12/12 attempted revalidations failing as BET365_LIVE_EVENT_NOT_FOUND. Root cause: the
// current LIVE scan snapshot (which resolveBet365EventId's fast, already-verified match path
// needs) was never read from KV or passed through -- every record was forced through the slower,
// fuzzier live-catalog-fetch-and-match fallback instead.
test('the current LIVE snapshot is read once per run and passed through to the revalidator', async () => {
  const env = baseEnv();
  const snapshotPayload = { verifiedCandidates: [{ fixtureId: 'fx-1', oddsEventId: 'evt-from-snapshot' }] };
  await env.LIVE_KV.put('betpro:live-api:verified-scan-snapshot-v1', JSON.stringify(snapshotPayload));
  await env.LIVE_KV.put('betpro:shadow:picks:shadow-live-1', JSON.stringify(liveRecord()));
  let receivedSnapshot = 'not-called';
  const telegram = fetchImplCountingTelegram();
  await runDirectLivePublication(env, {
    nowMs: Date.now(), fetchImpl: telegram.impl,
    bet365Revalidator: async (_env, snapshot) => { receivedSnapshot = snapshot; return { ok: true, price: 1.85, impliedProbability: 1 / 1.85, edge: 0.1, expectedValue: 0.1, fairOdds: 1.4, ageSeconds: 1 }; }
  });
  assert.deepEqual(receivedSnapshot, snapshotPayload);
});
