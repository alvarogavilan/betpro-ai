'use strict';

const { ALLOWED_TRANSITIONS, isValidState } = require('./lifecycle-states');

function isAllowedTransition(from, to) {
  return Boolean(ALLOWED_TRANSITIONS[from] && ALLOWED_TRANSITIONS[from].includes(to));
}

function validateTransition(from, to) {
  if (!isValidState(from) || !isValidState(to)) return { valid: false, code: 'INVALID_STATE' };
  if (from === to) return { valid: true, noChange: true };
  if (!isAllowedTransition(from, to)) return { valid: false, code: 'INVALID_TRANSITION' };
  return { valid: true, noChange: false };
}

module.exports = { isAllowedTransition, validateTransition };
