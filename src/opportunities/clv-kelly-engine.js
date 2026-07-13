const { clamp, finiteNumber, firstValue } = require('./opportunity-score');
const { normalizeOpportunity } = require('./opportunity-normalizer');

const DEFAULT_SAFETY = Object.freeze({
  demoOnly: true,
  realBettingEnabled: false,
  autoPublishEnabled: false,
  telegramAutoSend: false,
  automaticPaymentsEnabled: false,
  requiresHumanApproval: true,
  noBettingAdvice: true
});

function round2(value) {
  return Math.round(finiteNumber(value) * 100) / 100;
}

function normalizeDecimalOdd(value, fallback = 2) {
  const odd = finiteNumber(value, fallback);
  return odd > 1 ? round2(odd) : fallback;
}

function impliedProbabilityPct(decimalOdd) {
  const odd = normalizeDecimalOdd(decimalOdd);
  return round2(100 / odd);
}

function modelProbabilityPct(input) {
  return clamp(firstValue(input, [
    'modelProbabilityPct',
    'probabilityPct',
    'model.probabilityPct',
    'probability.modelPct',
    'forecast.probabilityPct'
  ], input.confidence ?? input.score ?? 50), 0, 100);
}

function explicitModelProbabilityPct(input = {}) {
  const value = firstValue(input, [
    'modelProbabilityPct',
    'probabilityPct',
    'model.probabilityPct',
    'probability.modelPct',
    'forecast.probabilityPct'
  ], null);
  if (value === null) return null;
  const probability = Number(value);
  return Number.isFinite(probability) ? clamp(probability, 0, 100) : null;
}

function calculateClv(input = {}) {
  const opportunity = normalizeOpportunity(input);
  const normalizedBlocked = opportunity.blocked;
  const entryOdd = normalizeDecimalOdd(firstValue(input, ['entryOdd', 'currentOdd', 'odd', 'odds.current'], 2));
  const currentMarketOdd = normalizeDecimalOdd(firstValue(input, ['currentMarketOdd', 'marketOdd', 'closingOdd', 'odds.market'], entryOdd));
  const projectedClosingOdd = normalizeDecimalOdd(firstValue(input, ['projectedClosingOdd', 'projectedCloseOdd', 'clv.projectedClosingOdd'], currentMarketOdd));
  const fairOdd = normalizeDecimalOdd(firstValue(input, ['fairOdd', 'model.fairOdd', 'value.fairOdd'], entryOdd));
  const closingReferenceOdd = Math.min(currentMarketOdd, projectedClosingOdd, fairOdd);
  const clvPct = round2(((entryOdd - closingReferenceOdd) / entryOdd) * 100);
  const edgePct = round2(impliedProbabilityPct(closingReferenceOdd) - impliedProbabilityPct(entryOdd));
  const score = clamp(50 + clvPct * 7 + opportunity.confidence * 0.18 + Math.max(0, opportunity.expectedEdge) * 1.4 - opportunity.risk * 0.12, 0, 100);
  const grade = score >= 85 ? 'A' : score >= 72 ? 'B' : score >= 58 ? 'C' : 'WATCH';
  const decision = !normalizedBlocked && score >= 72 && clvPct > 0 ? 'CLV_REVIEW' : 'CLV_WATCH';

  return {
    ok: true,
    mode: 'demo-closing-line-value-v1',
    opportunityId: opportunity.opportunityId,
    eventId: opportunity.eventId,
    market: opportunity.market,
    selection: opportunity.selection,
    entryOdd,
    currentMarketOdd,
    projectedClosingOdd,
    fairOdd,
    closingReferenceOdd,
    clvPct,
    edgePct,
    score,
    grade,
    decision,
    safety: { ...DEFAULT_SAFETY },
    generatedAt: new Date().toISOString()
  };
}

function calculateKelly(input = {}) {
  const opportunity = normalizeOpportunity(input);
  const decimalOdd = normalizeDecimalOdd(firstValue(input, ['odd', 'entryOdd', 'currentOdd', 'odds.current'], 2));
  const explicitProbabilityPct = explicitModelProbabilityPct(input);
  if (explicitProbabilityPct === null) {
    return {
      ok: true,
      mode: 'demo-kelly-staking-v1',
      opportunityId: opportunity.opportunityId,
      eventId: opportunity.eventId,
      market: opportunity.market,
      selection: opportunity.selection,
      bankroll: Math.max(0, finiteNumber(firstValue(input, ['bankroll', 'bankrollAmount'], 1000), 1000)),
      decimalOdd,
      modelProbabilityPct: null,
      fullKellyPct: 0,
      halfKellyPct: 0,
      quarterKellyPct: 0,
      eighthKellyPct: 0,
      fraction: clamp(firstValue(input, ['kellyFraction', 'fraction'], 0.25), 0, 1),
      capPct: clamp(firstValue(input, ['maxStakePct', 'capPct'], 1.25), 0, 5),
      recommendedPct: 0,
      recommendedStake: 0,
      decision: 'NO_STAKE',
      reasonCodes: ['MODEL_PROBABILITY_MISSING'],
      metricsSource: { modelProbabilityPct: 'missing', kelly: 'blocked_missing_model_probability' },
      safety: { ...DEFAULT_SAFETY },
      generatedAt: new Date().toISOString()
    };
  }
  const probability = explicitProbabilityPct / 100;
  const netOdds = decimalOdd - 1;
  const fullKellyPct = netOdds > 0 ? Math.max(0, ((netOdds * probability - (1 - probability)) / netOdds) * 100) : 0;
  const fraction = clamp(firstValue(input, ['kellyFraction', 'fraction'], 0.25), 0, 1);
  const capPct = clamp(firstValue(input, ['maxStakePct', 'capPct'], 1.25), 0, 5);
  const bankroll = Math.max(0, finiteNumber(firstValue(input, ['bankroll', 'bankrollAmount'], 1000), 1000));
  const riskMultiplier = clamp((100 - opportunity.risk) / 100, 0.1, 1);
  const confidenceMultiplier = clamp(opportunity.confidence / 90, 0.25, 1);
  const recommendedPct = round2(Math.min(capPct, fullKellyPct * fraction * riskMultiplier * confidenceMultiplier));
  const recommendedStake = round2(bankroll * recommendedPct / 100);
  const decision = !opportunity.blocked && recommendedPct > 0 ? 'STAKE_REVIEW' : 'NO_STAKE';

  return {
    ok: true,
    mode: 'demo-kelly-staking-v1',
    opportunityId: opportunity.opportunityId,
    eventId: opportunity.eventId,
    market: opportunity.market,
    selection: opportunity.selection,
    bankroll,
    decimalOdd,
    modelProbabilityPct: round2(probability * 100),
    fullKellyPct: round2(fullKellyPct),
    halfKellyPct: round2(fullKellyPct / 2),
    quarterKellyPct: round2(fullKellyPct / 4),
    eighthKellyPct: round2(fullKellyPct / 8),
    fraction,
    capPct,
    recommendedPct,
    recommendedStake,
    decision,
    safety: { ...DEFAULT_SAFETY },
    generatedAt: new Date().toISOString()
  };
}

function analyzeClvKelly(input = {}) {
  return {
    ok: true,
    mode: 'demo-clv-kelly-engine-v1',
    opportunity: normalizeOpportunity(input),
    clv: calculateClv(input),
    kelly: calculateKelly(input),
    safety: { ...DEFAULT_SAFETY },
    generatedAt: new Date().toISOString()
  };
}

module.exports = {
  DEFAULT_SAFETY,
  impliedProbabilityPct,
  calculateClv,
  calculateKelly,
  analyzeClvKelly
};
