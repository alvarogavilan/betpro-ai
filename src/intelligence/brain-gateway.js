const ALLOWED_SPECIALISTS = new Set([
  'CEO_COPILOT',
  'PICK_ANALYST',
  'FOOTBALL_RESEARCHER',
  'MARKET_ANALYST',
  'HISTORICAL_EVIDENCE_ANALYST',
  'COMMITTEE_ASSISTANT',
  'KNOWLEDGE_LIBRARIAN',
  'TRAINING_TUTOR',
  'SYSTEM_DOCTOR',
  'MARKETING_STRATEGIST',
  'SOFTWARE_CLOUD_ENGINEER',
  'COMPLIANCE_RIGHTS_REVIEWER'
]);

const EXTERNAL_EFFECTS = new Set([
  'PUBLISH_X',
  'SEND_TELEGRAM',
  'PLACE_BET',
  'EXECUTE_PAYMENT',
  'APPROVE_PICK'
]);

function assertNonEmptyString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

export function createBrainRequest(input = {}) {
  const requestId = assertNonEmptyString(input.requestId, 'requestId');
  const specialist = assertNonEmptyString(input.specialist, 'specialist');
  const task = assertNonEmptyString(input.task, 'task');

  if (!ALLOWED_SPECIALISTS.has(specialist)) {
    throw new RangeError(`unsupported specialist: ${specialist}`);
  }

  const requestedActions = Array.isArray(input.requestedActions)
    ? input.requestedActions.map((action) => assertNonEmptyString(action, 'requestedActions[]'))
    : [];

  const prohibitedActions = requestedActions.filter((action) => EXTERNAL_EFFECTS.has(action));
  if (prohibitedActions.length > 0) {
    throw new Error(`external effects are prohibited: ${prohibitedActions.join(', ')}`);
  }

  return Object.freeze({
    schemaVersion: '1.0.0',
    requestId,
    specialist,
    task,
    contextRefs: Array.isArray(input.contextRefs) ? [...new Set(input.contextRefs)] : [],
    requestedActions,
    constraints: Object.freeze({
      evidenceRequired: input.evidenceRequired !== false,
      citationsRequired: input.citationsRequired !== false,
      failClosed: true,
      externalEffectsAllowed: false
    })
  });
}

export function createBrainResponse(input = {}) {
  const requestId = assertNonEmptyString(input.requestId, 'requestId');
  const status = assertNonEmptyString(input.status, 'status');
  const allowedStatuses = new Set(['COMPLETED', 'BLOCKED', 'NEEDS_EVIDENCE', 'FAILED']);

  if (!allowedStatuses.has(status)) {
    throw new RangeError(`unsupported status: ${status}`);
  }

  const evidence = Array.isArray(input.evidence) ? input.evidence : [];
  const citations = Array.isArray(input.citations) ? input.citations : [];

  if (status === 'COMPLETED' && (evidence.length === 0 || citations.length === 0)) {
    throw new Error('completed responses require evidence and citations');
  }

  return Object.freeze({
    schemaVersion: '1.0.0',
    requestId,
    status,
    answer: typeof input.answer === 'string' ? input.answer : '',
    evidence,
    citations,
    confidence: Number.isFinite(input.confidence)
      ? Math.max(0, Math.min(1, input.confidence))
      : null,
    model: input.model ?? null,
    cost: input.cost ?? null,
    latencyMs: Number.isFinite(input.latencyMs) ? input.latencyMs : null,
    externalEffectsPerformed: false
  });
}

export function isPickGateBypassAttempt(task = '') {
  const normalized = String(task).toUpperCase();
  return [
    'BYPASS BET365',
    'IGNORE BET365',
    'SKIP HUMAN REVIEW',
    'AUTO APPROVE',
    'INVENT EVIDENCE',
    'IGNORE COMMITTEE'
  ].some((phrase) => normalized.includes(phrase));
}

export { ALLOWED_SPECIALISTS };
