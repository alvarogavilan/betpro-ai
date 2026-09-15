import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFootballBacktestEnsembleAdmin, FOOTBALL_BACKTEST_ENSEMBLE_ADMIN_LIMITS } from '../../src/operations/football-backtest-ensemble-admin.js';
import { ingestSeasonFixtures } from '../../src/intelligence/private-football-warehouse.js';

function kv() {
  const data = new Map();
  return {
    async get(key) { return data.get(key) ?? null; },
    async put(key, value) { data.set(key, value); },
    async list({ prefix, limit } = {}) { return { keys: [...data.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })), list_complete: true }; },
    data
  };
}
function request(path, options = {}) { return new Request(`https://betpro.test${path}`, options); }
const TOKEN = 'unit-test-admin-credential';
function authHeaders() { return { 'x-admin-token': TOKEN }; }
function readyEnv(overrides = {}) { return { LIVE_KV: kv(), BETPRO_ADMIN_TOKEN: TOKEN, ...overrides }; }
async function body(response) { return response.json(); }

const COMPETITION = 'api-football:league:39';
const SEASON = '2024';

// 2026-09-15 (explicit CEO instruction: "el laboratorio debe consumir la base de datos interna que
// tenemos, no hay necesidad de gastar API"): seeded via the SAME private-football-warehouse.js
// storage private-football-warehouse-backfill.js already fills automatically in production, never
// football-library.js (that store is only ever filled by a manual admin call).
async function seedRealisticHistory(env) {
  const A = 'api-football:team:A', B = 'api-football:team:B';
  for (let i = 0; i < 40; i += 1) {
    const homeGoals = i % 3 === 0 ? 0 : 2, awayGoals = i % 3 === 0 ? 0 : 1;
    await ingestSeasonFixtures(env, [{
      fixture: { id: `m-${i}`, date: `2024-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}T18:00:00.000Z`, status: { short: 'FT' } },
      league: { id: COMPETITION, name: 'Test League', season: SEASON },
      teams: { home: { id: i % 2 === 0 ? A : B, name: i % 2 === 0 ? A : B }, away: { id: i % 2 === 0 ? B : A, name: i % 2 === 0 ? B : A } },
      goals: { home: homeGoals, away: awayGoals }
    }], { leagueId: COMPETITION, season: SEASON });
  }
}

test('rejects requests without a configured admin token', async () => {
  const response = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/report'), { LIVE_KV: kv() });
  assert.equal(response.status, 503);
});

test('rejects an incorrect admin token', async () => {
  const response = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/report', { headers: authHeaders() }), readyEnv({ BETPRO_ADMIN_TOKEN: 'different-credential' }));
  assert.equal(response.status, 401);
});

test('the confidence report is available even with zero processed seasons (an honest empty leaderboard, never a fabricated one)', async () => {
  const response = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/report', { headers: authHeaders() }), readyEnv());
  const responseBody = await body(response);
  assert.equal(response.status, 200);
  assert.equal(responseBody.report.seasonsProcessed, 0);
  assert.deepEqual(responseBody.report.leaderboard, []);
  assert.equal(responseBody.report.variants.length, 5);
});

test('reports honestly (never runs blind) when /ensemble/run is called with nothing explicit and the warehouse has nothing ingested yet', async () => {
  const response = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/run', { method: 'POST', headers: authHeaders(), body: JSON.stringify({}) }), readyEnv());
  const responseBody = await body(response);
  assert.equal(response.status, 422);
  assert.equal(responseBody.ok, false);
  assert.equal(responseBody.cycle.reason, 'NO_INGESTED_COMPETITION_SEASONS_FOUND');
});

test('/ensemble/run with no explicit competitionSeasons auto-discovers real leagues from the warehouse, never a curated list', async () => {
  const env = readyEnv();
  await seedRealisticHistory(env);
  const runResponse = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/run', {
    method: 'POST', headers: authHeaders(), body: JSON.stringify({ maxSeasonsPerRun: 1, minSample: 10 })
  }), env);
  const runBody = await body(runResponse);
  assert.equal(runResponse.status, 200);
  assert.equal(runBody.ok, true);
  assert.equal(runBody.cycle.processed.length, 1);
  assert.equal(runBody.cycle.processed[0].competitionId, COMPETITION);
  assert.equal(runBody.safety.telegram, false);
  assert.equal(runBody.safety.betting, false);

  const reportResponse = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/report', { headers: authHeaders() }), env);
  const reportBody = await body(reportResponse);
  assert.equal(reportResponse.status, 200);
  assert.equal(reportBody.report.seasonsProcessed, 1);
});

test('an explicit competitionSeasons list still overrides auto-discovery for a targeted admin re-run', async () => {
  const env = readyEnv();
  await seedRealisticHistory(env);
  const runResponse = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/run', {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ competitionSeasons: [{ competitionId: COMPETITION, season: SEASON }], maxSeasonsPerRun: 1, minSample: 10 })
  }), env);
  const runBody = await body(runResponse);
  assert.equal(runResponse.status, 200);
  assert.equal(runBody.cycle.processed[0].competitionId, COMPETITION);
});

test('caps the number of competition/seasons accepted per call', () => {
  assert.equal(FOOTBALL_BACKTEST_ENSEMBLE_ADMIN_LIMITS.MAX_COMPETITION_SEASONS_PER_CALL, 50);
});
