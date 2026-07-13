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

test('serves a same-origin browser readiness console without token in URL', async () => {
  const worker = createWorker();
  const response = await worker.fetch(new Request('https://example.test/live/readiness-console'), {}, {});
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /text\/html/);
  assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
  assert.match(response.headers.get('content-security-policy') || '', /connect-src 'self'/);
  assert.match(html, /Ejecutar prueba segura/);
  assert.match(html, /x-confirm-remote/);
  assert.match(html, /confirmRemote:true/);
  assert.match(html, /value="the-odds-api" selected/);
  assert.match(html, /value="api-football"/);
  assert.match(html, /\['the-odds-api','api-football'\]\.includes\(provider\)/);
  assert.match(html, /JSON\.stringify\(\{source:'remote',provider,confirmRemote:true\}\)/);
  assert.doesNotMatch(html, /[?&]token=/);
});

test('rejects non-GET methods on the browser readiness console', async () => {
  const worker = createWorker();
  const response = await worker.fetch(new Request('https://example.test/live/readiness-console', { method:'POST' }), {}, {});
  assert.equal(response.status, 405);
});
