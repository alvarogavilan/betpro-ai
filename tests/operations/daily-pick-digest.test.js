import test from 'node:test';
import assert from 'node:assert/strict';
import { settledPicksForDay, dailyDigestTelegramText, dailyDigestXText, runDailyPickDigestCycle, madridDate, previousMadridDate } from '../../src/operations/daily-pick-digest.js';

// 2026-09-15 (real CEO report: "al final de cada día... que aparezcan todos los picks del día,
// junto a las unidades sumadas o perdidas... y al final una frase motivadora... para... distinguir
// donde empiezan los nuevos picks del día siguiente"). One digest per Madrid day, covering only
// picks that were actually shown publicly and settled, never the ones held back as analysis-only.

function kv(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, value) { map.set(key, String(value)); },
    async list({ prefix, limit } = {}) { return { keys: [...map.keys()].filter(k => k.startsWith(prefix)).slice(0, limit || 1000).map(name => ({ name })), list_complete: true }; }
  };
}
function wonRecord(id, settledAtIso, odds = 1.9, fixtureId = id) {
  return {
    recordId: id, fixtureId, createdAt: settledAtIso, state: 'SETTLED', odds,
    publication: { homeTeam: 'A', awayTeam: 'B', market: 'total_goals', selection: 'over', line: 2.5, odds },
    delivery: { publicFanout: [{ channel: 'premium', ok: true, messageId: 111 }] },
    settlement: { settled: true, outcome: 'WON', settledAt: settledAtIso, capturedOdds: odds }
  };
}
function lostRecord(id, settledAtIso, odds = 1.9, fixtureId = id) {
  const r = wonRecord(id, settledAtIso, odds, fixtureId);
  r.settlement.outcome = 'LOST';
  return r;
}
function undeliveredAnalysisOnlyRecord(id, settledAtIso) {
  return {
    recordId: id, state: 'SETTLED',
    publication: { homeTeam: 'C', awayTeam: 'D', market: 'match_winner', selection: 'home' },
    settlement: { settled: true, outcome: 'WON', settledAt: settledAtIso, capturedOdds: 1.5 }
  };
}

test('settledPicksForDay only returns publicly-delivered records settled on the given Madrid day', async () => {
  const env = { LIVE_KV: kv({
    'betpro:shadow:picks:a': JSON.stringify(wonRecord('a', '2026-09-14T20:00:00.000Z')),
    'betpro:shadow:picks:b': JSON.stringify(lostRecord('b', '2026-09-14T19:00:00.000Z')),
    'betpro:shadow:picks:c': JSON.stringify(wonRecord('c', '2026-09-15T01:00:00.000Z')), // next Madrid day
    'betpro:shadow:picks:d': JSON.stringify(undeliveredAnalysisOnlyRecord('d', '2026-09-14T21:00:00.000Z')) // never delivered
  }) };
  const records = await settledPicksForDay(env, '2026-09-14');
  assert.deepEqual(records.map(r => r.recordId), ['b', 'a']);
});

test('settledPicksForDay collapses duplicate shadow records for the same real fixture+market+selection into one (real CEO report: "de los cuales 3 picks es el mismo")', async () => {
  const env = { LIVE_KV: kv({
    'betpro:shadow:picks:x1': JSON.stringify({ ...wonRecord('x1', '2026-09-14T19:00:00.000Z', 1.9, 'torpedo-torkasi-fixture'), createdAt: '2026-09-14T18:00:00.000Z' }),
    'betpro:shadow:picks:x2': JSON.stringify({ ...wonRecord('x2', '2026-09-14T19:05:00.000Z', 1.9, 'torpedo-torkasi-fixture'), createdAt: '2026-09-14T17:00:00.000Z' }),
    'betpro:shadow:picks:x3': JSON.stringify({ ...wonRecord('x3', '2026-09-14T19:10:00.000Z', 1.9, 'torpedo-torkasi-fixture'), createdAt: '2026-09-14T18:30:00.000Z' }),
    'betpro:shadow:picks:y1': JSON.stringify(wonRecord('y1', '2026-09-14T20:00:00.000Z', 1.9, 'different-fixture'))
  }) };
  const records = await settledPicksForDay(env, '2026-09-14');
  assert.equal(records.length, 2);
  assert.deepEqual(records.map(r => r.recordId).sort(), ['x2', 'y1']); // x2 is the earliest-created of the three duplicates, so it's the one kept
});

test('dailyDigestTelegramText lists every pick, tallies units, and marks the day boundary', () => {
  const records = [wonRecord('a', '2026-09-14T20:00:00.000Z'), lostRecord('b', '2026-09-14T22:00:00.000Z', 2.0)];
  const message = dailyDigestTelegramText('2026-09-14', records);
  assert.match(message, /CIERRE DEL DÍA/);
  assert.match(message, /Ganadas: 1/);
  assert.match(message, /Perdidas: 1/);
  assert.match(message, /FIN DEL DÍA/);
  assert.match(message, /empiezan los picks de mañana/);
});

test('dailyDigestTelegramText handles a day with no settled picks without fabricating any', () => {
  const message = dailyDigestTelegramText('2026-09-14', []);
  assert.match(message, /Sin picks liquidados hoy/);
  assert.match(message, /Ganadas: 0/);
});

test('dailyDigestXText stays within the 280 character limit', () => {
  const records = [wonRecord('a', '2026-09-14T20:00:00.000Z'), lostRecord('b', '2026-09-14T22:00:00.000Z')];
  const content = dailyDigestXText('2026-09-14', records);
  assert.ok(content.length <= 280);
  assert.match(content, /CIERRE DEL DÍA/);
});

test('runDailyPickDigestCycle is idempotent: a second run for the same day does not re-send', async () => {
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1, chat: { id: body.chat_id } } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const env = {
    LIVE_KV: kv({ 'betpro:shadow:picks:a': JSON.stringify(wonRecord('a', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())) }),
    BETPRO_DAILY_DIGEST_ENABLED: 'true', TELEGRAM_BOT_TOKEN: 'test-token', BETPRO_TELEGRAM_FREE_CHAT_ID: 'free-chat', BETPRO_TELEGRAM_PREMIUM_CHAT_ID: 'premium-chat'
  };
  const first = await runDailyPickDigestCycle(env, { nowMs: Date.now(), fetchImpl });
  assert.equal(first.ok, true);
  assert.equal(first.skipped, undefined);
  assert.equal(first.telegram.ok, true);
  const second = await runDailyPickDigestCycle(env, { nowMs: Date.now(), fetchImpl });
  assert.equal(second.skipped, true);
  assert.equal(second.reason, 'ALREADY_PUBLISHED_FOR_DATE');
});

test('runDailyPickDigestCycle is disabled by default without the feature flag', async () => {
  const env = { LIVE_KV: kv() };
  const result = await runDailyPickDigestCycle(env, { nowMs: Date.now() });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'DAILY_DIGEST_DISABLED');
});

test('madridDate/previousMadridDate compute distinct consecutive calendar days', () => {
  const nowMs = Date.parse('2026-09-15T10:00:00.000Z');
  assert.equal(madridDate(nowMs), '2026-09-15');
  assert.equal(previousMadridDate(nowMs), '2026-09-14');
});
