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

test('enqueues approved content through protected route and exposes queue audit', async () => {
  const runtime = env();
  // 8a6b22dd (forbid orphan pick posts): a PICK marketing post must reference a real, existing
  // Shadow Ledger record via shadowRecordId, verified in LIVE_KV.
  await runtime.LIVE_KV.put('betpro:shadow:picks:shadow-1', JSON.stringify({ recordId: 'shadow-1', state: 'SHADOW_PENDING_HUMAN_REVIEW' }));
  const headers = { 'x-admin-token': 'admin', 'content-type': 'application/json' };
  const enqueue = await handleXMarketingAdmin(request('/api/admin/marketing/x/enqueue', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      kind: 'PICK',
      content: 'Pick revisado y trazable.',
      evidenceReference: 'shadow-1',
      shadowRecordId: 'shadow-1',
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
  assert.equal(result.growthCycle, null);
});

test('scheduled cycle runs the follower-growth discovery pass alongside the existing queue, fail-closed without automatic publishing', async () => {
  const runtime = env({ BETPRO_X_MARKETING_QUEUE_ENABLED: 'true', BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'false' });
  const result = await runScheduledXMarketing(runtime, { fetchImpl: async () => { throw new Error('must not call the X API'); } });
  assert.ok(result.growthCycle);
  assert.equal(result.growthCycle.ok, false);
  assert.equal(result.growthCycle.ran, false);
  assert.ok(result.growthCycle.blockers.includes('X_AUTOMATIC_POLICY_DISABLED'));
});

// 2026-09-13 (explicit CEO order to remove real duplicate posts, real production incident: the
// cross-path X-publish idempotency bug let the same pick reach X four times before it was fixed).
test('delete-post route is admin-gated, requires an explicit postId, and never guesses which post to remove', async () => {
  const unauthorized = await handleXMarketingAdmin(request('/api/admin/marketing/x/delete-post', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ postId: '123' }) }), env());
  assert.equal(unauthorized.status, 401);

  const headers = { 'x-admin-token': 'admin', 'content-type': 'application/json' };
  const missingId = await handleXMarketingAdmin(request('/api/admin/marketing/x/delete-post', { method: 'POST', headers, body: JSON.stringify({}) }), env());
  assert.equal(missingId.status, 400);
  assert.equal((await body(missingId)).error, 'X_POST_ID_REQUIRED');
});

test('delete-post route deletes exactly the CEO-supplied real post id and reports success', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = null, capturedMethod = null;
  globalThis.fetch = async (url, init) => { capturedUrl = String(url); capturedMethod = init.method; return new Response(JSON.stringify({ data: { deleted: true } }), { status: 200, headers: { 'content-type': 'application/json' } }); };
  try {
    const response = await handleXMarketingAdmin(
      request('/api/admin/marketing/x/delete-post', { method: 'POST', headers: { 'x-admin-token': 'admin', 'content-type': 'application/json' }, body: JSON.stringify({ postId: '2099192417786474911' }) }),
      env()
    );
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.deleted, true);
    assert.equal(payload.postId, '2099192417786474911');
    assert.equal(capturedUrl, 'https://api.x.com/2/tweets/2099192417786474911');
    assert.equal(capturedMethod, 'DELETE');
  } finally { globalThis.fetch = originalFetch; }
});
