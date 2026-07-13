import test from 'node:test';
import assert from 'node:assert/strict';
import { createBetProWorker } from '../src/runtime/worker-router.js';

function workerWithCapture(capture) {
  return createBetProWorker({
    legacyWorker: { fetch: async () => new Response('legacy') },
    newWorker: {
      fetch: async request => {
        capture.body = await request.json();
        return Response.json(capture.body);
      }
    },
    normalizeRuntimeEnv: env => env,
    scheduledMarketingBrief: async () => {},
    scheduledOperationalLaunch: async () => {},
    scheduledFeedOrchestrator: async () => {}
  });
}

test('normalizes an iOS-style readiness confirmation field name', async () => {
  const capture = {};
  const worker = workerWithCapture(capture);
  const request = new Request('https://example.test/api/operations/readiness/run', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'remote', provider: 'api-football', ' confirmRemote ': 'true' })
  });
  const response = await worker.fetch(request, {}, {});
  assert.equal(response.status, 200);
  assert.equal(capture.body.confirmRemote, true);
  assert.equal(capture.body.source, 'remote');
  assert.equal(capture.body.provider, 'api-football');
});

test('accepts explicit x-confirm-remote fallback header', async () => {
  const capture = {};
  const worker = workerWithCapture(capture);
  const request = new Request('https://example.test/api/operations/readiness/run', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-confirm-remote': 'true' },
    body: JSON.stringify({ source: 'remote', provider: 'api-football', confirmRemote: false })
  });
  await worker.fetch(request, {}, {});
  assert.equal(capture.body.confirmRemote, true);
});

test('keeps ambiguous confirmation values blocked', async () => {
  const capture = {};
  const worker = workerWithCapture(capture);
  const request = new Request('https://example.test/api/operations/readiness/run', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'remote', provider: 'api-football', confirmRemote: 'yes' })
  });
  await worker.fetch(request, {}, {});
  assert.equal(capture.body.confirmRemote, false);
});
