const FORCED_SAFETY = Object.freeze({
  requiresHumanApproval: true,
  realBettingEnabled: false,
  autoPublishEnabled: false,
  telegramAutoSend: false,
  automaticPaymentsEnabled: false
});

const BLOCKING_FLAGS = {
  realBettingEnabled: true,
  autoPublishEnabled: true,
  telegramAutoSend: true,
  automaticPaymentsEnabled: true,
  requiresHumanApproval: false
};

const REASON_BY_FLAG = {
  realBettingEnabled: 'REAL_BETTING_BLOCKED',
  autoPublishEnabled: 'AUTO_PUBLISH_BLOCKED',
  telegramAutoSend: 'TELEGRAM_AUTO_SEND_BLOCKED',
  automaticPaymentsEnabled: 'AUTOMATIC_PAYMENTS_BLOCKED',
  requiresHumanApproval: 'HUMAN_APPROVAL_REQUIRED'
};

function collectSafetyViolations(value, path, violations) {
  if (!value || typeof value !== 'object') return violations;
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectSafetyViolations(item, `${path}[${index}]`, violations));
    return violations;
  }
  for (const key of Object.keys(value).sort()) {
    const nextPath = path ? `${path}.${key}` : key;
    if (Object.prototype.hasOwnProperty.call(BLOCKING_FLAGS, key) && value[key] === BLOCKING_FLAGS[key]) {
      violations.push({ path: nextPath, flag: key, reasonCode: REASON_BY_FLAG[key] });
    }
    collectSafetyViolations(value[key], nextPath, violations);
  }
  return violations;
}

function applySafetyGuard(payload) {
  const violations = collectSafetyViolations(payload, '', []);
  const output = JSON.parse(JSON.stringify(payload || {}));
  output.safety = { ...FORCED_SAFETY };
  if (output.report && output.report.decision) output.report.decision.action = 'NO_ACTION';
  if (violations.length) {
    const error = new Error('Unsafe real operation flags are blocked');
    error.reasonCode = violations[0].reasonCode;
    error.violations = violations;
    throw error;
  }
  return output;
}

module.exports = { FORCED_SAFETY, applySafetyGuard, collectSafetyViolations };
