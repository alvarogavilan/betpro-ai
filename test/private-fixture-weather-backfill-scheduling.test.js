import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scheduleFixtureWeatherBackfillAfterLive
} from '../src/runtime/live-prematch-entrypoint-v52.js';
import { LIVE_CRON, FAST_LIVE_CRON } from '../src/runtime/live-prematch-schedule-v50.js';

test('fixture weather backfill schedules only after a deep LIVE cycle, never the 60s FAST radar', async () => {
  let waited = null, calls = 0, receivedNowMs = null;
  const cycle = Promise.resolve({ ok: true });
  const scheduled = scheduleFixtureWeatherBackfillAfterLive({
    cycle,
    controller: { cron: LIVE_CRON, scheduledTime: 5000 },
    env: {},
    ctx: { waitUntil(promise) { waited = promise; } },
    backfill: async (_env, options) => { calls += 1; receivedNowMs = options.nowMs; return { ok: true }; }
  });
  assert.equal(scheduled, true);
  assert.equal(calls, 0);
  await waited;
  assert.equal(calls, 1);
  assert.equal(receivedNowMs, 5000);
});

test('fixture weather backfill never schedules on the FAST LIVE cron', () => {
  let calls = 0;
  const scheduled = scheduleFixtureWeatherBackfillAfterLive({
    cycle: Promise.resolve({ ok: true }),
    controller: { cron: FAST_LIVE_CRON, scheduledTime: 1 },
    env: {},
    ctx: { waitUntil() {} },
    backfill: async () => { calls += 1; return { ok: true }; }
  });
  assert.equal(scheduled, false);
  assert.equal(calls, 0);
});
