import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFootballBlindBacktestAdmin, FOOTBALL_BLIND_BACKTEST_ADMIN_LIMITS } from '../../src/operations/football-blind-backtest-admin.js';
import { upsertLibraryEntity } from '../../src/intelligence/football-library.js';

function kv() {
  const data = new Map();
  return { async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); }, data };
}
function request(path, options = {}) { return new Request(`https://betpro.test${path}`, options); }
const TOKEN = 'unit-test-admin-credential';
function authHeaders() { return { 'x-admin-token': TOKEN }; }
function readyEnv(overrides = {}) { return { LIVE_KV: kv(), BETPRO_ADMIN_TOKEN: TOKEN, ...overrides }; }
async function body(response) { return response.json(); }

const COMPETITION = 'api-football:league:39';
const SEASON = '2024';

async function seedRealisticHistory(env) {
  const A = 'api-football:team:A', B = 'api-football:team:B';
  for (let i = 0; i < 40; i++) {
    const homeGoals = i % 3 === 0 ? 0 : 2, awayGoals = i % 3 === 0 ? 0 : 1;
    await upsertLibraryEntity(env, {
      type: 'fixture', provider: 'api-football', externalId: `m-${i}`, canonicalId: `api-football:fixture:m-${i}`,
      competitionId: COMPETITION, season: SEASON, name: `match ${i}`,
      data: {
        date: `2024-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}T18:00:00.000Z`,
        status: { short: 'FT' }, teamIds: [A, B], homeTeamId: i % 2 === 0 ? A : B, awayTeamId: i % 2 === 0 ? B : A,
        goals: { home: homeGoals, away: awayGoals }
      }
    });
  }
}

test('rejects requests without a configured admin token', async () => {
  const response = await handleFootballBlindBacktestAdmin(request('/api/admin/backtest/football/latest'), { LIVE_KV: kv() });
  assert.equal(response.status, 503);
});

test('rejects an incorrect admin token', async () => {
  const response = await handleFootballBlindBacktestAdmin(request('/api/admin/backtest/football/latest', { headers: authHeaders() }), readyEnv({ BETPRO_ADMIN_TOKEN: 'different-credential' }));
  assert.equal(response.status, 401);
});

test('returns 404 for /latest before any run has ever been persisted', async () => {
  const response = await handleFootballBlindBacktestAdmin(request('/api/admin/backtest/football/latest', { headers: authHeaders() }), readyEnv());
  assert.equal(response.status, 404);
});

test('requires at least one real competition+season, never runs blind', async () => {
  const env = readyEnv();
  const response = await handleFootballBlindBacktestAdmin(request('/api/admin/backtest/football/run', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ competitionSeasons: [] }) }), env);
  assert.equal(response.status, 400);
});

test('runs the real chronological backtest end to end and persists it for /latest, never touching Telegram/X/betting', async () => {
  const env = readyEnv();
  await seedRealisticHistory(env);
  const runResponse = await handleFootballBlindBacktestAdmin(request('/api/admin/backtest/football/run', {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ competitionSeasons: [{ competitionId: COMPETITION, season: SEASON }], minSample: 6, minTrain: 5, minHoldout: 2 })
  }), env);
  const runBody = await body(runResponse);
  assert.equal(runResponse.status, 200);
  assert.equal(runBody.ok, true);
  assert.ok(runBody.report.totalTrials > 0);
  assert.equal(runBody.safety.telegram, false);
  assert.equal(runBody.safety.betting, false);

  const latestResponse = await handleFootballBlindBacktestAdmin(request('/api/admin/backtest/football/latest', { headers: authHeaders() }), env);
  const latestBody = await body(latestResponse);
  assert.equal(latestResponse.status, 200);
  assert.equal(latestBody.report.totalTrials, runBody.report.totalTrials);
});

test('caps the number of competition/seasons accepted per run', () => {
  assert.equal(FOOTBALL_BLIND_BACKTEST_ADMIN_LIMITS.MAX_COMPETITION_SEASONS_PER_RUN, 10);
});
