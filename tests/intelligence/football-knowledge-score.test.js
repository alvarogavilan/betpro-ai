import test from 'node:test';
import assert from 'node:assert/strict';
import {
  historicalKnowledgeScore,
  liveContextScore,
  footballDecisionContext
} from '../../src/intelligence/football-knowledge-score.js';

test('historical knowledge requires at least two seasons for prematch baseline', () => {
  const score = historicalKnowledgeScore({ seasonsObserved: 1, fixturesStored: 100 });
  assert.equal(score.sufficientBaseline, false);
  assert.deepEqual(score.blockers, ['HISTORICAL_BASELINE_INCOMPLETE']);
});

test('strong live evidence can compensate for low historical knowledge', () => {
  const context = footballDecisionContext({
    liveMode: true,
    historical: { seasonsObserved: 1, fixturesStored: 20, freshnessScore: 30 },
    live: {
      clockAvailable: true,
      scoreAvailable: true,
      shotsAvailable: true,
      shotsOnTargetAvailable: true,
      xgAvailable: true,
      dangerousAttacksAvailable: true,
      possessionAvailable: true,
      cardsAvailable: true,
      substitutionsAvailable: true,
      incidentsAvailable: true,
      freshnessScore: 95
    },
    dataQuality: { completeness: 90, freshness: 95, consistency: 90, sourceReliability: 90 },
    market: { bet365Observed: true, marketFreshness: 90, priceDepth: 80, movementTraceability: 80 }
  });
  assert.equal(context.historical.sufficientBaseline, false);
  assert.equal(context.live.strongEnoughToCompensateLowHistory, true);
  assert.equal(context.historicalIsNotAVetoInLive, true);
  assert.equal(context.readyForCommitteeReview, true);
});

test('weak live context remains blocked even when history is strong', () => {
  const live = liveContextScore({ clockAvailable: true, scoreAvailable: true, freshnessScore: 20 });
  assert.ok(live.score < 55);
  const context = footballDecisionContext({
    liveMode: true,
    historical: { seasonsObserved: 5, fixturesStored: 500, playersDocumented: 400, refereesDocumented: 40, lineupsStored: 300, statisticsStored: 300, injuriesStored: 100, oddsSnapshots: 500, freshnessScore: 90 },
    live: { clockAvailable: true, scoreAvailable: true, freshnessScore: 20 },
    dataQuality: { completeness: 90, freshness: 90, consistency: 90, sourceReliability: 90 },
    market: { bet365Observed: true, marketFreshness: 90, priceDepth: 90, movementTraceability: 90 }
  });
  assert.ok(context.blockers.includes('LIVE_CONTEXT_TOO_WEAK'));
});

test('committee readiness is blocked when Bet365 market evidence is missing', () => {
  const context = footballDecisionContext({
    liveMode: false,
    historical: { seasonsObserved: 5, fixturesStored: 500, playersDocumented: 400, refereesDocumented: 40, lineupsStored: 300, statisticsStored: 300, injuriesStored: 100, oddsSnapshots: 500, freshnessScore: 90 },
    dataQuality: { completeness: 90, freshness: 90, consistency: 90, sourceReliability: 90 },
    market: { bet365Observed: false, marketFreshness: 95, priceDepth: 95, movementTraceability: 95 }
  });
  assert.equal(context.market.bet365Observed, false);
  assert.ok(context.blockers.includes('BET365_MARKET_REQUIRED'));
  assert.equal(context.readyForCommitteeReview, false);
});

test('Bet365 market evidence remains mandatory in live mode', () => {
  const context = footballDecisionContext({
    liveMode: true,
    historical: { seasonsObserved: 1, fixturesStored: 20, freshnessScore: 30 },
    live: {
      clockAvailable: true,
      scoreAvailable: true,
      shotsAvailable: true,
      shotsOnTargetAvailable: true,
      xgAvailable: true,
      dangerousAttacksAvailable: true,
      possessionAvailable: true,
      cardsAvailable: true,
      substitutionsAvailable: true,
      incidentsAvailable: true,
      freshnessScore: 95
    },
    dataQuality: { completeness: 90, freshness: 95, consistency: 90, sourceReliability: 90 },
    market: { bet365Observed: false, marketFreshness: 90, priceDepth: 80, movementTraceability: 80 }
  });
  assert.ok(context.blockers.includes('BET365_MARKET_REQUIRED'));
  assert.equal(context.readyForCommitteeReview, false);
});
