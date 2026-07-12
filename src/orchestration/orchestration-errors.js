class OrchestrationError extends Error {
  constructor(message, reasonCode, stage) {
    super(message);
    this.name = 'OrchestrationError';
    this.reasonCode = reasonCode || 'ORCHESTRATION_ERROR';
    this.stage = stage || null;
  }
}

function toSafeError(error, fallbackReasonCode) {
  const message = error && error.message ? String(error.message) : 'Unknown orchestration error';
  return {
    name: error && error.name ? String(error.name) : 'Error',
    message,
    reasonCode: error && error.reasonCode ? String(error.reasonCode) : fallbackReasonCode
  };
}

module.exports = { OrchestrationError, toSafeError };
