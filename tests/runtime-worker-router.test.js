const test = require('node:test');
const assert = require('node:assert/strict');

const { createBetProWorker } = require('../src/runtime/worker-router');

function makeWorker(calls) {
  return createBetProWorker({
    legacyWorker: { scheduled: async () => { calls.push('legacy'); return 'legacy'; }, fetch: async () => new Response('legacy') },
    newWorker: { fetch: async () => new Response('new') },
    normalizeRuntimeEnv: env => { calls.push('normalize'); return env; },
    scheduledMarketingBrief: async () => { calls.push('marketing'); return 'marketing'; },
    scheduledOperationalLaunch: async () => { calls.push('operational'); return 'operational'; },
    scheduledFeedOrchestrator: async () => { calls.push('feed'); return 'feed'; }
  });
}

test('scheduled event runs only the safe feed orchestrator by default', async () => {
  const calls = [];
  await makeWorker(calls).scheduled({ cron: '*/15 * * * *' }, {}, {});

  assert.deepEqual(calls, ['normalize', 'normalize', 'feed']);
});

test('scheduled event requires explicit flags for legacy marketing and operational jobs', async () => {
  const calls = [];
  await makeWorker(calls).scheduled(
    { cron: '*/15 * * * *' },
    {
      BETPRO_LEGACY_CRON_ENABLED: 'true',
      BETPRO_MARKETING_CRON_ENABLED: 'true',
      BETPRO_OPERATIONAL_CRON_ENABLED: 'true'
    },
    {}
  );

  assert.deepEqual(calls, ['normalize', 'normalize', 'legacy', 'marketing', 'operational', 'feed']);
});
