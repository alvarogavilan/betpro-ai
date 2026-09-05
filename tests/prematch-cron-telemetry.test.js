import assert from 'node:assert/strict';
import test from 'node:test';
import { runPrematchScheduledCycle, PREMATCH_CRON_TELEMETRY_KEY } from '../src/runtime/live-prematch-entrypoint-v50.js';
import { PREMATCH_CRON } from '../src/runtime/live-prematch-schedule-v50.js';

function memoryKv() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, value); }
  };
}

function noOpFollowUp() { return { ok: true }; }
function noOpSettlement() { return { ok: true }; }

// 2026-09-05 (owner directive): "necesitamos que el runtime PREMATCH ejecute y deje telemetría
// persistida" -- the dedicated PREMATCH cron had been silently unreachable in production for days
// with nothing anywhere to reveal that. These tests prove the dedicated tick now always leaves a
// real, persisted heartbeat in LIVE_KV the moment it actually fires, independent of whether the
// underlying scan/settlement/follow-up work succeeds.

test('a real PREMATCH tick writes a started record immediately, then a completed record with per-stage outcomes', async () => {
  const kv = memoryKv();
  const env = { LIVE_KV: kv };
  await runPrematchScheduledCycle({
    controller: { cron: PREMATCH_CRON, scheduledTime: Date.parse('2026-09-05T06:07:00Z') },
    env,
    ctx: {},
    scheduledWorker: async () => ({ ok: true }),
    followUp: noOpFollowUp,
    settle: noOpSettlement
  });
  const record = JSON.parse(await kv.get(PREMATCH_CRON_TELEMETRY_KEY));
  assert.equal(record.cron, PREMATCH_CRON);
  assert.equal(record.firedAt, '2026-09-05T06:07:00.000Z');
  assert.equal(record.skipped, false);
  assert.equal(record.stage, 'completed');
  assert.equal(record.scanOk, true);
  assert.equal(record.settlementOk, true);
  assert.equal(record.followUpOk, true);
  assert.ok(record.completedAt);
});

test('telemetry still records a completed run, with the failing stage flagged, when the scan itself throws', async () => {
  const kv = memoryKv();
  const env = { LIVE_KV: kv };
  await runPrematchScheduledCycle({
    controller: { cron: PREMATCH_CRON, scheduledTime: Date.parse('2026-09-05T07:07:00Z') },
    env,
    ctx: {},
    scheduledWorker: async () => { throw new Error('scan_failed'); },
    followUp: noOpFollowUp,
    settle: noOpSettlement
  });
  const record = JSON.parse(await kv.get(PREMATCH_CRON_TELEMETRY_KEY));
  assert.equal(record.stage, 'completed');
  assert.equal(record.scanOk, false);
  assert.equal(record.settlementOk, true);
});

test('a LIVE-only-isolated invocation writes a skipped record instead of a started/completed one', async () => {
  const kv = memoryKv();
  const env = { LIVE_KV: kv, BETPRO_LIVE_SKIP_PREMATCH_FEED: 'true' };
  await runPrematchScheduledCycle({
    controller: { cron: PREMATCH_CRON, scheduledTime: Date.parse('2026-09-05T08:07:00Z') },
    env,
    ctx: {},
    scheduledWorker: async () => { throw new Error('must never be called while isolated'); },
    followUp: noOpFollowUp,
    settle: noOpSettlement
  });
  const record = JSON.parse(await kv.get(PREMATCH_CRON_TELEMETRY_KEY));
  assert.equal(record.skipped, true);
  assert.equal(record.reason, 'PREMATCH_DISABLED_LIVE_ONLY');
});

test('telemetry write is best-effort and never throws when LIVE_KV is unavailable', async () => {
  await assert.doesNotReject(runPrematchScheduledCycle({
    controller: { cron: PREMATCH_CRON, scheduledTime: Date.parse('2026-09-05T09:07:00Z') },
    env: {},
    ctx: {},
    scheduledWorker: async () => ({ ok: true }),
    followUp: noOpFollowUp,
    settle: noOpSettlement
  }));
});
