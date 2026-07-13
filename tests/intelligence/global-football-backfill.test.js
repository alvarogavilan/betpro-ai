import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCompetitionCoverage,
  mergeCompetitionCoverage,
  buildGlobalBackfillPlan,
  upsertCompetitionCoverage,
  getCompetitionCatalog,
  saveBackfillProgress,
  getBackfillProgress,
  targetSeasons
} from '../../src/intelligence/global-football-backfill.js';

function kv() {
  const data = new Map();
  return {
    async get(key) { return data.has(key) ? data.get(key) : null; },
    async put(key, value) { data.set(key, value); }
  };
}

function competition(overrides = {}) {
  return {
    provider: 'api-football',
    externalId: 999,
    name: 'Ireland First Division',
    country: 'Ireland',
    seasons: [2023, 2024, 2025, 2026],
    bookmakers: ['Bet365'],
    coverage: {
      players: true,
      statistics: true,
      lineups: true,
      injuries: true,
      odds: true
    },
    observedAt: '2026-07-13T15:00:00.000Z',
    ...overrides
  };
}

test('normalizes minor-league coverage without requiring a major-league flag', () => {
  const item = normalizeCompetitionCoverage(competition());
  assert.equal(item.competitionId, 'competition:api-football:999');
  assert.equal(item.bet365.observed, true);
  assert.equal(item.coverage.players, true);
  assert.equal(item.coverage.fixtureStatistics, true);
  assert.equal(item.coverage.dataCoverageScore, 83);
  assert.equal(item.majorLeague, false);
});

test('merges seasons and retains first Bet365 observation', () => {
  const first = normalizeCompetitionCoverage(competition({ seasons: [2024, 2025], observedAt: '2025-01-01T00:00:00.000Z' }));
  const second = normalizeCompetitionCoverage(competition({ seasons: [2025, 2026], observedAt: '2026-01-01T00:00:00.000Z' }));
  const merged = mergeCompetitionCoverage(first, second);
  assert.deepEqual(merged.seasons, ['2024', '2025', '2026']);
  assert.equal(merged.bet365.firstObservedAt, '2025-01-01T00:00:00.000Z');
  assert.equal(merged.bet365.lastObservedAt, '2026-01-01T00:00:00.000Z');
});

test('targets at least two most recent seasons', () => {
  assert.deepEqual(targetSeasons({ seasons: ['2022', '2025', '2024', '2023'] }, 2), ['2025', '2024']);
});

test('global plan includes every eligible Bet365-covered competition and does not privilege major leagues', () => {
  const minor = normalizeCompetitionCoverage(competition());
  const major = normalizeCompetitionCoverage(competition({ externalId: 39, name: 'Premier League', country: 'England', majorLeague: true }));
  const noBet365 = normalizeCompetitionCoverage(competition({ externalId: 1001, name: 'Regional League', bookmakers: [], bet365Observed: false }));
  const noStats = normalizeCompetitionCoverage(competition({ externalId: 1002, name: 'Sparse League', coverage: { players: true, statistics: false }, bookmakers: ['Bet365'] }));
  const oneSeason = normalizeCompetitionCoverage(competition({ externalId: 1003, name: 'New League', seasons: [2026] }));
  const plan = buildGlobalBackfillPlan({ competitions: {
    [minor.competitionId]: minor,
    [major.competitionId]: major,
    [noBet365.competitionId]: noBet365,
    [noStats.competitionId]: noStats,
    [oneSeason.competitionId]: oneSeason
  } }, { prioritizeMinorLeagues: true, minimumSeasons: 2 });
  assert.equal(plan.eligibleCompetitions, 2);
  assert.equal(plan.excludedCompetitions, 3);
  assert.equal(plan.tasks.length, 4);
  assert.equal(plan.tasks[0].competition, 'Ireland First Division');
  assert.equal(plan.policy.majorLeagueAutomaticPriority, false);
  assert.ok(plan.tasks.every(task => task.resources.includes('players')));
  assert.ok(plan.tasks.every(task => task.resources.includes('referees-when-available')));
  assert.deepEqual(plan.exclusions.find(item => item.competition === 'New League').reasons, ['HISTORICAL_SEASONS_INSUFFICIENT']);
});

test('catalog persists through LIVE_KV and backfill progress is resumable', async () => {
  const env = { LIVE_KV: kv() };
  const stored = await upsertCompetitionCoverage(env, competition());
  const catalog = await getCompetitionCatalog(env);
  assert.equal(catalog.competitions[stored.competitionId].name, 'Ireland First Division');

  await saveBackfillProgress(env, 'competition:api-football:999:2025', {
    status: 'RUNNING', cursors: { fixturesPage: 2 }, counts: { fixtures: 100 }
  });
  await saveBackfillProgress(env, 'competition:api-football:999:2025', {
    cursors: { playersPage: 4 }, counts: { players: 350 }
  });
  const progress = await getBackfillProgress(env, 'competition:api-football:999:2025');
  assert.equal(progress.status, 'RUNNING');
  assert.deepEqual(progress.cursors, { fixturesPage: 2, playersPage: 4 });
  assert.deepEqual(progress.counts, { fixtures: 100, players: 350 });
});
