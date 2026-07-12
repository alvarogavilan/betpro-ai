'use strict';

const { LIFECYCLE_STATES, TRANSITION_STATUS } = require('./lifecycle-states');
const { ERROR_CODES, safeError } = require('./lifecycle-errors');
const { MemoryHistoryRepository, sanitize } = require('./lifecycle-history');
const { validateTransition } = require('./lifecycle-transition');
const { evaluateSafety } = require('./lifecycle-safety');
const { createResult } = require('./lifecycle-result');

function defaultClock() {
  return '1970-01-01T00:00:00.000Z';
}

function defaultIdFactory() {
  return 'transition-static';
}

function normalizeClock(clock) {
  if (typeof clock === 'function') return clock;
  if (clock && typeof clock.now === 'function') return () => clock.now();
  return defaultClock;
}

function normalizeIdFactory(idFactory) {
  if (typeof idFactory === 'function') return idFactory;
  if (idFactory && typeof idFactory.create === 'function') return (input) => idFactory.create('transition', input);
  return defaultIdFactory;
}

function makeAttempt(result) {
  return {
    transitionId: result.transitionId,
    opportunityId: result.opportunityId,
    previousState: result.previousState,
    requestedState: result.requestedState,
    resultingState: result.currentState,
    transitionStatus: result.transitionStatus,
    actor: result.actor,
    reasonCodes: result.reasonCodes,
    timestamp: result.timestamp,
    requestId: result.requestId,
  };
}

function createLifecycleEngine(dependencies) {
  const deps = dependencies || {};
  const clock = normalizeClock(deps.clock);
  const idFactory = normalizeIdFactory(deps.idFactory);
  const historyRepository = deps.historyRepository || new MemoryHistoryRepository();
  const auditLogger = deps.auditLogger || { log: () => undefined };

  function transition(input) {
    const original = input || {};
    const duplicate = original.requestId && historyRepository.findByRequestId(original.requestId);
    if (duplicate) {
      return Object.assign({}, duplicate, {
        transitionStatus: TRANSITION_STATUS.NO_CHANGE,
        reasonCodes: Array.from(new Set([...(duplicate.reasonCodes || []), ERROR_CODES.DUPLICATE_REQUEST])),
      });
    }

    const timestamp = original.timestamp || clock();
    const transitionId = idFactory(original);
    const previousState = original.currentState;
    const requestedState = original.requestedState;
    const baseReasonCodes = Array.isArray(original.reasonCodes) ? original.reasonCodes.slice() : [];
    const safetyCheck = evaluateSafety(original.safety);
    let status = TRANSITION_STATUS.APPLIED;
    let currentState = requestedState;
    const errors = [];
    const warnings = [];
    const reasonCodes = baseReasonCodes.slice();

    try {
      if (!original.opportunityId || !original.requestId || !previousState || !requestedState) {
        status = TRANSITION_STATUS.REJECTED;
        currentState = previousState;
        reasonCodes.push(ERROR_CODES.INVALID_INPUT);
        errors.push(safeError(ERROR_CODES.INVALID_INPUT, 'Required lifecycle input fields are missing.'));
      } else if (original.expectedVersion !== undefined && original.expectedVersion !== original.version) {
        status = TRANSITION_STATUS.REJECTED;
        currentState = previousState;
        reasonCodes.push(ERROR_CODES.VERSION_CONFLICT);
        errors.push(safeError(ERROR_CODES.VERSION_CONFLICT, 'expectedVersion does not match current version.'));
      } else if (safetyCheck.blocked) {
        status = TRANSITION_STATUS.BLOCKED;
        currentState = LIFECYCLE_STATES.BLOCKED;
        reasonCodes.push(ERROR_CODES.SAFETY_BLOCK, ...safetyCheck.reasonCodes);
        errors.push(safeError(ERROR_CODES.SAFETY_BLOCK, 'Unsafe external action flag requested.'));
      } else {
        const validation = validateTransition(previousState, requestedState);
        if (!validation.valid) {
          status = TRANSITION_STATUS.REJECTED;
          currentState = previousState;
          reasonCodes.push(validation.code);
          errors.push(safeError(validation.code, 'Requested lifecycle transition is not allowed.'));
        } else if (validation.noChange) {
          status = TRANSITION_STATUS.NO_CHANGE;
          currentState = previousState;
        } else if (previousState === LIFECYCLE_STATES.READY_FOR_REVIEW && requestedState === LIFECYCLE_STATES.APPROVED) {
          const approval = original.approval || {};
          if (approval.approved !== true || !approval.actor || !approval.timestamp) {
            status = TRANSITION_STATUS.REJECTED;
            currentState = previousState;
            reasonCodes.push(ERROR_CODES.HUMAN_APPROVAL_MISSING);
            errors.push(safeError(ERROR_CODES.HUMAN_APPROVAL_MISSING, 'Human approval data is required.'));
          }
        }
      }
    } catch (error) {
      status = TRANSITION_STATUS.FAILED;
      currentState = previousState || LIFECYCLE_STATES.FAILED;
      reasonCodes.push(ERROR_CODES.INVALID_INPUT);
      errors.push(safeError(ERROR_CODES.INVALID_INPUT, 'A controlled lifecycle error occurred.'));
    }

    const resultWithoutHistory = createResult({
      transitionId,
      opportunityId: original.opportunityId,
      eventId: original.eventId,
      previousState,
      currentState,
      requestedState,
      transitionStatus: status,
      actor: sanitize(original.actor),
      reasonCodes: Array.from(new Set(reasonCodes)),
      warnings,
      errors,
      timestamp,
      requestId: original.requestId,
      history: [],
      safety: safetyCheck.safety,
      metadata: sanitize(original.metadata || {}),
    });

    const attempt = makeAttempt(resultWithoutHistory);
    const history = historyRepository.saveAttempt(attempt, resultWithoutHistory);
    auditLogger.log(sanitize(attempt));

    return createResult(Object.assign({}, resultWithoutHistory, { history }));
  }

  return { transition, historyRepository };
}

module.exports = { createLifecycleEngine };
