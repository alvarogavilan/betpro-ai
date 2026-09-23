import test from 'node:test';
import assert from 'node:assert/strict';
import entrypoint from '../../src/runtime/live-prematch-entrypoint-v57.js';

// 2026-09-14 (explicit CEO request: "fortalecer el laboratorio de pruebas... realízalo una y otra
// vez"): the football backtest ensemble's cron hook (football-backtest-ensemble.js's
// runFootballBacktestEnsembleCronCycle) was added as one more fault-isolated step in this file's
// real scheduled() chain. This file previously had zero test coverage of its own; before touching
// a live production Cloudflare Worker scheduled() entrypoint, this locks in the one property that
// actually matters here: every step in the chain is `.catch(()=>null)`-guarded, so a bare
// environment (nothing configured, every feature flag absent/off) must resolve cleanly end to end,
// never throw, and never hang -- the new step must not change that.

function memoryKv() {
  const values = new Map();
  return {
    async get(key) { return values.has(key) ? values.get(key) : null; },
    async put(key, value) { values.set(key, value); },
    async list({ prefix, limit } = {}) { return { keys: [...values.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })) }; }
  };
}

test('scheduled() resolves cleanly end to end with a bare environment (every optional feature left off), including the new backtest ensemble cron step', async () => {
  const env = { LIVE_KV: memoryKv() };
  await assert.doesNotReject(async () => {
    await entrypoint.scheduled({}, env, {});
  });
});

test('scheduled() still resolves cleanly when ctx.waitUntil is used (the real Cloudflare Workers calling convention)', async () => {
  const env = { LIVE_KV: memoryKv() };
  const waited = [];
  entrypoint.scheduled({}, env, { waitUntil: promise => waited.push(promise) });
  assert.ok(waited.length >= 1, 'at least one background task (this file\'s own chain, deeper layers may register their own) must be registered via ctx.waitUntil');
  await assert.doesNotReject(() => Promise.all(waited));
});

// 2026-09-17 (real structural risk: runFootballBacktestEnsembleCronCycle used to be the LAST
// .then() in a chain behind runtime.scheduled(), runRapidCycle and runRapidPrematchCycle -- a
// real network-bound step -- meaning a slow/rate-limited cycle could starve the ensemble cron of
// its share of wrangler.toml's real `cpu_ms=120000` budget every single tick. It now runs via a
// separate Promise.all branch instead of being chained after the rest. This test can only verify
// the wiring actually reaches and completes the ensemble step (via its own KV timestamp write) --
// proving true independence from a slow downstream step would need dependency injection this file
// doesn't have; that would be a larger, separate refactor.
test('scheduled() actually reaches and completes the backtest ensemble cron step, verified by its own KV write', async () => {
  const kv = memoryKv();
  const env = { LIVE_KV: kv, BETPRO_BACKTEST_ENSEMBLE_CRON_ENABLED: 'true' };
  await entrypoint.scheduled({}, env, {});
  const lastRun = await kv.get('intelligence:football-backtest-ensemble:cron-last-run:v1');
  assert.ok(lastRun, 'the ensemble cron step must actually execute (not be silently skipped/starved) and record its own run timestamp');
});
