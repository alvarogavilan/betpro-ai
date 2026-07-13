import test from 'node:test';
import assert from 'node:assert/strict';
import { planCompetitionIngestion, planGlobalIngestion } from '../../src/intelligence/football-ingestion-planner.js';

function competition(overrides = {}) {
  return {
    competitionId: 'api-football:league:357',
    externalId: '357',
    name: 'Ireland First Division',
    tier: 'minor',
    bet365: { verified: true },
    capabilities: {
      fixtures: true,
      players: true,
      lineups: true,
      fixtureStatistics: true,
      injuries: true,
      odds: true,
      standings: true
    },
    ...overrides
  };
}

test('planner exposes information value for every selected task', () => {
  const plan = planCompetitionIngestion(competition(), {
    statisticsStored: 0,
    lineupsStored: 0,
    injuriesStored: 0,
    oddsSnapshots: 0,
    competitionScarcityScore: 90,
    diversityScore: 80,
    freshnessScore: 70
  }, { availableHistoricalRequests: 3, maxTasks: 3, operationalReserveProtected: true });

  assert.equal(plan.tasks.length, 3);
  assert.ok(plan.tasks.every(task => task.informationValue?.eligible === true));
  assert.ok(plan.tasks.every(task => task.informationValueScore > 0));
  assert.equal(plan.safety.operationalReserveProtected, true);
});

test('planner skips saturated data kinds', () => {
  const plan = planCompetitionIngestion(competition(), {
    fixturesStored: 500,
    playersDocumented: 400,
    refereesDocumented: 40,
    lineupsStored: 300,
    statisticsStored: 300,
    injuriesStored: 100,
    oddsSnapshots: 500,
    standingsStored: 40,
    coachesDocumented: 40,
    freshnessScore: 90
  }, { availableHistoricalRequests: 10, operationalReserveProtected: true });

  assert.deepEqual(plan.tasks, []);
  assert.equal(plan.selectedRequestCost, 0);
});

test('planner blocks all historical work if operational reserve is not confirmed', () => {
  const plan = planCompetitionIngestion(competition(), {}, {
    availableHistoricalRequests: 5,
    operationalReserveProtected: false
  });
  assert.equal(plan.blocked, true);
  assert.equal(plan.blocker, 'OPERATIONAL_QUOTA_RESERVE_NOT_CONFIRMED');
  assert.deepEqual(plan.tasks, []);
});

test('global planner ranks scarce minor-league knowledge above saturated major-league knowledge', () => {
  const major = competition({
    competitionId: 'api-football:league:39',
    externalId: '39',
    name: 'Premier League',
    tier: 'major'
  });
  const plan = planGlobalIngestion({ competitions: [competition(), major] }, {
    'api-football:league:357': { competitionScarcityScore: 95, diversityScore: 85 },
    'api-football:league:39': {
      fixturesStored: 450,
      playersDocumented: 380,
      lineupsStored: 280,
      statisticsStored: 280,
      injuriesStored: 90,
      oddsSnapshots: 450,
      competitionScarcityScore: 20,
      diversityScore: 20
    }
  }, { availableHistoricalRequests: 1, operationalReserveProtected: true });

  assert.equal(plan.tasks[0].competitionId, 'api-football:league:357');
  assert.equal(plan.policy.avoidSaturatedKnowledge, true);
  assert.equal(plan.policy.rewardKnowledgeDiversity, true);
});
