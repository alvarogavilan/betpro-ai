'use strict';

const ERROR_CODES = Object.freeze({
  INVALID_STATE: 'INVALID_STATE',
  INVALID_TRANSITION: 'INVALID_TRANSITION',
  VERSION_CONFLICT: 'VERSION_CONFLICT',
  HUMAN_APPROVAL_MISSING: 'HUMAN_APPROVAL_MISSING',
  SAFETY_BLOCK: 'SAFETY_BLOCK',
  DUPLICATE_REQUEST: 'DUPLICATE_REQUEST',
  INVALID_INPUT: 'INVALID_INPUT',
});

class LifecycleError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'LifecycleError';
    this.code = code;
  }

  toJSON() {
    return { code: this.code, message: this.message };
  }
}

function safeError(code, message) {
  return { code, message: message || code };
}

module.exports = { ERROR_CODES, LifecycleError, safeError };
