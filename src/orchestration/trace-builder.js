const { summarize } = require('./orchestration-context');

function createStageTrace(stage, status, startedAt, completedAt, input, output, details) {
  const start = Date.parse(startedAt);
  const end = Date.parse(completedAt);
  return {
    stage,
    status,
    startedAt,
    completedAt,
    durationMs: Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, end - start) : 0,
    inputSummary: summarize(input),
    outputSummary: summarize(output),
    reasonCodes: [...new Set((details && details.reasonCodes) || [])],
    warnings: (details && details.warnings) || [],
    errors: (details && details.errors) || []
  };
}

module.exports = { createStageTrace };
