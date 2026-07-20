import test from 'node:test';
import assert from 'node:assert/strict';
import { LAWFUL_SOURCE_SEED, buildLawfulTrainingCatalog } from '../../src/knowledge/lawful-source-seed.js';
import { buildStatisticsIngestionPlan } from '../../src/knowledge/statistics-ingestion-plan.js';
import { buildFollowerGrowthPlan } from '../../src/marketing/follower-growth-operating-system.js';

test('lawful seed separates ingestible and reference-only sources', () => {
  const catalog = buildLawfulTrainingCatalog();
  assert.equal(catalog.sourceCount, 3);
  assert.equal(LAWFUL_SOURCE_SEED.find((item) => item.id === 'fifa-training-centre-reference-only').ingestionMode, 'REFERENCE_ONLY');
  assert.equal(LAWFUL_SOURCE_SEED.filter((item) => item.state === 'RIGHTS_VERIFIED').length, 2);
});

test('statistics plan prioritizes runnable core football entities', () => {
  const plan = buildStatisticsIngestionPlan({
    sources: LAWFUL_SOURCE_SEED,
    coverage: { missingVerifiedTypes: ['COMPETITION','TEAM','PLAYER','MATCH','REFEREE'] },
    now: '2026-07-20T08:00:00.000Z'
  });
  assert.equal(plan.jobs.find((job) => job.entityType === 'COMPETITION').priority, 'P0');
  assert.equal(plan.jobs.find((job) => job.entityType === 'MATCH').ready, true);
  assert.equal(plan.jobs.find((job) => job.entityType === 'REFEREE').blocker, 'NO_RIGHTS_VERIFIED_PROVIDER');
  assert.equal(plan.automatedBettingEnabled, false);
});

test('growth plan cannot invent live or result content', () => {
  const empty = buildFollowerGrowthPlan({ baseline: { followers: 0, telegramFreeSubscribers: 0 }, approvedPicks: [] });
  assert.equal(empty.queue.find((item) => item.id === 'publish-big-live').ready, false);
  assert.equal(empty.queue.find((item) => item.id === 'publish-result-proof').ready, false);
  assert.equal(empty.targets.sevenDayFollowers, 25);

  const populated = buildFollowerGrowthPlan({ approvedPicks: [
    { mode: 'LIVE', result: 'WON' },
    { mode: 'PREMATCH', result: 'PENDING' }
  ] });
  assert.equal(populated.queue.find((item) => item.id === 'publish-big-live').ready, true);
  assert.equal(populated.queue.find((item) => item.id === 'publish-pre-thesis').ready, true);
  assert.equal(populated.queue.find((item) => item.id === 'publish-result-proof').ready, true);
  assert.equal(populated.automaticXPublishingEnabled, false);
});
