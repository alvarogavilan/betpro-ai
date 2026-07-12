const RADAR_STATES = Object.freeze({
  IGNORED: 'IGNORED',
  WATCH: 'WATCH',
  ANALYZE: 'ANALYZE',
  OPPORTUNITY: 'OPPORTUNITY'
});

const REQUIRED_HUMAN_APPROVAL = true;

function clampPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function normalizeRisk(value) {
  if (value === 'LOW' || value === 'MEDIUM' || value === 'HIGH') return value;
  if (value === 'Bajo') return 'LOW';
  if (value === 'Medio') return 'MEDIUM';
  if (value === 'Alto') return 'HIGH';
  return 'UNKNOWN';
}

function createRadarResult(input) {
  if (!input || !input.eventId) throw new Error('eventId is required');
  if (!Object.prototype.hasOwnProperty.call(RADAR_STATES, input.currentState)) {
    throw new Error(`Invalid radar state: ${input.currentState}`);
  }

  return Object.freeze({
    eventId: String(input.eventId),
    currentState: input.currentState,
    previousState: input.previousState || null,
    reasonCodes: Array.isArray(input.reasonCodes) ? input.reasonCodes.slice() : [],
    updatedAt: input.updatedAt || new Date().toISOString(),
    confidence: clampPercent(input.confidence),
    risk: normalizeRisk(input.risk),
    requiresHumanApproval: REQUIRED_HUMAN_APPROVAL
  });
}

module.exports = {
  RADAR_STATES,
  REQUIRED_HUMAN_APPROVAL,
  createRadarResult,
  clampPercent,
  normalizeRisk
};
