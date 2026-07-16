import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMissionControlOperatingBrief } from '../../src/operations/mission-control-operating-brief.js';

test('builds a combined first-pick and growth brief', () => {
  const result = buildMissionControlOperatingBrief({
    firstPickPlan: {
      plan: {
        stage: 'CONTEXTUAL_PROPOSAL',
        blocker: 'MISSING_HISTORICAL_EVIDENCE',
        priority: 80,
        owner: 'INTELLIGENCE_EVIDENCE',
        action: 'Complete evidence and rerun.',
        humanReviewRequired: true
      }
    },
    marketingRanking: [{
      score: 0.2,
      record: {
        campaignId: 'campaign-1',
        channel: 'X',
        format: 'SHORT_VIDEO',
        topic: 'FOOTBALL_DATA',
        hook: 'La IA no adivina: contrasta.',
        callToAction: 'Únete al canal gratuito.'
      }
    }],
    knowledgeCoverage: { teams: 100, players: 2500, relationships: 8000, source: 'KNOWLEDGE_GRAPH' }
  });

  assert.equal(result.ok, true);
  assert.equal(result.firstPick.owner, 'INTELLIGENCE_EVIDENCE');
  assert.equal(result.growth.campaignId, 'campaign-1');
  assert.equal(result.knowledge.players, 2500);
  assert.equal(result.safety.publishingEnabled, false);
});

test('reports missing operating inputs', () => {
  const result = buildMissionControlOperatingBrief({});
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('FIRST_PICK_PLAN_REQUIRED'));
  assert.ok(result.blockers.includes('MARKETING_RANKING_REQUIRED'));
});
