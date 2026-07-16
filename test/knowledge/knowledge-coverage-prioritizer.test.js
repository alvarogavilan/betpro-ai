import test from 'node:test';
import assert from 'node:assert/strict';
import { prioritizeKnowledgeCoverage, buildKnowledgeIngestionPlan } from '../../src/knowledge/knowledge-coverage-prioritizer.js';

test('prioritizes high-impact coverage gaps', () => {
  const ranked = prioritizeKnowledgeCoverage([
    { entityType: 'PLAYER', scope: 'LA_LIGA', current: 100, target: 500, pickImpact: 0.8, liveImpact: 0.9, freshnessRisk: 0.4 },
    { entityType: 'TEAM', scope: 'LA_LIGA', current: 18, target: 20, pickImpact: 1, liveImpact: 1, freshnessRisk: 0.2 }
  ]);

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].entityType, 'PLAYER');
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].sourceRequired, true);
});

test('prioritizes stale and under-sourced entities with the same coverage gap', () => {
  const ranked = prioritizeKnowledgeCoverage([
    {
      entityType: 'TEAM', scope: 'LA_LIGA', current: 18, target: 20,
      pickImpact: 1, liveImpact: 1, sourceCount: 3, minimumSources: 2,
      staleHours: 2, maximumAgeHours: 24
    },
    {
      entityType: 'TEAM', scope: 'PREMIER_LEAGUE', current: 18, target: 20,
      pickImpact: 1, liveImpact: 1, sourceCount: 0, minimumSources: 2,
      staleHours: 48, maximumAgeHours: 24
    }
  ]);

  assert.equal(ranked[0].scope, 'PREMIER_LEAGUE');
  assert.equal(ranked[0].sourceGap, 2);
  assert.equal(ranked[0].sourceRisk, 1);
  assert.equal(ranked[0].staleRisk, 1);
});

test('builds a provenance-safe ingestion plan', () => {
  const result = buildKnowledgeIngestionPlan([
    { entityType: 'REFEREE', scope: 'GLOBAL', current: 10, target: 100, pickImpact: 0.7, liveImpact: 0.6, freshnessRisk: 0.5 }
  ]);

  assert.equal(result.ok, true);
  assert.equal(result.state, 'KNOWLEDGE_INGESTION_PLAN_READY');
  assert.equal(result.safety.overwriteTrustedEvidence, false);
  assert.equal(result.safety.provenanceRequired, true);
});

test('reports no gaps when targets are met', () => {
  const result = buildKnowledgeIngestionPlan([
    { entityType: 'TEAM', current: 20, target: 20 }
  ]);
  assert.equal(result.ok, false);
  assert.equal(result.state, 'NO_KNOWLEDGE_GAPS');
});
