import test from 'node:test';
import assert from 'node:assert/strict';
import { handleXMarketingAdmin, runScheduledXMarketing } from '../../src/operations/x-marketing-admin.js';

function memoryKv() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, value); }
  };
}

function env(overrides = {}) {
  return {
    BETPRO_ADMIN_TOKEN: 'admin',
    LIVE_KV: memoryKv(),
    BETPRO_X_CONSUMER_KEY: 'a',
    BETPRO_X_CONSUMER_SECRET: 'b',
    BETPRO_X_ACCESS_TOKEN: 'c',
    BETPRO_X_ACCESS_TOKEN_SECRET: 'd',
    ...overrides
  };
}

function request(path, options = {}) {
  return new Request(`https://example.test${path}`, options);
}

async function body(response) {
  return response.json();
}

test('rejects unauthenticated Marketing OS admin access', async () => {
  const response = await handleXMarketingAdmin(request('/api/admin/marketing/x/queue'), env());
  assert.equal(response.status, 401);
  assert.equal((await body(response)).error, 'unauthorized');
});

// 2026-09-02 (commit 8a6b22dd, "forbid orphan pick posts and persist Shadow receipt"): a PICK
// post must now reference a real, existing Shadow Ledger record via shadowRecordId (not just an
// evidenceReference string) -- enqueueMarketingPost verifies betpro:shadow:picks:<id> actually
// exists in LIVE_KV before queuing, so a marketing post can never claim evidence backing that
// doesn't really exist.
test('enqueues approved content through protected route and exposes queue audit', async () => {
  const runtime = env();
  await runtime.LIVE_KV.put('betpro:shadow:picks:shadow-1', JSON.stringify({ recordId: 'shadow-1', state: 'HUMAN_APPROVED_TELEGRAM_SENT' }));
  const headers = { 'x-admin-token': 'admin', 'content-type': 'application/json' };
  const enqueue = await handleXMarketingAdmin(request('/api/admin/marketing/x/enqueue', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      kind: 'PICK',
      content: 'Pick revisado y trazable.',
      shadowRecordId: 'shadow-1',
      evidenceReference: 'shadow-1',
      approvalReference: 'approval-1',
      approvedBy: 'CEO',
      humanReviewApproved: true
    })
  }), runtime);
  assert.equal(enqueue.status, 202);
  assert.equal((await body(enqueue)).queued.state, 'APPROVED_QUEUED');

  const queue = await handleXMarketingAdmin(request('/api/admin/marketing/x/queue', { headers }), runtime);
  const payload = await body(queue);
  assert.equal(queue.status, 200);
  assert.equal(payload.queueDepth, 1);
  assert.equal(payload.queue[0].evidenceReference, 'shadow-1');
});

test('scheduled processing remains disabled unless explicit flag is true', async () => {
  const result = await runScheduledXMarketing(env());
  assert.equal(result.ok, true);
  assert.equal(result.processed, false);
  assert.equal(result.skipped, 'x_marketing_queue_disabled');
  assert.equal(result.operationalNotification?.notified, false);
  assert.equal(result.operationalNotification?.skipped, 'private_telegram_not_configured');
});
