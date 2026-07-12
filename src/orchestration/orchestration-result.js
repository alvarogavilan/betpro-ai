const { FORCED_SAFETY } = require('./safety-guard');

function unique(values) { return [...new Set((values || []).filter(Boolean))]; }

function createResult(parts) {
  return {
    orchestrationId: parts.orchestrationId,
    eventId: parts.eventId || null,
    startedAt: parts.startedAt,
    completedAt: parts.completedAt,
    status: parts.status,
    currentStage: parts.currentStage,
    pipeline: parts.pipeline || null,
    rules: parts.rules || null,
    radar: parts.radar || null,
    ranking: parts.ranking || null,
    decision: parts.decision || null,
    report: parts.report || null,
    trace: parts.trace || [],
    warnings: parts.warnings || [],
    errors: parts.errors || [],
    reasonCodes: unique(parts.reasonCodes),
    safety: { ...FORCED_SAFETY, ...(parts.safety || {}) },
    metadata: parts.metadata || {}
  };
}

module.exports = { createResult, unique };
