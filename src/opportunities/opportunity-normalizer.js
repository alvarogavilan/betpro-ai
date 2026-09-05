const { firstValue, finiteNumber, normalizeScore, normalizePriority } = require('./opportunity-score');
const { evaluateOpportunitySafety } = require('./opportunity-safety');
const { buildOpportunityExplanation } = require('./opportunity-explanation');
const { buildOpportunityResult } = require('./opportunity-result');

const RADAR_STATES = ['OPPORTUNITY', 'ANALYZE', 'WATCH', 'IGNORED', 'BLOCKED'];

function text(value, fallback) {
  return value === undefined || value === null || value === '' ? fallback : String(value);
}

function normalizeRadarState(value) {
  const state = String(value || '').toUpperCase();
  return RADAR_STATES.includes(state) ? state : 'WATCH';
}

function normalizeDecimalOdd(input) {
  const odd = finiteNumber(firstValue(input, ['odd', 'entryOdd', 'currentOdd', 'odds.current', 'price'], NaN), NaN);
  return Number.isFinite(odd) ? odd : null;
}

function normalizeRuleStatus(input) {
  const value = String(firstValue(input, ['ruleStatus', 'rules.status', 'rule.status', 'decision.ruleStatus'], 'UNKNOWN')).toUpperCase();
  if (['BLOCKED', 'REJECTED', 'DENY', 'DENIED'].includes(value)) return 'BLOCKED';
  if (['PASSED', 'ALLOW', 'ALLOWED', 'OK'].includes(value)) return 'PASSED';
  return value || 'UNKNOWN';
}

function normalizeOpportunity(input, index = 0) {
  const source = input && typeof input === 'object' ? input : {};
  const missingData = [];
  const opportunityId = text(firstValue(source, ['opportunityId', 'id', 'pickId', 'candidateId'], `OPPORTUNITY-${String(index).padStart(4, '0')}`), `OPPORTUNITY-${index}`);
  const eventId = text(firstValue(source, ['eventId', 'fixtureId', 'matchId', 'fixture.id', 'event.id'], 'UNKNOWN_EVENT'), 'UNKNOWN_EVENT');
  const market = text(firstValue(source, ['market', 'market.name', 'forecast.market', 'pick.market'], 'UNKNOWN_MARKET'), 'UNKNOWN_MARKET');
  const selection = text(firstValue(source, ['selection', 'pick', 'market.selection', 'forecast.pick'], 'UNKNOWN_SELECTION'), 'UNKNOWN_SELECTION');
  for (const [name, value] of [['eventId', eventId], ['market', market], ['selection', selection]]) {
    if (String(value).startsWith('UNKNOWN_')) missingData.push(name);
  }

  const radarState = normalizeRadarState(firstValue(source, ['radarState', 'radar.state', 'state', 'status'], 'WATCH'));
  const scores = normalizeScore(source);
  const safety = evaluateOpportunitySafety(source);
  const ruleStatus = normalizeRuleStatus(source);
  const ruleBlocked = ruleStatus === 'BLOCKED';
  const sourceReasonCodes = Array.isArray(source.reasonCodes) ? source.reasonCodes.filter(Boolean).map(String) : [];
  const sourceBlockedReasons = Array.isArray(source.blockedReasons) ? source.blockedReasons.filter(Boolean).map(String) : [];
  const reasonCodes = [...safety.reasonCodes, ...sourceReasonCodes];
  const blockedReasons = [...safety.blockedReasons, ...sourceBlockedReasons];
  if (ruleBlocked) {
    reasonCodes.push('RULE_STATUS_BLOCKED');
    blockedReasons.push('RULE_STATUS_BLOCKED');
  }
  const odd = normalizeDecimalOdd(source);
  const hasExplicitOdd = odd !== null;
  const insufficientData = missingData.length > 0 || scores.dataQuality < 40 || scores.confidence < 20;
  if (insufficientData) {
    reasonCodes.push('INSUFFICIENT_DATA');
    blockedReasons.push('INSUFFICIENT_DATA');
  }
  if (hasExplicitOdd && odd <= 1) {
    reasonCodes.push('INVALID_ODD');
    blockedReasons.push('INVALID_ODD');
  }

  // Missing EV is fail-closed, but it must not masquerade as a genuine 0% / negative EV verdict.
  // This keeps the quality gate unchanged while making the PREMATCH blocker diagnostically true.
  if (!Number.isFinite(scores.expectedValue)) {
    reasonCodes.push('EXPECTED_VALUE_MISSING');
    blockedReasons.push('EXPECTED_VALUE_MISSING');
  } else if (scores.expectedValue <= 0) {
    reasonCodes.push('NON_POSITIVE_EXPECTED_VALUE');
    blockedReasons.push('NON_POSITIVE_EXPECTED_VALUE');
  }
  if (scores.risk >= 85) {
    reasonCodes.push('EXCESSIVE_RISK');
    blockedReasons.push('EXCESSIVE_RISK');
  }
  if (radarState === 'IGNORED' && scores.dataQuality <= 0 && scores.confidence <= 0) {
    reasonCodes.push('IGNORED_INSUFFICIENT_EVIDENCE');
    blockedReasons.push('IGNORED_INSUFFICIENT_EVIDENCE');
  }
  for (const field of missingData) reasonCodes.push(`MISSING_${field.toUpperCase()}`);

  const base = {
    opportunityId, eventId, market, selection, radarState, ...scores, odd, ruleStatus,
    blocked: safety.blocked || blockedReasons.length > 0,
    blockedReasons: [...new Set(blockedReasons)],
    reasonCodes: [...new Set(reasonCodes)],
    metricsSource: source.metricsSource || null,
    availableOdds: Array.isArray(source.availableOdds) ? source.availableOdds : [],
    consensusTrace: source.consensusTrace || null,
    bookmaker: source.bookmaker || source.provider || null,
    modelProbabilityPct: source.modelProbabilityPct ?? null,
    fairOdd: source.fairOdd ?? null,
    createdAt: text(firstValue(source, ['createdAt', 'created_at', 'timestamp'], null), null)
  };
  base.priority = normalizePriority(base);
  base.explanation = buildOpportunityExplanation(base, missingData);
  return buildOpportunityResult(base);
}

module.exports = { RADAR_STATES, normalizeOpportunity, normalizeRadarState, normalizeRuleStatus, normalizeDecimalOdd };