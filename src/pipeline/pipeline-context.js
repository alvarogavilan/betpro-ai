const DEFAULT_SAFETY_FLAGS = Object.freeze({
  realBettingEnabled: false,
  autoPublishEnabled: false,
  automaticPaymentsEnabled: false,
  humanApprovalRequired: true,
  telegramRealSendEnabled: false,
});

function stableRequestId(input = {}, timestamp) {
  const base = [input.eventId, input.match, input.market, input.selection, timestamp].filter(Boolean).join('|');
  let hash = 0;
  for (let i = 0; i < base.length; i++) hash = ((hash << 5) - hash + base.charCodeAt(i)) | 0;
  return `pipe-${Math.abs(hash).toString(36)}`;
}

export function createPipelineContext(input = {}, deps = {}) {
  const now = deps.now || (() => new Date());
  const timestamp = deps.timestamp || now().toISOString();
  const safetyFlags = Object.freeze({ ...DEFAULT_SAFETY_FLAGS, ...(deps.safetyFlags || {}), realBettingEnabled: false, autoPublishEnabled: false, automaticPaymentsEnabled: false, humanApprovalRequired: true, telegramRealSendEnabled: false });
  return Object.freeze({
    requestId: deps.requestId || input.requestId || stableRequestId(input, timestamp),
    timestamp,
    source: deps.source || input.source || 'analysis-demo',
    sport: deps.sport || input.sport || 'football',
    competition: deps.competition || input.competition || null,
    eventId: deps.eventId || input.eventId || input.id || null,
    market: input.market || deps.market || '1X2',
    safetyFlags,
    metadata: Object.freeze({ ...(deps.metadata || {}), ...(input.metadata || {}) }),
  });
}

export { DEFAULT_SAFETY_FLAGS };
