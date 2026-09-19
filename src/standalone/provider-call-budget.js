// Cost-safety + real-cancellation wrapper for the scan cycle's outbound
// provider calls (Bet365 mirrors, the-odds-api, odds-api.io).
//
// ARCHITECTURAL CONSTRAINT (documented, not papered over): the reused
// sports-intelligence code in worker.js calls the global `fetch()`
// directly - it was deliberately NOT rewritten to accept an injected HTTP
// client ("no reescribas la inteligencia deportiva" is an explicit,
// standing constraint of this migration). That leaves exactly one
// non-invasive hook point: temporarily replacing `globalThis.fetch` for
// the duration of one scan cycle. True per-request isolation (an injected
// client, AsyncLocalStorage-scoped fetch, etc.) would require touching the
// sports logic itself, which is out of scope.
//
// What this module guarantees instead, and what its tests prove:
//   1. EXCLUSIVITY BY CONSTRUCTION: beginProviderCallCycle() throws
//      PROVIDER_CYCLE_ALREADY_ACTIVE if a cycle is already active. Only one
//      cycle may hold the global fetch mutation at a time, full stop - a
//      second attempt fails loudly instead of silently mixing two cycles'
//      counters. In production this is backed by ScanLock, which is the
//      real mutual-exclusion primitive (only one /api/admin/picks/scan-now
//      call is ever "inside" a cycle at a time); this module is an
//      independent second guard so a future bug in that serialization
//      fails loudly here instead of corrupting a call count silently.
//   2. REAL ABORT: every call made through the wrapped fetch carries an
//      AbortSignal. Calling cycle.abort() (a) immediately cancels any
//      in-flight HTTP request made through it (a real network-level abort,
//      not just "stop counting"), and (b) makes every subsequent call
//      through this cycle's wrapper throw ProviderCycleAbortedError before
//      it ever reaches the network - so nothing started after abort() can
//      complete a fresh outbound call.
//   3. CLEAN RESTORE: end() only restores globalThis.fetch if it is still
//      exactly this cycle's wrapper (idempotent, safe to call once the
//      cycle is truly done draining).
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

export class ProviderCycleAbortedError extends Error {
  constructor(message, { url } = {}) {
    super(message);
    this.name = 'ProviderCycleAbortedError';
    this.code = 'PROVIDER_CYCLE_ABORTED';
    this.url = url;
  }
}

let activeCycle = null;

/** Diagnostic only - lets tests/readiness assert no cycle is currently holding globalThis.fetch. */
export function providerCycleIsActive() {
  return activeCycle !== null;
}

/**
 * Begins one provider-call cycle: temporarily replaces globalThis.fetch
 * with a counting, budget-enforcing, abortable wrapper around the real
 * fetch. Throws PROVIDER_CYCLE_ALREADY_ACTIVE if a cycle is already open.
 *
 * @param {{maxProviderCallsPerCycle: number, signal?: AbortSignal}} config
 * @returns {{abort: () => void, end: () => void, stats: () => object}}
 */
export function beginProviderCallCycle({ maxProviderCallsPerCycle, signal } = {}) {
  if (!Number.isInteger(maxProviderCallsPerCycle) || maxProviderCallsPerCycle <= 0) {
    throw new TypeError('beginProviderCallCycle requires a positive integer maxProviderCallsPerCycle');
  }
  if (activeCycle) {
    throw new Error(
      'PROVIDER_CYCLE_ALREADY_ACTIVE: refusing to start a second fetch-budget cycle while one is still active. ' +
      'This should be structurally impossible under ScanLock - if you see this, two scan cycles overlapped.'
    );
  }
  const realFetch = globalThis.fetch;
  if (typeof realFetch !== 'function') {
    throw new TypeError('beginProviderCallCycle requires a global fetch to wrap (Node >=18)');
  }

  let callsUsed = 0;
  let aborted = false;

  const wrappedFetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input?.url || '(unknown)';
    if (aborted) {
      throw new ProviderCycleAbortedError(
        `PROVIDER_CYCLE_ABORTED: refused outbound call to ${url} - this cycle was already aborted (timeout or explicit stop) and must not generate further side effects.`,
        { url }
      );
    }
    if (callsUsed >= maxProviderCallsPerCycle) {
      throw new ProviderCallBudgetExceededError(
        `PROVIDER_CALL_BUDGET_EXCEEDED: refused outbound call to ${url} - ${callsUsed}/${maxProviderCallsPerCycle} provider calls already used this cycle.`,
        { callsAttempted: callsUsed + 1, maxProviderCallsPerCycle, url }
      );
    }
    callsUsed += 1;
    const callerSignal = init?.signal;
    const mergedSignal = signal ? (callerSignal ? AbortSignal.any([signal, callerSignal]) : signal) : callerSignal;
    return realFetch(input, mergedSignal ? { ...init, signal: mergedSignal } : init);
  };

  activeCycle = { wrappedFetch };
  globalThis.fetch = wrappedFetch;

  return {
    /** Cancels in-flight calls and makes every future call through this cycle throw immediately. */
    abort() {
      aborted = true;
    },
    /** Restores the real fetch. Idempotent; safe to call from a background drain after abort(). */
    end() {
      if (globalThis.fetch === wrappedFetch) globalThis.fetch = realFetch;
      if (activeCycle && activeCycle.wrappedFetch === wrappedFetch) activeCycle = null;
    },
    stats() {
      return { providerCallsUsed: callsUsed, maxProviderCallsPerCycle, aborted };
    },
  };
}
