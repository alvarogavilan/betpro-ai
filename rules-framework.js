import lifecycleSafety from './src/lifecycle/lifecycle-safety.js';
import lifecycleTransition from './src/lifecycle/lifecycle-transition.js';
import lifecycleStates from './src/lifecycle/lifecycle-states.js';
import opportunitySafety from './src/opportunities/opportunity-safety.js';
import orchestrationSafety from './src/orchestration/safety-guard.js';

const { evaluateSafety, FORCED_SAFETY } = lifecycleSafety;
const { validateTransition, isAllowedTransition } = lifecycleTransition;
const { LIFECYCLE_STATES, TRANSITION_STATUS, ALLOWED_TRANSITIONS, isValidState } = lifecycleStates;
const { evaluateOpportunitySafety, SAFE_FLAGS } = opportunitySafety;
const { applySafetyGuard, collectSafetyViolations } = orchestrationSafety;

export {
  ALLOWED_TRANSITIONS,
  FORCED_SAFETY,
  LIFECYCLE_STATES,
  SAFE_FLAGS,
  TRANSITION_STATUS,
  applySafetyGuard,
  collectSafetyViolations,
  evaluateOpportunitySafety,
  evaluateSafety,
  isAllowedTransition,
  isValidState,
  validateTransition
};

export function createRulesFramework() {
  return {
    evaluateSafety,
    evaluateOpportunitySafety,
    validateTransition,
    applySafetyGuard,
    constants: { FORCED_SAFETY, SAFE_FLAGS, LIFECYCLE_STATES, TRANSITION_STATUS, ALLOWED_TRANSITIONS }
  };
}

export function evaluateRules(input = {}) {
  return {
    lifecycleSafety: evaluateSafety(input.safety),
    opportunitySafety: evaluateOpportunitySafety(input),
    transition: input.currentState && input.requestedState ? validateTransition(input.currentState, input.requestedState) : null
  };
}

export default { createRulesFramework, evaluateRules, evaluateSafety, evaluateOpportunitySafety, validateTransition, applySafetyGuard };
