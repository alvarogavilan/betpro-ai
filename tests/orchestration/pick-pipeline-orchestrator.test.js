import test from 'node:test';
import assert from 'node:assert/strict';
import orchestrator from '../../src/orchestration/pick-pipeline-orchestrator.js';

const { orchestratePickPipeline } = orchestrator;

const events = [
  {
    id: 'opp-low', eventId: 'evt-low', home: 'Sevilla', away: 'Betis', market: 'Goles', selection: 'Más de 2.5',
    odd: 1.9, expectedValue: 5, expectedEdge: 3, confidence: 64, score: 66, dataQuality: 72, risk: 35,
    modelProbabilityPct: 60
  },
  {
    id: 'evt-best', eventId: 'evt-best', home: 'Arsenal', away: 'Chelsea', competition: 'Premier League', market: 'Córners', selection: 'Más de 8.5',
    odd: 2.05, currentMarketOdd: 1.95, projectedClosingOdd: 1.88, fairOdd: 1.86,
    expectedValue: 11, expectedEdge: 6, confidence: 83, score: 88, dataQuality: 90, risk: 28,
    modelProbabilityPct: 61
  },
  {
    id: 'opp-blocked', eventId: 'evt-blocked', home: 'Inter', away: 'Milan', market: 'Tarjetas', selection: 'Más de 4.5',
    odd: 1.8, expectedValue: 12, expectedEdge: 7, confidence: 90, score: 94, dataQuality: 95, risk: 20,
    ruleStatus: 'BLOCKED'
  }
];

test('orchestrates events into ranked canonical picks and previews without publishing', async () => {
  const result = await orchestratePickPipeline(events);
  assert.equal(result.ok, true);
  assert.equal(result.bestPick.id, 'evt-best');
  assert.equal(result.picks.length, 2);
  assert.equal(result.discarded.length, 1);
  assert.equal(result.discarded[0].eventId, 'evt-blocked');
  assert.equal(result.bestPick.mode, 'canonical-pick-v1');
  assert.equal(result.bestPick.fixture.label, 'Arsenal vs Chelsea');
  assert.equal(result.bestPick.intelligence.expectedValuePct, 11);
  assert.equal(result.bestPick.source.clv.decision, 'CLV_REVIEW');
  assert.equal(result.bestPick.source.kelly.decision, 'STAKE_REVIEW');
  assert.equal(result.bestPick.editorial.publishable, false);
  assert.equal(result.bestPick.editorial.telegramAutoSend, false);
  assert.match(result.tweetPreview, /Draft para revisión humana/);
  assert.equal(Array.from(result.tweetPreview).length <= 280, true);
  assert.match(result.telegramPreview, /No enviado a Telegram/);
});

test('accepts object with events and exposes metrics', async () => {
  const result = await orchestratePickPipeline({ events });
  assert.deepEqual(result.metrics, {
    receivedEvents: 3,
    normalizedEvents: 3,
    blockedOpportunities: 1,
    discardedOpportunities: 1,
    picksReadyForReview: 2,
    committeeApproved: 0,
    committeeRejected: 0,
    averageScore: 83.5,
    averageExpectedValuePct: 8,
    bestPickId: 'evt-best'
  });
  assert.equal(result.safety.realBettingEnabled, false);
  assert.equal(result.safety.telegramAutoSend, false);
});

test('returns empty safe pack when every opportunity is blocked', async () => {
  const result = await orchestratePickPipeline([{ ...events[0], ruleStatus: 'BLOCKED' }]);
  assert.equal(result.bestPick, null);
  assert.deepEqual(result.picks, []);
  assert.equal(result.tweetPreview, '');
  assert.equal(result.telegramPreview, '');
  assert.equal(result.metrics.picksReadyForReview, 0);
});
