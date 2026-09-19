// Cost-safety wrapper around a KV-shaped namespace (SqliteKVNamespace or
// the real Cloudflare KVNamespace, either works). Enforces a hard,
// configurable ceiling on writes (put+delete) PER SCAN CYCLE.
//
// Why this exists: the Cloudflare billing incident (#02331941, ~$27,229 of
// it from "Durable Objects Storage Rows Written") happened because nothing
// in the write path had a hard, fail-closed ceiling - a runaway loop could
// write without limit and the first anyone knew was the invoice. This
// class makes "write without limit" structurally impossible for the new
// standalone path: once the budget for the current cycle is spent, every
// further write throws WriteBudgetExceededError immediately, before it
// ever reaches storage - never logged-and-continued, never retried
// silently.
'use strict';

export class WriteBudgetExceededError extends Error {
  constructor(message, { writesAttempted, maxWritesPerCycle }) {
    super(message);
    this.name = 'WriteBudgetExceededError';
    this.code = 'WRITE_BUDGET_EXCEEDED';
    this.writesAttempted = writesAttempted;
    this.maxWritesPerCycle = maxWritesPerCycle;
  }
}

/**
 * Wraps `inner` (a get/put/delete/list namespace) so that every put() and
 * delete() call counts against a hard per-cycle budget. get() and list()
 * are read-only and pass through uncounted and unlimited - the incident was
 * about writes, not reads.
 *
 * @param {{get:Function,put:Function,delete:Function,list:Function}} inner
 * @param {{maxWritesPerCycle: number}} config
 */
export function withWriteBudget(inner, { maxWritesPerCycle }) {
  if (!Number.isInteger(maxWritesPerCycle) || maxWritesPerCycle <= 0) {
    throw new TypeError('withWriteBudget requires a positive integer maxWritesPerCycle - refusing to wrap with an unbounded or invalid budget');
  }
  let writesUsed = 0;

  function checkBudget(operation, key) {
    if (writesUsed >= maxWritesPerCycle) {
      throw new WriteBudgetExceededError(
        `WRITE_BUDGET_EXCEEDED: refused ${operation}(${key}) - ${writesUsed}/${maxWritesPerCycle} writes already used this cycle. Failing closed rather than writing past the configured ceiling.`,
        { writesAttempted: writesUsed + 1, maxWritesPerCycle }
      );
    }
  }

  return {
    async get(key, options) {
      return inner.get(key, options);
    },
    async put(key, value, options) {
      checkBudget('put', key);
      const result = await inner.put(key, value, options);
      writesUsed += 1;
      return result;
    },
    async delete(key) {
      checkBudget('delete', key);
      const result = await inner.delete(key);
      writesUsed += 1;
      return result;
    },
    async list(options) {
      return inner.list(options);
    },
    /** Diagnostic - not part of the KV interface. */
    writeBudgetStatus() {
      return { writesUsed, maxWritesPerCycle, remaining: Math.max(0, maxWritesPerCycle - writesUsed) };
    },
    /** Call at the start of a new cycle to reset the counter. */
    resetWriteBudget() {
      writesUsed = 0;
    },
  };
}
