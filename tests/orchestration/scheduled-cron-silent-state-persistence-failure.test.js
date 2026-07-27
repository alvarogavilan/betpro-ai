import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/runtime/live-prematch-entrypoint-v50.js';
import { PREMATCH_CRON, LIVE_CRON } from '../../src/runtime/live-prematch-schedule-v50.js';
import { STATE_KEY, LOCK_KEY, AUDIT_LAST_KEY, schedulerPublicStatus } from '../../src/orchestration/cron-scheduler.js';
import { PRIVATE_REVIEW_STATUS_KEY } from '../../src/runtime/worker-router-base.js';
import { GOVERNED_CYCLE_LAST_ERROR_KEY } from '../../src/runtime/worker-router.js';

function countingKv() {
  const store = new Map();
  const putCounts = new Map();
  return {
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) { putCounts.set(key, (putCounts.get(key) || 0) + 1); store.set(key, value); },
    async delete(key) { store.delete(key); },
    _raw: store,
    putCounts
  };
}

const BASE_ENV = { BETPRO_CRON_ENABLED: 'true', BETPRO_CRON_DRY_RUN: 'true' };
const CTX = { waitUntil(promise) { return promise; } };

// Investigating: why does the production /api/operations/pick-status keep reporting
// scheduler.lastRunAt frozen at an old timestamp with cadence.due:true, for far longer than
// the lock TTL (10 min) could explain, even though runCronScheduler() IS wired into the real
// automatic scheduled() chain (worker.js -> createBetProWorker(...).scheduled() ->
// runFeedCronWithPrivateReview() -> runCronScheduler(), confirmed by reading the code -- an
// earlier claim that it was never wired in was WRONG and is corrected here).
//
// Hypothesis: runCronScheduler()'s try{...}finally{releaseLock} has NO catch clause. If
// anything throws after the lock is acquired and pipelineRunner() has already run, but before
// writeKv(env, STATE_KEY, ...) persists, the exception propagates uncaught out of
// runCronScheduler(), out of runFeedCronWithPrivateReview(), and is silently absorbed by the
// outer Promise.allSettled(jobs) in worker-router-base.js's scheduled(). The lock still gets
// released (finally always runs), so the next tick isn't blocked by lock_active -- but
// scheduler:state:v1 (and therefore scheduler.lastRunAt/cadence in the public pick-status
// payload) never advances, and cadence.due stays true forever because nothing ever looks
// broken from the outside: Cloudflare sees the scheduled() invocation complete without error.

function throwingOnStateWriteKv(seed) {
  const store = new Map();
  if (seed) store.set(STATE_KEY, JSON.stringify(seed));
  return {
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value, options) {
      if (key === STATE_KEY) throw new Error('KV_PUT_TRANSIENT_FAILURE');
      store.set(key, value);
    },
    async delete(key) { store.delete(key); },
    _raw: store
  };
}

test('a KV write failure right before STATE_KEY persists is swallowed by the real scheduled() chain, freezing scheduler.lastRunAt', async () => {
  const staleFinishedAt = '2026-07-27T11:07:54.557Z';
  const nowMs = Date.parse('2026-07-27T11:55:54.557Z'); // 48 minutes later, matches the production report
  const staleState = {
    version: 'cloudflare-cron-orchestrator-v3',
    runId: 'cron-previous-run',
    status: 'completed',
    dryRun: true,
    finishedAt: staleFinishedAt,
    metrics: { eventsReceived: 4, opportunitiesAccepted: 2, opportunitiesRejected: 2, picksReadyForReview: 1, bestPickId: 'pick-1', providerError: null },
    snapshot: { eventIds: [], oddsByKey: {}, fingerprint: 'seed' }
  };
  const LIVE_KV = throwingOnStateWriteKv(staleState);
  const env = { LIVE_KV, BETPRO_CRON_ENABLED: 'true', BETPRO_CRON_DRY_RUN: 'true' };
  const ctx = { waitUntil(promise) { return promise; } };

  // Confirm the precondition the production payload showed: due:true after 48 minutes idle.
  const before = await schedulerPublicStatus(env);
  assert.equal(before.scheduler.cadence.due, true, 'precondition: cadence must already be due');
  assert.equal(before.scheduler.lastRunAt, staleFinishedAt);

  // Call the REAL top-level scheduled() entrypoint exactly as Cloudflare would for the
  // configured PREMATCH_CRON trigger -- not an isolated call to runCronScheduler().
  await assert.doesNotReject(
    worker.scheduled({ cron: PREMATCH_CRON, scheduledTime: nowMs }, env, ctx)
  );

  // Proves step 1 (lock was acquired) and step 2 (pipelineRunner/getRawFeed ran): the
  // 'scheduler_started' audit write succeeded before the STATE_KEY write failed.
  const lastAudit = JSON.parse(LIVE_KV._raw.get(AUDIT_LAST_KEY));
  assert.equal(lastAudit.type, 'scheduler_started');

  // Proves step 4: the lock was released in the finally block despite the uncaught exception.
  assert.equal(LIVE_KV._raw.get(LOCK_KEY), undefined);

  // Proves step 3 + 5: the exception (thrown exactly at the STATE_KEY write, i.e. after
  // pipelineRunner already executed and produced a snapshot) was swallowed somewhere between
  // runCronScheduler() and the real scheduled() entrypoint -- scheduler.lastRunAt never
  // advances past the stale value, and cadence.due remains true, indistinguishable from the
  // production symptom.
  const after = await schedulerPublicStatus(env);
  assert.equal(after.scheduler.lastRunAt, staleFinishedAt, 'lastRunAt must still be frozen at the stale value');
  assert.equal(after.scheduler.cadence.due, true, 'cadence.due must still report due, exactly like production');

  // Fix under test: runBoundedGovernedFeed() (src/runtime/worker-router.js) catches exactly this
  // exception one level above runFeedCronWithPrivateReview(), but previously only kept it as an
  // in-memory result value discarded by the outer Promise.allSettled(jobs) -- nothing ever
  // persisted it anywhere observable. It must now be visible in KV.
  const persistedError = JSON.parse(LIVE_KV._raw.get(GOVERNED_CYCLE_LAST_ERROR_KEY));
  assert.equal(persistedError.cron, PREMATCH_CRON);
  assert.match(persistedError.error, /KV_PUT_TRANSIENT_FAILURE/);
});

test('PREMATCH_CRON runs the real prematch feed cycle exactly once and advances scheduler.lastRunAt from the automatic path', async () => {
  const LIVE_KV = countingKv();
  const env = { ...BASE_ENV, LIVE_KV };
  const scheduledTime = Date.parse('2026-07-27T12:07:00.000Z');
  await worker.scheduled({ cron: PREMATCH_CRON, scheduledTime }, env, CTX);
  const status = await schedulerPublicStatus(env);
  assert.ok(status.scheduler.lastRunAt, 'lastRunAt must be populated after a real PREMATCH_CRON tick');
  assert.equal(LIVE_KV.putCounts.get(STATE_KEY), 1, 'the prematch feed state must be persisted exactly once for one tick');
  assert.ok(LIVE_KV._raw.get(PRIVATE_REVIEW_STATUS_KEY), 'the governed cycle (including the feed orchestrator) must have run');
});

// A LIVE_CRON tick deliberately bypasses re-invoking the prematch feed orchestrator
// (runBoundedGovernedFeed's liveOnlyFeedBypassEnabled()/liveOnlyAdaptiveSkip(), gated by
// BETPRO_LIVE_SKIP_PREMATCH_FEED, set by liveRuntimeEnv() specifically for LIVE_CRON) so LIVE
// ticks every 15 minutes don't burn API-Football quota re-running prematch ingestion; only the
// hourly PREMATCH_CRON tick does that. The LIVE_CRON tick still runs its own governed live-lane
// cycle (private review handoff) every time -- this test documents that real, intentional split,
// it is not asserting a bug.
test('LIVE_CRON runs the governed live cycle exactly once per tick, without re-invoking the prematch feed orchestrator', async () => {
  const LIVE_KV = countingKv();
  const env = { ...BASE_ENV, LIVE_KV };
  const scheduledTime = Date.parse('2026-07-27T12:15:00.000Z');
  await worker.scheduled({ cron: LIVE_CRON, scheduledTime }, env, CTX);
  assert.equal(LIVE_KV.putCounts.get(STATE_KEY) || 0, 0, 'LIVE_CRON must not re-run the prematch feed orchestrator (by design, quota isolation)');
  assert.equal(LIVE_KV.putCounts.get(PRIVATE_REVIEW_STATUS_KEY), 1, 'the governed live lane must run exactly once per LIVE_CRON tick, not zero or twice');
});
