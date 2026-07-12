'use strict';

const { sanitize } = require('./lifecycle-history');

function createResult(fields) {
  return sanitize({
    transitionId: fields.transitionId,
    opportunityId: fields.opportunityId,
    eventId: fields.eventId,
    previousState: fields.previousState,
    currentState: fields.currentState,
    requestedState: fields.requestedState,
    transitionStatus: fields.transitionStatus,
    actor: fields.actor || null,
    reasonCodes: fields.reasonCodes || [],
    warnings: fields.warnings || [],
    errors: fields.errors || [],
    timestamp: fields.timestamp,
    requestId: fields.requestId,
    history: fields.history || [],
    safety: fields.safety,
    metadata: fields.metadata || {},
  });
}

module.exports = { createResult };
