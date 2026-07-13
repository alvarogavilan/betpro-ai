import test from 'node:test';
import assert from 'node:assert/strict';
import { createBetProWorker } from '../src/runtime/worker-router.js';

function createWorker() {
  return createBetProWorker({
    legacyWorker: { fetch: async () => new Response('legacy') },
    newWorker: { fetch: async () => new Response('new') },
    normalizeRuntimeEnv: env => env,
    scheduledMarketingBrief: async () => {},
    scheduledOperationalLaunch: async () => {},
    scheduledFeedOrchestrator: async () => {}
  });
}

test('serves a same-origin Bet365 verification console without credentials in URL', async () => {
  const worker = createWorker();
  const response = await worker.fetch(new Request('https://example.test/live/bet365-verify-console'), {}, {});
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /text\/html/);
  assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
  assert.match(response.headers.get('content-security-policy') || '', /connect-src 'self'/);
  assert.match(html, /Verificar Bet365/);
  assert.match(html, /\/api\/admin\/providers\/odds-api-io\/verify/);
  assert.match(html, /x-admin-token/);
  assert.doesNotMatch(html, /BETPRO_ODDS_API_IO_KEY/);
  assert.doesNotMatch(html, /[?&](?:token|apiKey)=/i);
});

test('rejects non-GET methods on Bet365 verification console', async () => {
  const worker = createWorker();
  const response = await worker.fetch(new Request('https://example.test/live/bet365-verify-console', { method:'POST' }), {}, {});
  assert.equal(response.status, 405);
});
