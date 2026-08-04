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
    consensusPicks: 2,
    independentBet365Picks: 0,
    averageScore: 83.5,
    averageExpectedValuePct: 8,
    bestPickId: 'evt-best',
    consolidatedAlternativeOpportunities: 0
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

// "Motor de decisión y selección" fix (2026-08-03): when the SAME real fixture (eventId)
// produces more than one real, unblocked candidate -- here a weaker match_winner selection and
// a genuinely stronger double_chance alternative for the identical match -- only the best one
// (by the exact same EV/confidence/risk ordering already used for global ranking) becomes the
// pick for that fixture. The other real candidate is never silently duplicated as its own
// separate "pick"; it is attached to the winner's own dossier with its own real, unfabricated
// numbers, so the comparison is honest and fixture-specific -- not just two unrelated entries
// in a global list.
const sameFixtureCandidates = [
  {
    id: 'evt-shared-1x2', eventId: 'evt-shared', home: 'River Plate', away: 'Boca Juniors', competition: 'Liga Profesional',
    market: 'match_winner', selection: 'home', odd: 2.0,
    expectedValue: 4, expectedEdge: 2, confidence: 60, score: 62, dataQuality: 70, risk: 40, modelProbabilityPct: 52
  },
  {
    id: 'evt-shared-dc', eventId: 'evt-shared', home: 'River Plate', away: 'Boca Juniors', competition: 'Liga Profesional',
    market: 'double_chance', selection: 'home_or_draw', odd: 1.35,
    expectedValue: 9, expectedEdge: 5, confidence: 80, score: 85, dataQuality: 88, risk: 22, modelProbabilityPct: 70
  }
];
test('consolidates multiple real opportunities for the same fixture into one winning pick, attaching the real (unfabricated) alternative to its own dossier', async () => {
  const result = await orchestratePickPipeline(sameFixtureCandidates);
  assert.equal(result.picks.length, 1, 'both candidates share eventId "evt-shared" -- only one pick must surface for this fixture');
  assert.equal(result.bestPick.id, 'evt-shared-dc', 'the genuinely higher-EV/confidence double_chance candidate must win, not just whichever came first');
  assert.equal(result.bestPick.market.name, 'double_chance');
  assert.equal(result.bestPick.discardedMarkets.length, 1);
  const alternative = result.bestPick.discardedMarkets[0];
  assert.equal(alternative.market, 'match_winner');
  assert.equal(alternative.selection, 'home');
  // Every number here is the losing candidate's OWN real modeled output, not a fabricated one.
  assert.equal(alternative.modelProbabilityPct, 52);
  assert.equal(alternative.expectedValuePct, 4);
  assert.match(alternative.reason, /consenso real de mercado/);
  assert.equal(result.metrics.consolidatedAlternativeOpportunities, 1);
  // Priority 4: the narrative itself must state the comparison explicitly, with both EV numbers
  // coming straight from each candidate's own real modeled output.
  const comparisonFactor = result.bestPick.explanation.grounded.marketFactors.find(factor => factor.includes('Comparación explícita de mercados'));
  assert.ok(comparisonFactor, 'expected an explicit market-comparison sentence in marketFactors');
  assert.match(comparisonFactor, /double_chance.*\+9%.*match_winner.*\+4%/);
});
