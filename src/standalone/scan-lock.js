// In-process + storage-backed lock for the manual COST_SAFE_MANUAL_SCAN
// route. Prevents two /api/admin/picks/scan-now calls (accidental
// double-click, a retry from a client, two operators at once) from running
// concurrently against the same provider budgets and write budget.
//
// Two layers, deliberately:
//  1. An in-process boolean flag - instant, correct for the common case
//     (one Node process), catches a second request in the same tick before
//     it does anything at all.
//  2. A storage-backed lock row with a TTL (SCAN_LOCK_TTL seconds) - so a
//     lock left over from a crashed/killed process cannot wedge scanning
//     shut forever, and so the lock is visible in the same SQLite file an
//     operator can inspect.
'use strict';

const LOCK_KEY = 'betpro:standalone:scan-lock:v1';

export class ScanLockHeldError extends Error {
  constructor(message, { heldBy, acquiredAt, expiresAt }) {
    super(message);
    this.name = 'ScanLockHeldError';
    this.code = 'SCAN_LOCK_HELD';
    this.heldBy = heldBy;
    this.acquiredAt = acquiredAt;
    this.expiresAt = expiresAt;
  }
}

export class ScanLock {
  /**
   * @param {{get:Function,put:Function,delete:Function}} store a KV-shaped
   *   namespace to persist the lock row in (does NOT go through the write
   *   budget guard - the lock itself must never be starved by candidate
   *   writes, and it is exactly one row per acquire/release).
   * @param {{lockTtlSeconds: number}} config
   */
  constructor(store, { lockTtlSeconds }) {
    if (!Number.isInteger(lockTtlSeconds) || lockTtlSeconds <= 0) {
      throw new TypeError('ScanLock requires a positive integer lockTtlSeconds');
    }
    this.store = store;
    this.lockTtlSeconds = lockTtlSeconds;
    this._inProcessHeld = false;
  }

  /**
   * Attempts to acquire the lock. Throws ScanLockHeldError if it is already
   * held (by this process or - per the persisted row - by a still-live
   * lock from a previous run). Returns a release() function; the caller
   * MUST call it in a finally block once the scan cycle ends, success or
   * failure, or the lock stays held until its TTL expires.
   */
  async acquire(holderId) {
    if (this._inProcessHeld) {
      throw new ScanLockHeldError('SCAN_LOCK_HELD: another scan is already running in this process.', {
        heldBy: 'this-process',
        acquiredAt: null,
        expiresAt: null,
      });
    }
    // Claim the in-process slot synchronously, before the first `await`
    // below. Without this, two acquire() calls arriving in the same tick
    // (e.g. two near-simultaneous HTTP requests) both read `_inProcessHeld
    // === false` before either of them reaches the line that sets it,
    // and both go on to "acquire" the lock - the exact race this class
    // exists to prevent. Claiming first and rolling back on failure closes
    // that window.
    this._inProcessHeld = true;
    let acquiredAtMs;
    let expiresAtMs;
    try {
      const now = Date.now();
      const existingRaw = await this.store.get(LOCK_KEY);
      if (existingRaw) {
        let existing = null;
        try {
          existing = JSON.parse(existingRaw);
        } catch {
          existing = null;
        }
        if (existing && Number(existing.expiresAtMs) > now) {
          throw new ScanLockHeldError(
            `SCAN_LOCK_HELD: a scan acquired by ${existing.holderId} at ${existing.acquiredAt} is still within its ${this.lockTtlSeconds}s TTL (expires ${existing.expiresAt}).`,
            { heldBy: existing.holderId, acquiredAt: existing.acquiredAt, expiresAt: existing.expiresAt }
          );
        }
      }
      acquiredAtMs = now;
      expiresAtMs = now + this.lockTtlSeconds * 1000;
      const record = {
        holderId,
        acquiredAt: new Date(acquiredAtMs).toISOString(),
        acquiredAtMs,
        expiresAt: new Date(expiresAtMs).toISOString(),
        expiresAtMs,
      };
      await this.store.put(LOCK_KEY, JSON.stringify(record));
    } catch (err) {
      // We did not actually end up holding the lock - release the
      // in-process claim so a subsequent acquire() is not wedged shut by
      // our own failed attempt.
      this._inProcessHeld = false;
      throw err;
    }
    let released = false;
    return async () => {
      if (released) return;
      released = true;
      this._inProcessHeld = false;
      // Only clear the persisted row if it is still ours - a slower,
      // already-superseded release should never delete a newer holder's lock.
      const currentRaw = await this.store.get(LOCK_KEY);
      if (currentRaw) {
        try {
          const current = JSON.parse(currentRaw);
          if (current?.holderId === holderId && current?.acquiredAtMs === acquiredAtMs) {
            await this.store.delete(LOCK_KEY);
          }
        } catch {
          // Malformed row - safe to leave it for the next acquire() to
          // reject on parse failure and treat as expired-by-TTL only.
        }
      }
    };
  }

  async status() {
    const raw = await this.store.get(LOCK_KEY);
    if (!raw) return { held: false };
    try {
      const record = JSON.parse(raw);
      const held = Number(record.expiresAtMs) > Date.now();
      return { held, ...record };
    } catch {
      return { held: false, corrupt: true };
    }
  }
}
