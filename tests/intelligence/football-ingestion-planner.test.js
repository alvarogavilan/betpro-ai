import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planCompetitionIngestion,
  planGlobalIngestion
} from '../../src/intelligence/football-ingestion-planner.js';

function competition(overrides = {}) {
  return {
    competitionId: 'api-football:league:357',
    externalId: '357',
    name: 'Ireland First Division',
    tier: 'minor',
    eligible: true,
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

test('planner does not schedule historical work without historical quota', () => {
  const plan = planCompetitionIngestion(competition(), {}, { availableHistoricalRequests: 0 });
  assert.equal(plan.blocked, true);
  assert.equal(plan.blocker, 'HISTORICAL_QUOTA_UNAVAILABLE');
  assert.deepEqual(plan.tasks, []);
});

test('planner prioritizes high-value missing data for Bet365-covered minor league', () => {
  const plan = planCompetitionIngestion(competition(), {
    seasonsObserved: 2,
    fixturesStored: 300,
    playersDocumented: 100,
    refereesDocumented: 20,
    lineupsStored: 0,
    statisticsStored: 0,
    injuriesStored: 0,
    oddsSnapshots: 0,
    freshnessScore: 60
  }, { availableHistoricalRequests: 3, maxTasks: 3 });

  assert.equal(plan.tasks.length, 3);
  assert.equal(plan.selectedRequestCost, 3);
  assert.ok(plan.tasks.every(task => task.reasons.includes('BET365_VERIFIED')));
  assert.ok(plan.tasks.every(task => task.reasons.includes('MINOR_LEAGUE_OPPORTUNITY')));
  assert.ok(plan.tasks.some(task => task.kind === 'odds'));
  assert.ok(plan.tasks.some(task => task.kind === 'statistics'));
});

test('global planner never exceeds historical request allowance', () => {
  const catalog = {
    competitions: [
      competition(),
      competition({ competitionId: 'api-football:league:999', externalId: '999', name: 'Other League' })
    ]
  };
  const plan = planGlobalIngestion(catalog, {}, { availableHistoricalRequests: 4 });
  assert.equal(plan.selectedRequestCost, 4);
  assert.equal(plan.remainingHistoricalRequests, 0);
  assert.equal(plan.tasks.length, 4);
  assert.equal(plan.policy.protectOperationalQuota, true);
});

test('verified minor league outranks an equivalent major league', () => {
  const catalog = {
    competitions: [
      competition(),
      competition({ competitionId: 'api-football:league:39', externalId: '39', name: 'Premier League', tier: 'major' })
    ]
  };
  const plan = planGlobalIngestion(catalog, {}, { availableHistoricalRequests: 1 });
  assert.equal(plan.tasks[0].competitionId, 'api-football:league:357');
});
