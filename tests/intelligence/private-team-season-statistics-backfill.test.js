import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runPrivateTeamSeasonStatisticsBackfillStep,
  getPrivateTeamSeasonStatisticsBackfillState,
  DEFAULT_MAX_REQUESTS_PER_CYCLE,
  MAX_MAX_REQUESTS_PER_CYCLE
} from '../../src/intelligence/private-team-season-statistics-backfill.js';
import { ingestSeasonFixtures } from '../../src/intelligence/private-football-warehouse.js';
import { getTeamSeasonStatisticsContext } from '../../src/intelligence/private-team-season-statistics-context.js';
import { CATALOG_KEY } from '../../src/intelligence/private-football-warehouse-backfill.js';

function kv(seed = {}) { const data = new Map(Object.entries(seed)); return { data, async get(key) { return data.get(key) ?? null; }, async put(key, value) { data.set(key, value); } }; }
const fixtureRow = (id, homeId, awayId) => ({
  fixture: { id, date: '2026-01-01T20:00:00Z', status: { short: 'FT' } },
  league: { id: 39, name: 'Premier League', country: 'England', season: 2025 },
  teams: { home: { id: homeId, name: `Team${homeId}` }, away: { id: awayId, name: `Team${awayId}` } },
  goals: { home: 1, away: 0 }, score: { fulltime: { home: 1, away: 0 } }
});
const catalogSeed = (current = true) => JSON.stringify({ competitions: [{ id: 39, name: 'Premier League', country: 'England', seasons: [{ year: 2025, current }] }] });
const realShapedResponse = (teamId) => ({
  team: { id: teamId, name: `Team${teamId}` },
  fixtures: { played: { home: 10, away: 9, total: 19 }, wins: { home: 7, away: 4, total: 11 }, draws: { home: 2, away: 3, total: 5 }, loses: { home: 1, away: 2, total: 3 } },
  goals: { for: { total: { home: 20, away: 14, total: 34 }, average: { home: '2.0', away: '1.6', total: '1.8' } }, against: { total: { home: 8, away: 12, total: 20 }, average: { home: '0.8', away: '1.3', total: '1.1' } } },
  clean_sheet: { home: 5, away: 3, total: 8 },
  failed_to_score: { home: 1, away: 2, total: 3 }
});

function seededEnv(current = true) {
  return { LIVE_KV: kv({ [CATALOG_KEY]: catalogSeed(current) }), BETPRO_API_FOOTBALL_KEY: 'secret', BETPRO_PRIVATE_TEAM_SEASON_STATISTICS_BACKFILL_ENABLED: 'true' };
}

test('skips cleanly when disabled or the catalog is not ready yet', async () => {
  const disabled = await runPrivateTeamSeasonStatisticsBackfillStep({ LIVE_KV: kv() });
  assert.equal(disabled.skipped, true);
  assert.equal(disabled.reason, 'PRIVATE_TEAM_SEASON_STATISTICS_BACKFILL_DISABLED');

  const noCatalog = await runPrivateTeamSeasonStatisticsBackfillStep({ LIVE_KV: kv(), BETPRO_PRIVATE_TEAM_SEASON_STATISTICS_BACKFILL_ENABLED: 'true' });
  assert.equal(noCatalog.skipped, true);
  assert.equal(noCatalog.reason, 'WAREHOUSE_CATALOG_NOT_READY');
});

test('the default and max per-cycle budgets are deliberately small (issue #837 conservatism)', () => {
  assert.equal(DEFAULT_MAX_REQUESTS_PER_CYCLE, 2);
  assert.equal(MAX_MAX_REQUESTS_PER_CYCLE, 4);
});

test('discovers real teams from already-ingested season-fixtures (zero API cost) and fetches real /teams/statistics, one request per team, honoring the tiny per-cycle budget', async () => {
  const env = seededEnv();
  await ingestSeasonFixtures(env, [fixtureRow(3001, 33, 34)], { leagueId: 39, season: 2025 });

  const calls = [];
  const requestObject = async ({ url }) => {
    calls.push(url);
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/teams/statistics');
    assert.equal(parsed.searchParams.get('league'), '39');
    assert.equal(parsed.searchParams.get('season'), '2025');
    const teamId = Number(parsed.searchParams.get('team'));
    return { response: realShapedResponse(teamId), httpStatus: 200 };
  };

  // Budget of 1: only one of the two discovered teams gets its real call this cycle.
  const first = await runPrivateTeamSeasonStatisticsBackfillStep(env, { nowMs: 1, requestObject, maxRequests: 1 });
  assert.equal(first.ok, true);
  assert.equal(first.requests, 1);
  assert.equal(first.pendingTasks, 1);
  assert.equal(calls.length, 1);

  const second = await runPrivateTeamSeasonStatisticsBackfillStep(env, { nowMs: 2, requestObject, maxRequests: 2 });
  assert.equal(second.requests, 1);
  assert.equal(second.pendingTasks, 0);
  assert.equal(calls.length, 2);

  const home = await getTeamSeasonStatisticsContext(env, 33, { leagueId: 39, season: 2025 });
  const away = await getTeamSeasonStatisticsContext(env, 34, { leagueId: 39, season: 2025 });
  assert.equal(home.available, true);
  assert.deepEqual(home.fixtures.played, { home: 10, away: 9, total: 19 });
  assert.equal(away.available, true);

  // A team already fetched must not be re-discovered/re-queued on a later cycle still inside
  // the refresh window (see the dedicated refresh-policy test below for the window boundary).
  const third = await runPrivateTeamSeasonStatisticsBackfillStep({ ...env, LIVE_KV: env.LIVE_KV }, { nowMs: 3, requestObject, maxRequests: 2 });
  assert.equal(third.requests, 0);
  assert.equal(third.pendingTasks, 0);
});

test('a completed (non-current) season is never refetched once resolved; a still-in-progress season is refetched after the refresh window', async () => {
  const env = seededEnv(true);
  await ingestSeasonFixtures(env, [fixtureRow(3002, 40, 41)], { leagueId: 39, season: 2025 });
  let calls = 0;
  const requestObject = async ({ url }) => { calls += 1; const teamId = Number(new URL(url).searchParams.get('team')); return { response: realShapedResponse(teamId), httpStatus: 200 }; };

  await runPrivateTeamSeasonStatisticsBackfillStep(env, { nowMs: 0, requestObject, maxRequests: 2 });
  assert.equal(calls, 2);

  // Same current season, only a few minutes later -- well inside the 24h refresh window, no
  // real request should be re-spent.
  const soon = await runPrivateTeamSeasonStatisticsBackfillStep(env, { nowMs: 5 * 60 * 1000, requestObject, maxRequests: 2 });
  assert.equal(soon.requests, 0);

  // 25 hours later -- the current season's real aggregates may have genuinely changed, so a
  // refetch is allowed.
  const later = await runPrivateTeamSeasonStatisticsBackfillStep(env, { nowMs: 25 * 3600 * 1000, requestObject, maxRequests: 2 });
  assert.equal(later.requests, 2);
  assert.equal(calls, 4);
});

test('an unexpected real response shape stores an honest available:false record and does not crash the cycle', async () => {
  const env = seededEnv();
  await ingestSeasonFixtures(env, [fixtureRow(3003, 50, 51)], { leagueId: 39, season: 2025 });
  const requestObject = async () => ({ response: { unexpected: 'shape' }, httpStatus: 200 });
  const result = await runPrivateTeamSeasonStatisticsBackfillStep(env, { nowMs: 1, requestObject, maxRequests: 2 });
  assert.equal(result.ok, true);
  assert.ok(result.completedTasks.every(task => task.outcome === 'UNEXPECTED_RESPONSE_SHAPE'));
  const context = await getTeamSeasonStatisticsContext(env, 50, { leagueId: 39, season: 2025 });
  assert.equal(context.available, false);
  assert.equal(context.reason, 'UNEXPECTED_RESPONSE_SHAPE');
});

test('a rate-limited response requeues the task and stops the cycle instead of burning the rest of the tiny budget', async () => {
  const env = seededEnv();
  await ingestSeasonFixtures(env, [fixtureRow(3004, 60, 61)], { leagueId: 39, season: 2025 });
  let attempts = 0;
  const requestObject = async ({ url }) => {
    attempts += 1;
    if (attempts === 1) { const error = new Error('api_football_error_rate limit exceeded'); error.rateLimited = true; throw error; }
    const teamId = Number(new URL(url).searchParams.get('team'));
    return { response: realShapedResponse(teamId), httpStatus: 200 };
  };
  const first = await runPrivateTeamSeasonStatisticsBackfillStep(env, { nowMs: 1, requestObject, maxRequests: 2 });
  assert.equal(first.requests, 1);
  const state = await getPrivateTeamSeasonStatisticsBackfillState(env);
  assert.equal(state.queue.length, 2);
  assert.ok(state.lastError.message.includes('rate limit'));

  const second = await runPrivateTeamSeasonStatisticsBackfillStep(env, { nowMs: 2, requestObject, maxRequests: 2 });
  assert.equal(attempts, 3);
  assert.equal(second.pendingTasks, 0);
});
