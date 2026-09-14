import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFootballBacktestEnsembleAdmin, FOOTBALL_BACKTEST_ENSEMBLE_ADMIN_LIMITS } from '../../src/operations/football-backtest-ensemble-admin.js';
import { upsertLibraryEntity } from '../../src/intelligence/football-library.js';

function kv() {
  const data = new Map();
  return {
    async get(key) { return data.get(key) ?? null; },
    async put(key, value) { data.set(key, value); },
    async list({ prefix, limit } = {}) { return { keys: [...data.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })) }; },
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

async function seedRealisticHistory(env) {
  const A = 'api-football:team:A', B = 'api-football:team:B';
  for (let i = 0; i < 40; i += 1) {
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

test('requires at least one real competition+season for /ensemble/run, never runs blind', async () => {
  const response = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/run', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ competitionSeasons: [] }) }), readyEnv());
  assert.equal(response.status, 400);
});

test('runs one real checkpointed cycle and the report reflects it, never touching Telegram/X/betting', async () => {
  const env = readyEnv();
  await seedRealisticHistory(env);
  const runResponse = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/run', {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ competitionSeasons: [{ competitionId: COMPETITION, season: SEASON }], maxSeasonsPerRun: 1, minSample: 10 })
  }), env);
  const runBody = await body(runResponse);
  assert.equal(runResponse.status, 200);
  assert.equal(runBody.ok, true);
  assert.equal(runBody.cycle.processed.length, 1);
  assert.equal(runBody.safety.telegram, false);
  assert.equal(runBody.safety.betting, false);

  const reportResponse = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/report', { headers: authHeaders() }), env);
  const reportBody = await body(reportResponse);
  assert.equal(reportResponse.status, 200);
  assert.equal(reportBody.report.seasonsProcessed, 1);
});

test('a second /run call resumes from the checkpoint instead of restarting', async () => {
  const env = readyEnv();
  await seedRealisticHistory(env);
  const targets = [{ competitionId: COMPETITION, season: '2024' }, { competitionId: COMPETITION, season: '2023' }];
  const first = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/run', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ competitionSeasons: targets, maxSeasonsPerRun: 1 }) }), env);
  const firstBody = await body(first);
  assert.equal(firstBody.cycle.checkpoint.nextIndex, 1);
  const second = await handleFootballBacktestEnsembleAdmin(request('/api/admin/backtest/football/ensemble/run', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ competitionSeasons: targets, maxSeasonsPerRun: 1 }) }), env);
  const secondBody = await body(second);
  assert.equal(secondBody.cycle.checkpoint.nextIndex, 2);
  assert.notEqual(firstBody.cycle.processed[0].season, secondBody.cycle.processed[0].season);
});

test('caps the number of competition/seasons accepted per call', () => {
  assert.equal(FOOTBALL_BACKTEST_ENSEMBLE_ADMIN_LIMITS.MAX_COMPETITION_SEASONS_PER_CALL, 50);
});
