import test from 'node:test';
import assert from 'node:assert/strict';
import { handleXMarketingAdmin, runScheduledXMarketing } from '../../src/operations/x-marketing-admin.js';
import { buildFollowRecommendations } from '../../src/marketing/x-discovery.js';
import { listMarketingQueue } from '../../src/marketing/x-marketing-os.js';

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

// 2026-09-17 (real finding: worker.scheduled() -- which reaches this function on every real cron
// tick -- and x-growth-engine-v2.js's scheduleFollowerGrowthPost, invoked directly on the same
// "* * * * *" default tick in live-prematch-entrypoint-v50.js's runDefaultScheduledCycle, both
// automatically enqueued content into the SAME shared daily-limit queue, silently competing for
// it). The automatic call into the older scheduleAutomaticGrowthPost is retired from this cron
// path -- the manual /api/admin/marketing/x/schedule-growth route still calls it deliberately.
test('the automatic cron path no longer enqueues its own scheduleAutomaticGrowthPost post (retired to stop competing with x-growth-engine-v2 for the same daily cap)', async () => {
  const runtime = env({ BETPRO_X_MARKETING_QUEUE_ENABLED: 'true', BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'true' });
  await runScheduledXMarketing(runtime, { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ data: [], includes: {} }) }) });
  const { queue } = await listMarketingQueue(runtime);
  assert.equal(queue.some(post => post.id.startsWith('x-auto-')), false, 'the old automatic scheduler must never enqueue on this path anymore');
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

// 2026-09-16 (real CEO report: "Twitter no hay manera que mejore?... necesitamos seguidores ya"):
// the follow-recommendation queue existed but had no admin surface at all -- only a Telegram
// digest capped at 3 accounts with no way to act. These two routes are the missing tool.

test('update-bio route requires a real bio and executes the real v1.1 profile update', async () => {
  const runtime = env();
  const missing = await handleXMarketingAdmin(request('/api/admin/marketing/x/update-bio', { method: 'POST', headers: { 'x-admin-token': 'admin', 'content-type': 'application/json' }, body: JSON.stringify({ bio: '' }) }), runtime);
  assert.equal(missing.status, 400);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ id_str: '1' }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    const response = await handleXMarketingAdmin(request('/api/admin/marketing/x/update-bio', { method: 'POST', headers: { 'x-admin-token': 'admin', 'content-type': 'application/json' }, body: JSON.stringify({ bio: 'Picks reales, resultados públicos.' }) }), runtime);
    assert.equal(response.status, 200);
    assert.equal((await body(response)).ok, true);
  } finally { globalThis.fetch = originalFetch; }
});

test('pin-post route requires a real postId and executes the real v2 pin', async () => {
  const runtime = env({ BETPRO_X_ACCOUNT_USER_ID: 'me-1' });
  const missing = await handleXMarketingAdmin(request('/api/admin/marketing/x/pin-post', { method: 'POST', headers: { 'x-admin-token': 'admin', 'content-type': 'application/json' }, body: JSON.stringify({ postId: '' }) }), runtime);
  assert.equal(missing.status, 400);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ data: { pinned: true } }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    const response = await handleXMarketingAdmin(request('/api/admin/marketing/x/pin-post', { method: 'POST', headers: { 'x-admin-token': 'admin', 'content-type': 'application/json' }, body: JSON.stringify({ postId: '999' }) }), runtime);
    assert.equal(response.status, 200);
    assert.equal((await body(response)).pinned, true);
  } finally { globalThis.fetch = originalFetch; }
});

test('follow-recommendations route lists what the growth cycle has queued for human review', async () => {
  const runtime = env();
  await buildFollowRecommendations(runtime, [{ authorId: 'author-1', authorUsername: 'realfan', postId: 'p1', relevance: { score: 40 } }]);
  const response = await handleXMarketingAdmin(request('/api/admin/marketing/x/follow-recommendations', { headers: { 'x-admin-token': 'admin' } }), runtime);
  assert.equal(response.status, 200);
  const payload = await body(response);
  assert.equal(payload.recommendations[0].authorId, 'author-1');
  assert.equal(payload.recommendations[0].state, 'PENDING_HUMAN_REVIEW');
});

test('approve-follows route requires admin auth and a real authorId list, then executes the real follow', async () => {
  const runtime = env({ BETPRO_X_ACCOUNT_USER_ID: 'me-1' });
  await buildFollowRecommendations(runtime, [{ authorId: 'author-2', authorUsername: 'realfan2', postId: 'p2', relevance: { score: 40 } }]);
  const unauthorized = await handleXMarketingAdmin(request('/api/admin/marketing/x/approve-follows', { method: 'POST', body: JSON.stringify({ authorIds: ['author-2'] }) }), runtime);
  assert.equal(unauthorized.status, 401);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ data: { following: true } }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    const response = await handleXMarketingAdmin(request('/api/admin/marketing/x/approve-follows', {
      method: 'POST', headers: { 'x-admin-token': 'admin', 'content-type': 'application/json' },
      body: JSON.stringify({ authorIds: ['author-2'], approvedBy: 'CEO' })
    }), runtime);
    assert.equal(response.status, 200);
    const payload = await body(response);
    assert.equal(payload.completed, 1);
    assert.equal(payload.results[0].state, 'HUMAN_APPROVED_EXECUTED');
  } finally { globalThis.fetch = originalFetch; }
});
