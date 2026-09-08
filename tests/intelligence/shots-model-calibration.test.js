const test = require('node:test');
const assert = require('node:assert/strict');

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
}

function fixtureRow({ id, dateIso, homeId, homeName, awayId, awayName, competitionId = 1 }) {
  return { fixture: { id, date: dateIso, status: { short: 'FT' } }, league: { id: competitionId, name: 'Test League', season: '2026' }, teams: { home: { id: homeId, name: homeName }, away: { id: awayId, name: awayName } }, goals: { home: 1, away: 1 } };
}
function statsRows({ homeId, homeName, awayId, awayName, homeShots, awayShots, homeSot, awaySot }) {
  return [
    { team: { id: homeId, name: homeName }, statistics: [{ type: 'Total Shots', value: homeShots }, { type: 'Shots on Goal', value: homeSot }] },
    { team: { id: awayId, name: awayName }, statistics: [{ type: 'Total Shots', value: awayShots }, { type: 'Shots on Goal', value: awaySot }] }
  ];
}

test('runShotsModelCalibration evaluates real as-of predictions against real ingested outcomes with zero fabricated data', async () => {
  const { ingestSeasonFixtures, ingestFixtureStatistics } = await import('../../src/intelligence/private-football-warehouse.js');
  const { runShotsModelCalibration } = require('../../src/intelligence/shots-model-calibration.js');
  const kv = new MemoryKV();
  const env = { LIVE_KV: kv };

  const day = (n) => new Date(Date.UTC(2026, 0, n)).toISOString();
  let nextFixtureId = 1;
  async function playMatch({ dateIso, homeId, homeName, awayId, awayName, homeShots, awayShots, homeSot, awaySot }) {
    const id = nextFixtureId++;
    await ingestSeasonFixtures(env, [fixtureRow({ id, dateIso, homeId, homeName, awayId, awayName })], { leagueId: 1, season: '2026' });
    await ingestFixtureStatistics(env, id, statsRows({ homeId, homeName, awayId, awayName, homeShots, awayShots, homeSot, awaySot }));
    return id;
  }

  const TEAM_A = 100, TEAM_B = 200;
  // Five real historical matches for TEAM_A (home each time) against five distinct opponents,
  // and five for TEAM_B (away each time) against five other distinct opponents -- enough real
  // samples for MIN_SHOT_SAMPLE=5 on both the FOR and AGAINST side once the evaluated fixture is
  // reached, all strictly before the evaluated fixture's own kickoff.
  for (let i = 0; i < 5; i++) {
    await playMatch({ dateIso: day(1 + i), homeId: TEAM_A, homeName: 'Team A', awayId: 900 + i, awayName: `Opponent ${i}`, homeShots: 14, awayShots: 10, homeSot: 5, awaySot: 3 });
    await playMatch({ dateIso: day(1 + i), homeId: 800 + i, homeName: `Rival ${i}`, awayId: TEAM_B, awayName: 'Team B', homeShots: 11, awayShots: 12, homeSot: 4, awaySot: 5 });
  }
  // The real fixture being evaluated: TEAM_A (home) vs TEAM_B (away), well after every historical
  // sample above, with its own real observed shots outcome.
  const evaluatedId = await playMatch({ dateIso: day(20), homeId: TEAM_A, homeName: 'Team A', awayId: TEAM_B, awayName: 'Team B', homeShots: 15, awayShots: 9, homeSot: 6, awaySot: 3 });

  const record = await runShotsModelCalibration(env, { teamIds: [`api-football:team:${TEAM_A}`, `api-football:team:${TEAM_B}`], nowMs: Date.parse(day(25)) });

  assert.equal(record.uniqueFixturesConsidered, 11);
  assert.equal(record.families.total_shots.fixturesEvaluated, 1);
  assert.equal(record.families.total_shots.lineEvaluations, 5);
  assert.ok(Number.isFinite(record.families.total_shots.brierScore));
  assert.ok(Number.isFinite(record.families.total_shots.logLoss));
  assert.equal(record.families.total_shots.expectedShotsError.sample, 1);
  assert.equal(record.families.total_shots.roiSimulation.available, false);
  assert.equal(record.families.total_shots.meetsMinimumHoldoutSample, false);
  assert.equal(record.families.shots_on_target.fixturesEvaluated, 1);
  assert.equal(record.modelState, 'SHADOW_ONLY');
  void evaluatedId;
});

test('runShotsModelCalibration auto-seeds real team ids from the warehouse directory when none are supplied', async () => {
  const { ingestSeasonFixtures, ingestFixtureStatistics } = await import('../../src/intelligence/private-football-warehouse.js');
  const { runShotsModelCalibration } = require('../../src/intelligence/shots-model-calibration.js');
  const kv = new MemoryKV();
  const env = { LIVE_KV: kv };
  const day = (n) => new Date(Date.UTC(2026, 1, n)).toISOString();
  let nextFixtureId = 500;
  async function playMatch({ dateIso, homeId, homeName, awayId, awayName, homeShots, awayShots, homeSot, awaySot }) {
    const id = nextFixtureId++;
    await ingestSeasonFixtures(env, [fixtureRow({ id, dateIso, homeId, homeName, awayId, awayName })], { leagueId: 1, season: '2026' });
    await ingestFixtureStatistics(env, id, statsRows({ homeId, homeName, awayId, awayName, homeShots, awayShots, homeSot, awaySot }));
    return id;
  }
  const TEAM_A = 700, TEAM_B = 800;
  for (let i = 0; i < 5; i++) {
    await playMatch({ dateIso: day(1 + i), homeId: TEAM_A, homeName: 'Zeta FC', awayId: 950 + i, awayName: `Rival ${i}`, homeShots: 14, awayShots: 10, homeSot: 5, awaySot: 3 });
    await playMatch({ dateIso: day(1 + i), homeId: 940 + i, homeName: `Rival Home ${i}`, awayId: TEAM_B, awayName: 'Eta FC', homeShots: 11, awayShots: 12, homeSot: 4, awaySot: 5 });
  }
  await playMatch({ dateIso: day(20), homeId: TEAM_A, homeName: 'Zeta FC', awayId: TEAM_B, awayName: 'Eta FC', homeShots: 15, awayShots: 9, homeSot: 6, awaySot: 3 });

  const record = await runShotsModelCalibration(env, { nowMs: Date.parse(day(25)) });
  assert.equal(record.seedSource, 'team_directory_auto_seed');
  assert.ok(record.teamIdsEvaluated > 0);
  assert.equal(record.families.total_shots.fixturesEvaluated, 1);
});

test('brierAndLogLoss, calibrationBins, hitRateByLine, maeRmse compute sane real statistics', () => {
  const { brierAndLogLoss, calibrationBins, hitRateByLine, maeRmse } = require('../../src/intelligence/shots-model-calibration.js');
  const rows = [
    { line: 22.5, predictedProb: 0.8, outcomeOver: 1 },
    { line: 22.5, predictedProb: 0.8, outcomeOver: 1 },
    { line: 22.5, predictedProb: 0.2, outcomeOver: 0 },
    { line: 24.5, predictedProb: 0.6, outcomeOver: 0 }
  ];
  const { brierScore, logLoss, sample } = brierAndLogLoss(rows);
  assert.equal(sample, 4);
  assert.ok(brierScore > 0 && brierScore < 1);
  assert.ok(logLoss > 0);
  const bins = calibrationBins(rows);
  assert.ok(bins.length > 0);
  assert.ok(bins.every(bin => bin.count > 0));
  const hitRates = hitRateByLine(rows);
  assert.equal(hitRates.length, 2);
  const at225 = hitRates.find(entry => entry.line === 22.5);
  assert.equal(at225.count, 3);
  assert.equal(at225.hitRate, 1);
  const { mae, rmse, sample: fixtureSample } = maeRmse([{ predictedLambda: 20, actual: 22 }, { predictedLambda: 25, actual: 24 }]);
  assert.equal(fixtureSample, 2);
  assert.equal(mae, 1.5);
  assert.ok(rmse >= 1.5);
});

test('handles zero real evidence honestly (never fabricates a fixture)', async () => {
  const { runShotsModelCalibration } = require('../../src/intelligence/shots-model-calibration.js');
  const record = await runShotsModelCalibration({ LIVE_KV: new MemoryKV() }, { teamIds: ['api-football:team:1'] });
  assert.equal(record.uniqueFixturesConsidered, 0);
  assert.equal(record.families.total_shots.fixturesEvaluated, 0);
  assert.equal(record.families.total_shots.brierScore, null);
});

test('runShotsModelCalibrationDaily self-throttles to roughly once per day via its own KV guard, no external scheduler needed', async () => {
  const { runShotsModelCalibrationDaily } = require('../../src/intelligence/shots-model-calibration.js');
  const env = { LIVE_KV: new MemoryKV() };
  const first = await runShotsModelCalibrationDaily(env, { nowMs: Date.parse('2026-03-01T00:00:00Z') });
  assert.equal(first.skipped, false);
  assert.ok(first.record);
  const second = await runShotsModelCalibrationDaily(env, { nowMs: Date.parse('2026-03-01T01:00:00Z') });
  assert.equal(second.skipped, true);
  assert.equal(second.reason, 'MIN_INTERVAL_NOT_ELAPSED');
  const thirdNextDay = await runShotsModelCalibrationDaily(env, { nowMs: Date.parse('2026-03-02T01:00:00Z') });
  assert.equal(thirdNextDay.skipped, false);
});
