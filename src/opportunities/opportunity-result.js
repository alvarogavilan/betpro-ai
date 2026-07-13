const { SAFE_FLAGS } = require('./opportunity-safety');

function buildOpportunityResult(fields) {
  return {
    opportunityId: fields.opportunityId,
    eventId: fields.eventId,
    market: fields.market,
    selection: fields.selection,
    radarState: fields.radarState,
    overallScore: fields.overallScore,
    priority: fields.priority,
    confidence: fields.confidence,
    risk: fields.risk,
    expectedEdge: fields.expectedEdge,
    expectedValue: fields.expectedValue,
    dataQuality: fields.dataQuality,
    ruleStatus: fields.ruleStatus,
    blocked: fields.blocked,
    blockedReasons: fields.blockedReasons,
    reasonCodes: fields.reasonCodes,
    metricsSource: fields.metricsSource,
    explanation: fields.explanation,
    ...SAFE_FLAGS,
    createdAt: fields.createdAt
  };
}

module.exports = { buildOpportunityResult };
