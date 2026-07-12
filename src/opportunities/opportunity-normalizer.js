const { firstValue, normalizeScore, normalizePriority } = require('./opportunity-score');
const { evaluateOpportunitySafety } = require('./opportunity-safety');
const { buildOpportunityExplanation } = require('./opportunity-explanation');
const { buildOpportunityResult } = require('./opportunity-result');

const RADAR_STATES = ['OPPORTUNITY', 'ANALYZE', 'WATCH', 'IGNORED'];

function text(value, fallback) {
  return value === undefined || value === null || value === '' ? fallback : String(value);
}

function normalizeRadarState(value) {
  const state = String(value || '').toUpperCase();
  return RADAR_STATES.includes(state) ? state : 'WATCH';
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
  const reasonCodes = [...safety.reasonCodes];
  const blockedReasons = [...safety.blockedReasons];
  if (ruleBlocked) {
    reasonCodes.push('RULE_STATUS_BLOCKED');
    blockedReasons.push('RULE_STATUS_BLOCKED');
  }
  if (radarState === 'IGNORED' && scores.dataQuality <= 0 && scores.confidence <= 0) {
    reasonCodes.push('IGNORED_INSUFFICIENT_EVIDENCE');
    blockedReasons.push('IGNORED_INSUFFICIENT_EVIDENCE');
  }
  for (const field of missingData) reasonCodes.push(`MISSING_${field.toUpperCase()}`);

  const base = {
    opportunityId, eventId, market, selection, radarState, ...scores, ruleStatus,
    blocked: safety.blocked || ruleBlocked || blockedReasons.includes('IGNORED_INSUFFICIENT_EVIDENCE'),
    blockedReasons: [...new Set(blockedReasons)],
    reasonCodes: [...new Set(reasonCodes)],
    createdAt: text(firstValue(source, ['createdAt', 'created_at', 'timestamp'], null), null)
  };
  base.priority = normalizePriority(base);
  base.explanation = buildOpportunityExplanation(base, missingData);
  return buildOpportunityResult(base);
}

module.exports = { RADAR_STATES, normalizeOpportunity, normalizeRadarState, normalizeRuleStatus };
