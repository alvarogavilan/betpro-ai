const RECOVERABLE = new Set(['TIMEOUT','RATE_LIMITED','TEMPORARY_UNAVAILABLE','STALE_CACHE']);
const FATAL = new Set(['CREDENTIAL_MISSING','CREDENTIAL_REJECTED','CONTRACT_INVALID','BET365_REQUIRED','LIVE_STATS_REQUIRED']);

function text(value){ return String(value ?? '').trim(); }

export function classifySystemFailure(input = {}) {
  const code = text(input.code).toUpperCase() || 'UNKNOWN';
  const provider = text(input.provider) || 'unknown';
  const attempts = Number.isFinite(Number(input.attempts)) ? Number(input.attempts) : 0;
  const recoverable = RECOVERABLE.has(code);
  const fatal = FATAL.has(code);
  return {
    code,
    provider,
    severity: fatal ? 'CRITICAL' : recoverable ? 'DEGRADED' : 'UNKNOWN',
    recoverable,
    retryAllowed: recoverable && attempts < 3,
    quarantineProvider: code === 'CONTRACT_INVALID' || code === 'CREDENTIAL_REJECTED',
    requiresHuman: fatal || !recoverable,
    safety: { publish:false,telegram:false,x:false,betting:false,payments:false,humanReviewRequired:true }
  };
}

export function buildRecoveryPlan(input = {}) {
  const diagnosis = classifySystemFailure(input);
  const actions = [];
  if (diagnosis.retryAllowed) actions.push({ type:'RETRY', delaySeconds: Math.min(300, 15 * (2 ** Number(input.attempts || 0))) });
  if (input.cacheAvailable === true && ['TIMEOUT','RATE_LIMITED','TEMPORARY_UNAVAILABLE'].includes(diagnosis.code)) actions.push({ type:'USE_SAFE_CACHE', requireFreshnessCheck:true });
  if (diagnosis.quarantineProvider) actions.push({ type:'QUARANTINE_PROVIDER' });
  if (diagnosis.requiresHuman) actions.push({ type:'OPEN_INCIDENT', includeEvidence:true });
  if (diagnosis.code === 'BET365_REQUIRED' || diagnosis.code === 'LIVE_STATS_REQUIRED') actions.push({ type:'BLOCK_PICK' });
  return { diagnosis, actions, autoRepairPossible: actions.some((item) => ['RETRY','USE_SAFE_CACHE'].includes(item.type)) };
}

export function summarizeSyntheticChecks(checks = []) {
  const normalized = (Array.isArray(checks) ? checks : []).map((check) => ({
    name:text(check.name), ok:check.ok === true, critical:check.critical === true, detail:text(check.detail)
  }));
  const failed = normalized.filter((check) => !check.ok);
  return {
    healthy: failed.length === 0,
    criticalFailure: failed.some((check) => check.critical),
    total: normalized.length,
    passed: normalized.length - failed.length,
    failed,
    externalEffectsExecuted:false,
    humanReviewRequired:true
  };
}
