const SAFE_FLAGS = Object.freeze({
  requiresHumanApproval: true,
  realBettingEnabled: false,
  autoPublishEnabled: false,
  telegramAutoSend: false,
  automaticPaymentsEnabled: false
});

const BLOCKING_FLAGS = Object.freeze([
  ['realBettingEnabled', true, 'REAL_BETTING_ENABLED'],
  ['autoPublishEnabled', true, 'AUTO_PUBLISH_ENABLED'],
  ['telegramAutoSend', true, 'TELEGRAM_AUTO_SEND_ENABLED'],
  ['automaticPaymentsEnabled', true, 'AUTOMATIC_PAYMENTS_ENABLED'],
  ['requiresHumanApproval', false, 'HUMAN_APPROVAL_REQUIRED']
]);

function readBoolean(input, keys) {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(input || {}, key)) return input[key] === true;
  }
  return undefined;
}

function evaluateOpportunitySafety(input) {
  const source = input && typeof input === 'object' ? input : {};
  const values = {
    realBettingEnabled: readBoolean(source, ['realBettingEnabled', 'real_betting_enabled', 'bettingEnabled', 'liveBettingEnabled']) === true,
    autoPublishEnabled: readBoolean(source, ['autoPublishEnabled', 'auto_publish_enabled', 'publishEnabled', 'autoPublish']) === true,
    telegramAutoSend: readBoolean(source, ['telegramAutoSend', 'telegram_auto_send', 'sendTelegram', 'telegramEnabled']) === true,
    automaticPaymentsEnabled: readBoolean(source, ['automaticPaymentsEnabled', 'automatic_payments_enabled', 'paymentsEnabled', 'autoPayments']) === true,
    requiresHumanApproval: readBoolean(source, ['requiresHumanApproval', 'requires_human_approval', 'humanApprovalRequired', 'humanApproved'])
  };

  if (values.requiresHumanApproval === undefined) values.requiresHumanApproval = true;

  const blockedReasons = [];
  const reasonCodes = [];
  for (const [field, unsafeValue, code] of BLOCKING_FLAGS) {
    if (values[field] === unsafeValue) {
      blockedReasons.push(code);
      reasonCodes.push(code);
    }
  }

  return {
    blocked: blockedReasons.length > 0,
    blockedReasons,
    reasonCodes,
    safeFlags: { ...SAFE_FLAGS }
  };
}

module.exports = { SAFE_FLAGS, evaluateOpportunitySafety };
