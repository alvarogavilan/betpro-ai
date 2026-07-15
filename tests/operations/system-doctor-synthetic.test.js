import assert from 'node:assert/strict';
import test from 'node:test';
import { classifySyntheticIncident, runSystemDoctorSyntheticChecks } from '../../src/operations/system-doctor-synthetic.js';

function response(status, payload) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

const completeEnv = {
  LIVE_KV: { get: async () => null },
  BETPRO_PUBLIC_BASE_URL: 'https://betpro.example',
  BETPRO_ADMIN_TOKEN: 'secret',
  API_FOOTBALL_KEY: 'api-football-key',
  ODDS_API_IO_KEY: 'odds-key',
  BETPRO_CONTEXT_FEED_URL: 'https://context.example/feed'
};

test('runs fail-safe synthetic checks without external effects', async () => {
  const calls = [];
  const result = await runSystemDoctorSyntheticChecks({
    env: completeEnv,
    now: '2026-07-16T00:00:00.000Z',
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith('/api/admin/readiness')) return response(200, { ready: false, blockers: ['PENDING_DATA'] });
      return response(200, { blockers: ['PENDING_HUMAN_REVIEW'], externalEffectsExecuted: false });
    }
  });

  assert.equal(result.healthy, true);
  assert.equal(result.externalEffectsExecuted, false);
  assert.equal(result.humanReviewRequired, true);
  assert.equal(result.safeguards.bet365Mandatory, true);
  assert.equal(calls.length, 2);
  assert.equal(calls.every((call) => call.options.method === 'POST'), true);
  assert.equal(calls.every((call) => JSON.parse(call.options.body).externalEffects === false), true);
});

test('fails closed when Bet365 configuration is missing', async () => {
  const result = await runSystemDoctorSyntheticChecks({
    env: { ...completeEnv, ODDS_API_IO_KEY: undefined },
    fetchImpl: async (url) => url.endsWith('/readiness')
      ? response(200, { ready: true, blockers: [] })
      : response(200, { blockers: [], externalEffectsExecuted: false })
  });

  assert.equal(result.healthy, false);
  const bet365 = result.failed.find((check) => check.name === 'bet365');
  assert.equal(bet365.code, 'CREDENTIAL_MISSING');
  assert.equal(bet365.recovery.autoRepairPossible, false);
});

test('classifies rate limits as bounded recoverable incidents', () => {
  const plan = classifySyntheticIncident({ name: 'api-football', code: 'RATE_LIMITED', attempts: 1, cacheAvailable: true });
  assert.equal(plan.diagnosis.retryAllowed, true);
  assert.equal(plan.actions.some((action) => action.type === 'USE_SAFE_CACHE'), true);
});

test('rejects a live radar response that reports external effects', async () => {
  const result = await runSystemDoctorSyntheticChecks({
    env: completeEnv,
    fetchImpl: async (url) => url.endsWith('/readiness')
      ? response(200, { ready: true, blockers: [] })
      : response(200, { blockers: [], externalEffectsExecuted: true })
  });

  assert.equal(result.healthy, false);
  assert.equal(result.failed.some((check) => check.name === 'live-radar' && check.code === 'CONTRACT_INVALID'), true);
});
