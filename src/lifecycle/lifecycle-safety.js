'use strict';

const { ERROR_CODES } = require('./lifecycle-errors');

const FORCED_SAFETY = Object.freeze({
  requiresHumanApproval: true,
  realBettingEnabled: false,
  autoPublishEnabled: false,
  telegramAutoSend: false,
  automaticPaymentsEnabled: false,
  externalActionExecuted: false,
});

const BLOCKING_FLAGS = Object.freeze({
  realBettingEnabled: true,
  autoPublishEnabled: true,
  telegramAutoSend: true,
  automaticPaymentsEnabled: true,
  requiresHumanApproval: false,
});

function evaluateSafety(inputSafety) {
  const reasonCodes = [];
  const safety = Object.assign({}, inputSafety || {}, FORCED_SAFETY);

  Object.keys(BLOCKING_FLAGS).forEach((key) => {
    if (inputSafety && inputSafety[key] === BLOCKING_FLAGS[key]) {
      reasonCodes.push(`${ERROR_CODES.SAFETY_BLOCK}_${key}`);
    }
  });

  return { blocked: reasonCodes.length > 0, reasonCodes, safety };
}

module.exports = { FORCED_SAFETY, evaluateSafety };
