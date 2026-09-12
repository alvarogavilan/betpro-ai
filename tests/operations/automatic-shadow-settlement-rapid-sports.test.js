import assert from 'node:assert/strict';
import test from 'node:test';
import { rapidSportFamily, rapidSportsFixtureResult, settleRapidSports, runAutomaticShadowSettlement } from '../../src/operations/automatic-shadow-settlement.js';

// Diagnosis (2026-09-12, CEO directive "pero también concluye los picks no quiero más fallos"):
// approved table-tennis/esports picks were persisted through the SAME shared shadow-pick
// storage football uses, but automatic settlement's fixtureResult() is hardcoded to
// API-Football's football-only /fixtures?id= endpoint. A rapid-sports pick's fixtureId is a
// real odds-api.io eventId, never a football fixture id, so it could never resolve there --
// it would sit BLOCKED/retrying forever without ever fabricating a result (fails closed) but
// also without ever concluding. rapid-sports-settled-backfill.js already durably stores real
// settled odds-api.io events (never fabricated), and rapid-sports-derived-market-evidence.js's
// outcomeFor() already resolves MAP_HANDICAP/TOTAL_MAPS/SET_HANDICAP/TOTAL_POINTS outcomes from
// a settled record. These tests wire the two together and verify the settlement actually
// concludes using only real, already-observed data.

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
  async list({ prefix, limit } = {}) {
    const keys = [...this.map.keys()].filter(key => key.startsWith(prefix)).slice(0, limit).map(name => ({ name }));
    return { keys };
  }
}

const SETTLED_KEY = (family, id) => `operations:rapid-sports-settled-backfill:v1:${family.toLowerCase()}:event:${encodeURIComponent(id)}`;

function esportsMapHandicapRecord(overrides = {}) {
  return {
    recordId: 'rapid-evt-1-map-handicap-team-a',
    state: 'SHADOW_APPROVED',
    fixtureId: 'evt-1',
    createdAt: new Date().toISOString(),
    publication: {
      homeTeam: 'Team A', awayTeam: 'Team B', competition: 'ESL Pro League',
      kickoff: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
      market: 'Map Handicap', selection: 'Team A', line: -1.5, odds: 1.85, bookmaker: 'Bet365',
      evidence: { sporting: { sport: 'esports', format: 'CS2' } }
    },
    ...overrides
  };
}

function settledNormalized(overrides = {}) {
  return {
    sport: 'esports', eventId: 'evt-1', competition: 'ESL Pro League', format: 'CS2',
    seriesFormat: 'BO3', seriesFormatExplicit: true,
    home: { display: 'Team A', name: 'Team A', nickname: null },
    away: { display: 'Team B', name: 'Team B', nickname: null },
    score: { home: 2, away: 0, total: 2 }, settled: true, status: 'FINISHED',
    capturedAt: new Date().toISOString(), ...overrides
  };
}

test('rapidSportFamily detects table tennis and esports from the persisted publication, and leaves football alone', () => {
  assert.equal(rapidSportFamily({ publication: { evidence: { sporting: { sport: 'esports' } } } }), 'ESPORTS');
  assert.equal(rapidSportFamily({ publication: { evidence: { sporting: { sport: 'table_tennis' } } } }), 'TABLE_TENNIS');
  assert.equal(rapidSportFamily({ publication: { evidence: { sporting: { sport: 'table-tennis' } } } }), 'TABLE_TENNIS');
  assert.equal(rapidSportFamily({ publication: { homeTeam: 'Sevilla' } }), null);
});

test('rapidSportsFixtureResult resolves a real WON outcome from the durable settled-backfill store, never fabricating a result', async () => {
  const kv = new MemoryKV();
  await kv.put(SETTLED_KEY('ESPORTS', 'evt-1'), JSON.stringify({ normalized: settledNormalized() }));
  const env = { LIVE_KV: kv };
  const record = esportsMapHandicapRecord();
  const result = await rapidSportsFixtureResult(env, record, {});
  assert.equal(result.ok, true);
  assert.equal(result.outcome, 'WON');
  assert.equal(result.home, 2);
  assert.equal(result.away, 0);
});

test('rapidSportsFixtureResult fails closed (retryable) when the settled record has not arrived yet', async () => {
  const env = { LIVE_KV: new MemoryKV() };
  const record = esportsMapHandicapRecord();
  const result = await rapidSportsFixtureResult(env, record, {});
  assert.equal(result.ok, false);
  assert.equal(result.error, 'RAPID_SPORTS_SETTLED_RECORD_NOT_FOUND');
});

test('rapidSportsFixtureResult fails closed permanently when the market outcome cannot be derived, instead of guessing', async () => {
  const kv = new MemoryKV();
  await kv.put(SETTLED_KEY('ESPORTS', 'evt-1'), JSON.stringify({ normalized: settledNormalized() }));
  const env = { LIVE_KV: kv };
  const record = esportsMapHandicapRecord({ publication: { ...esportsMapHandicapRecord().publication, market: 'Correct Score' } });
  const result = await rapidSportsFixtureResult(env, record, {});
  assert.equal(result.ok, false);
  assert.equal(result.error, 'RAPID_SPORTS_MARKET_OUTCOME_UNRESOLVED');
  assert.equal(result.permanent, true);
});

test('settleRapidSports produces a real, non-fabricated explanation referencing the observed backfill result', () => {
  const resolved = settleRapidSports(esportsMapHandicapRecord(), { outcome: 'WON', home: 2, away: 0 });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.outcome, 'WON');
  assert.equal(resolved.score.home, 2);
  assert.equal(resolved.score.away, 0);
  assert.match(resolved.reason, /2-0/);
});

test('runAutomaticShadowSettlement concludes a real rapid-sports pick end to end instead of leaving it BLOCKED forever', async () => {
  const kv = new MemoryKV();
  await kv.put(SETTLED_KEY('ESPORTS', 'evt-1'), JSON.stringify({ normalized: settledNormalized() }));
  const record = esportsMapHandicapRecord();
  await kv.put(`betpro:shadow:picks:${record.recordId}`, JSON.stringify(record));
  const env = { LIVE_KV: kv, BETPRO_AUTO_SETTLEMENT_ENABLED: 'true', BETPRO_AUTO_SETTLEMENT_LIMIT: '5' };
  const result = await runAutomaticShadowSettlement(env, {});
  assert.equal(result.ok, true);
  assert.equal(result.newlySettled, 1);
  const stored = JSON.parse(await kv.get(`betpro:shadow:picks:${record.recordId}`));
  assert.equal(stored.state, 'SETTLED');
  assert.equal(stored.settlement.settled, true);
  assert.equal(stored.settlement.outcome, 'WON');
  assert.equal(stored.settlement.historicalLearning.archived, true);
});

test('runAutomaticShadowSettlement blocks with a retryable code (never a fabricated conclusion) while the settled backfill has not caught up yet', async () => {
  const kv = new MemoryKV();
  const record = esportsMapHandicapRecord({ recordId: 'rapid-evt-2-map-handicap-team-a', fixtureId: 'evt-2' });
  await kv.put(`betpro:shadow:picks:${record.recordId}`, JSON.stringify(record));
  const env = { LIVE_KV: kv, BETPRO_AUTO_SETTLEMENT_ENABLED: 'true' };
  const result = await runAutomaticShadowSettlement(env, {});
  assert.equal(result.settled, 0);
  assert.equal(result.blockers.RAPID_SPORTS_SETTLED_RECORD_NOT_FOUND, 1);
  const stored = JSON.parse(await kv.get(`betpro:shadow:picks:${record.recordId}`));
  assert.equal(stored.state, 'SHADOW_APPROVED');
  assert.equal(stored.settlementResolution.permanent, false);
});
