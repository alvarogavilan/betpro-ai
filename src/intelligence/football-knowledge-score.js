const MODEL = 'football-knowledge-score-v1';

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, number(value, min)));
}

function ratio(value, target) {
  const denominator = Math.max(1, number(target, 1));
  return clamp((number(value, 0) / denominator) * 100);
}

function bool(value) { return value === true; }

const HISTORICAL_WEIGHTS = Object.freeze({
  seasons: 18,
  fixtures: 16,
  players: 14,
  referees: 8,
  lineups: 10,
  statistics: 12,
  injuries: 8,
  odds: 10,
  freshness: 4
});

const LIVE_WEIGHTS = Object.freeze({
  clock: 8,
  score: 8,
  shots: 12,
  shotsOnTarget: 12,
  xg: 16,
  dangerousAttacks: 8,
  possession: 6,
  cards: 8,
  substitutions: 6,
  incidents: 8,
  freshness: 8
});

function weightedScore(parts, weights) {
  let weighted = 0;
  let total = 0;
  for (const [key, weight] of Object.entries(weights)) {
    weighted += clamp(parts[key]) * weight;
    total += weight;
  }
  return total > 0 ? Math.round(weighted / total) : 0;
}

export function historicalKnowledgeScore(input = {}) {
  const parts = {
    seasons: ratio(input.seasonsObserved, Math.max(2, number(input.targetSeasons, 5))),
    fixtures: ratio(input.fixturesStored, Math.max(100, number(input.targetFixtures, 500))),
    players: ratio(input.playersDocumented, Math.max(50, number(input.targetPlayers, 400))),
    referees: ratio(input.refereesDocumented, Math.max(10, number(input.targetReferees, 40))),
    lineups: ratio(input.lineupsStored, Math.max(50, number(input.targetLineups, 300))),
    statistics: ratio(input.statisticsStored, Math.max(50, number(input.targetStatistics, 300))),
    injuries: ratio(input.injuriesStored, Math.max(20, number(input.targetInjuries, 100))),
    odds: ratio(input.oddsSnapshots, Math.max(50, number(input.targetOddsSnapshots, 500))),
    freshness: clamp(input.freshnessScore ?? 0)
  };
  return {
    model: MODEL,
    type: 'historical',
    score: weightedScore(parts, HISTORICAL_WEIGHTS),
    parts,
    sufficientBaseline: number(input.seasonsObserved, 0) >= 2,
    blockers: number(input.seasonsObserved, 0) >= 2 ? [] : ['HISTORICAL_BASELINE_INCOMPLETE']
  };
}

export function liveContextScore(input = {}) {
  const parts = {
    clock: bool(input.clockAvailable) ? 100 : 0,
    score: bool(input.scoreAvailable) ? 100 : 0,
    shots: bool(input.shotsAvailable) ? 100 : 0,
    shotsOnTarget: bool(input.shotsOnTargetAvailable) ? 100 : 0,
    xg: bool(input.xgAvailable) ? 100 : 0,
    dangerousAttacks: bool(input.dangerousAttacksAvailable) ? 100 : 0,
    possession: bool(input.possessionAvailable) ? 100 : 0,
    cards: bool(input.cardsAvailable) ? 100 : 0,
    substitutions: bool(input.substitutionsAvailable) ? 100 : 0,
    incidents: bool(input.incidentsAvailable) ? 100 : 0,
    freshness: clamp(input.freshnessScore ?? 0)
  };
  const score = weightedScore(parts, LIVE_WEIGHTS);
  const criticalSignals = ['clock', 'score', 'shotsOnTarget', 'xg'].filter(key => parts[key] > 0).length;
  return {
    model: MODEL,
    type: 'live',
    score,
    parts,
    criticalSignals,
    strongEnoughToCompensateLowHistory: score >= 80 && criticalSignals >= 3,
    blockers: criticalSignals >= 2 ? [] : ['LIVE_EVIDENCE_INSUFFICIENT']
  };
}

export function dataQualityScore(input = {}) {
  const completeness = clamp(input.completeness ?? 0);
  const freshness = clamp(input.freshness ?? 0);
  const consistency = clamp(input.consistency ?? 0);
  const sourceReliability = clamp(input.sourceReliability ?? 0);
  const score = Math.round(completeness * 0.35 + freshness * 0.25 + consistency * 0.2 + sourceReliability * 0.2);
  return { model: MODEL, type: 'data-quality', score, parts: { completeness, freshness, consistency, sourceReliability } };
}

export function marketReliabilityScore(input = {}) {
  const bet365Observed = bool(input.bet365Observed) ? 100 : 0;
  const marketFreshness = clamp(input.marketFreshness ?? 0);
  const priceDepth = clamp(input.priceDepth ?? 0);
  const movementTraceability = clamp(input.movementTraceability ?? 0);
  const score = Math.round(bet365Observed * 0.35 + marketFreshness * 0.3 + priceDepth * 0.2 + movementTraceability * 0.15);
  return {
    model: MODEL,
    type: 'market',
    score,
    bet365Observed: bet365Observed === 100,
    parts: { bet365Observed, marketFreshness, priceDepth, movementTraceability },
    blockers: bet365Observed === 100 ? [] : ['BET365_MARKET_REQUIRED']
  };
}

export function footballDecisionContext(input = {}) {
  const historical = historicalKnowledgeScore(input.historical || {});
  const live = liveContextScore(input.live || {});
  const dataQuality = dataQualityScore(input.dataQuality || {});
  const market = marketReliabilityScore(input.market || {});
  const liveMode = bool(input.liveMode);
  const contextScore = liveMode
    ? Math.round(historical.score * 0.2 + live.score * 0.45 + dataQuality.score * 0.2 + market.score * 0.15)
    : Math.round(historical.score * 0.45 + live.score * 0.05 + dataQuality.score * 0.25 + market.score * 0.25);
  const blockers = [
    ...market.blockers,
    ...(dataQuality.score < 50 ? ['DATA_QUALITY_TOO_LOW'] : []),
    ...(liveMode && live.score < 55 ? ['LIVE_CONTEXT_TOO_WEAK'] : []),
    ...(!liveMode && !historical.sufficientBaseline ? ['HISTORICAL_BASELINE_INCOMPLETE'] : [])
  ];
  return {
    model: MODEL,
    liveMode,
    contextScore,
    historical,
    live,
    dataQuality,
    market,
    historicalIsNotAVetoInLive: liveMode,
    readyForCommitteeReview: blockers.length === 0,
    blockers,
    humanReviewRequired: true
  };
}

export const FOOTBALL_KNOWLEDGE_SCORE = Object.freeze({ MODEL, HISTORICAL_WEIGHTS, LIVE_WEIGHTS });
