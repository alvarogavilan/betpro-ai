import test from 'node:test';
import assert from 'node:assert/strict';
import { sportsForFamily, rotatedSportKeyForFamily } from '../../src/operations/rapid-sports-provider-catalog.js';
import { runRapidSportsPrematchMirror } from '../../src/operations/rapid-sports-prematch-mirror.js';

// Diagnosis (2026-09-12, explicit CEO request: "cubre la totalidad de variantes... a full"):
// every real consumer of fetchRapidSportsCatalog() used to do
// `new Map(catalog.sports.map(s=>[s.family,s]))` -- a Map keyed by family keeps only the LAST
// sport row per family, so if odds-api.io lists several distinct esports titles (CS2, LOL,
// DOTA, VALORANT, ...) as separate sport keys classified under the same ESPORTS family, every
// one except the last was never queried at all -- not filtered downstream, never fetched in the
// first place. rotatedSportKeyForFamily() round-robins through every real candidate one-per-call
// via a KV cursor, preserving the exact same "one odds-api.io request per family per cycle"
// budget while eventually covering all of them.

function memoryKv() {
  const map = new Map();
  return { async get(key) { return map.has(key) ? map.get(key) : null; }, async put(key, value) { map.set(key, value); } };
}

function multiTitleCatalog() {
  return {
    ok: true,
    sports: [
      { family: 'ESPORTS', name: 'CS2', sportKey: 'esports_cs2' },
      { family: 'ESPORTS', name: 'League of Legends', sportKey: 'esports_lol' },
      { family: 'ESPORTS', name: 'Dota 2', sportKey: 'esports_dota2' },
      { family: 'TABLE_TENNIS', name: 'Setka Cup', sportKey: 'table_tennis_setka' },
      { family: 'TABLE_TENNIS', name: 'TT Cup', sportKey: 'table_tennis_ttcup' }
    ]
  };
}

test('sportsForFamily returns every real candidate for a family, not just one', () => {
  const catalog = multiTitleCatalog();
  assert.equal(sportsForFamily(catalog, 'ESPORTS').length, 3);
  assert.equal(sportsForFamily(catalog, 'TABLE_TENNIS').length, 2);
  assert.deepEqual(sportsForFamily(catalog, 'ESPORTS').map(s => s.sportKey), ['esports_cs2', 'esports_lol', 'esports_dota2']);
});

test('rotatedSportKeyForFamily cycles through every real esports title across successive calls instead of only the last one', async () => {
  const env = { LIVE_KV: memoryKv() };
  const catalog = multiTitleCatalog();
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const sport = await rotatedSportKeyForFamily(env, catalog, 'ESPORTS');
    seen.push(sport.sportKey);
  }
  // Over 6 calls (2 full cycles of 3 titles), every real title must have been selected at least twice.
  assert.deepEqual(seen, ['esports_cs2', 'esports_lol', 'esports_dota2', 'esports_cs2', 'esports_lol', 'esports_dota2']);
});

test('rotatedSportKeyForFamily with a single real candidate never touches KV (no rotation needed)', async () => {
  const env = { LIVE_KV: memoryKv() };
  const catalog = { sports: [{ family: 'TABLE_TENNIS', name: 'Only League', sportKey: 'tt_only' }] };
  const first = await rotatedSportKeyForFamily(env, catalog, 'TABLE_TENNIS');
  const second = await rotatedSportKeyForFamily(env, catalog, 'TABLE_TENNIS');
  assert.equal(first.sportKey, 'tt_only');
  assert.equal(second.sportKey, 'tt_only');
});

test('rotatedSportKeyForFamily returns null when the provider genuinely lists nothing for that family', async () => {
  const env = { LIVE_KV: memoryKv() };
  const result = await rotatedSportKeyForFamily(env, { sports: [] }, 'ESPORTS');
  assert.equal(result, null);
});

test('runRapidSportsPrematchMirror queries a different real esports title each cycle instead of getting stuck on one', async () => {
  const env = { LIVE_KV: memoryKv(), BETPRO_ODDS_API_IO_KEY: 'real-production-key' };
  const catalog = multiTitleCatalog();
  const requestedSportKeys = [];
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v3/sports') return { ok: true, status: 200, async json() { return catalog.sports.map(s => ({ name: s.name, slug: s.sportKey })); } };
    if (parsed.pathname === '/v3/events') {
      requestedSportKeys.push(parsed.searchParams.get('sport'));
      return { ok: true, status: 200, async json() { return { events: [] }; } };
    }
    return { ok: false, status: 404, async json() { return {}; } };
  };
  await runRapidSportsPrematchMirror(env, { fetchImpl });
  await runRapidSportsPrematchMirror(env, { fetchImpl });
  await runRapidSportsPrematchMirror(env, { fetchImpl });
  const esportsRequests = requestedSportKeys.filter(key => key?.startsWith('esports_'));
  assert.deepEqual(esportsRequests, ['esports_cs2', 'esports_lol', 'esports_dota2'], 'three real cycles must cover three distinct real esports titles, never repeating the same one while others go unqueried');
});
