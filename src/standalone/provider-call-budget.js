// Cost-safety wrapper for MAX_PROVIDER_CALLS_PER_CYCLE.
//
// The manual scan cycle calls out to real sports-data/odds providers
// (Bet365 mirrors, the-odds-api, odds-api.io) via plain `fetch()` deep
// inside the existing, unmodified sports-intelligence code. Rather than
// touching any of that code (explicitly out of scope - "no reescribas la
// inteligencia deportiva"), this wraps `globalThis.fetch` for the exact
// duration of one manual scan cycle: every outbound HTTP call the cycle
// makes counts against a hard ceiling, and the (maxProviderCallsPerCycle+1)th
// call is refused before it leaves the process. The real fetch is restored
// (even on throw) the moment the cycle ends, so it never leaks into other
// requests being served by the same standalone process.
'use strict';

export class ProviderCallBudgetExceededError extends Error {
  constructor(message, { callsAttempted, maxProviderCallsPerCycle, url }) {
    super(message);
    this.name = 'ProviderCallBudgetExceededError';
    this.code = 'PROVIDER_CALL_BUDGET_EXCEEDED';
    this.callsAttempted = callsAttempted;
    this.maxProviderCallsPerCycle = maxProviderCallsPerCycle;
    this.url = url;
  }
}

/**
 * Runs `cycleFn()` with `globalThis.fetch` temporarily replaced by a
 * counting, budget-enforcing wrapper around the real fetch. Always restores
 * the original fetch afterwards, success or failure.
 *
 * @param {() => Promise<any>} cycleFn
 * @param {{maxProviderCallsPerCycle: number}} config
 */
export async function withProviderCallBudget(cycleFn, { maxProviderCallsPerCycle }) {
  if (!Number.isInteger(maxProviderCallsPerCycle) || maxProviderCallsPerCycle <= 0) {
    throw new TypeError('withProviderCallBudget requires a positive integer maxProviderCallsPerCycle');
  }
  const realFetch = globalThis.fetch;
  if (typeof realFetch !== 'function') {
    throw new TypeError('withProviderCallBudget requires a global fetch to wrap (Node >=18)');
  }
  let callsUsed = 0;
  const boundedFetch = async (input, init) => {
    if (callsUsed >= maxProviderCallsPerCycle) {
      const url = typeof input === 'string' ? input : input?.url || '(unknown)';
      throw new ProviderCallBudgetExceededError(
        `PROVIDER_CALL_BUDGET_EXCEEDED: refused outbound call to ${url} - ${callsUsed}/${maxProviderCallsPerCycle} provider calls already used this cycle.`,
        { callsAttempted: callsUsed + 1, maxProviderCallsPerCycle, url }
      );
    }
    callsUsed += 1;
    return realFetch(input, init);
  };
  globalThis.fetch = boundedFetch;
  try {
    const result = await cycleFn();
    return { result, providerCallsUsed: callsUsed, maxProviderCallsPerCycle };
  } finally {
    globalThis.fetch = realFetch;
  }
}
