const { RADAR_STATES, clampPercent, normalizeRisk } = require('./radar-result');

function firstDefined(source, fields) {
  for (const field of fields) {
    if (source && source[field] !== undefined && source[field] !== null) return source[field];
  }
  return undefined;
}

function extractConfidence(match) {
  return clampPercent(firstDefined(match, ['confidence', 'betProScore', 'score', 'globalScore', 'confianza']));
}

function hasExistingOpportunitySignal(match, confidence) {
  if (!match) return false;
  if (match.opportunity === true || match.isOpportunity === true) return true;
  if (match.status === 'OPPORTUNITY' || match.classification === 'OPPORTUNITY') return true;
  return confidence >= 78 && Boolean(match.market || match.pick || match.selection || match.betReal?.exists);
}

function hasExistingAnalyzeSignal(match, confidence) {
  if (!match) return false;
  if (match.analyze === true || match.needsAnalysis === true) return true;
  if (match.status === 'ANALYZE' || match.classification === 'ANALYZE') return true;
  return confidence >= 55;
}

function hasExistingWatchSignal(match) {
  if (!match) return false;
  if (match.watch === true || match.live === true) return true;
  if (match.status === 'WATCH' || match.classification === 'WATCH') return true;
  return Boolean(match.id || match.eventId || match.fixtureId);
}

function classifyMatch(match) {
  const eventId = firstDefined(match, ['eventId', 'id', 'fixtureId']);
  const confidence = extractConfidence(match);
  const risk = normalizeRisk(firstDefined(match, ['risk', 'riskLevel', 'riesgo']));
  const reasonCodes = [];
  let currentState = RADAR_STATES.IGNORED;

  if (!eventId) {
    reasonCodes.push('MISSING_EVENT_ID');
  } else if (hasExistingOpportunitySignal(match, confidence)) {
    currentState = RADAR_STATES.OPPORTUNITY;
    reasonCodes.push('EXISTING_OPPORTUNITY_SIGNAL');
  } else if (hasExistingAnalyzeSignal(match, confidence)) {
    currentState = RADAR_STATES.ANALYZE;
    reasonCodes.push('EXISTING_ANALYZE_SIGNAL');
  } else if (hasExistingWatchSignal(match)) {
    currentState = RADAR_STATES.WATCH;
    reasonCodes.push('EXISTING_LIVE_MATCH_SIGNAL');
  } else {
    reasonCodes.push('NO_EXISTING_SIGNAL');
  }

  return {
    eventId: eventId == null ? 'unknown' : String(eventId),
    currentState,
    reasonCodes,
    confidence,
    risk
  };
}

module.exports = { classifyMatch };
