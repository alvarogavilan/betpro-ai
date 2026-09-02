import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketingPost, enqueueMarketingPost, listMarketingErrors, listMarketingQueue, processMarketingQueue } from '../../src/marketing/x-marketing-os.js';

function memoryKv() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, value); }
  };
}

const credentials = {
  BETPRO_X_CONSUMER_KEY: 'test-key',
  BETPRO_X_CONSUMER_SECRET: 'test',
  BETPRO_X_ACCESS_TOKEN: 'test-token',
  BETPRO_X_ACCESS_TOKEN_SECRET: 'test'
};

// 2026-09-02 (commit 8a6b22dd, "forbid orphan pick posts and persist Shadow receipt"): a PICK
// post now requires a real, existing Shadow Ledger record referenced by shadowRecordId (not
// just an evidenceReference string) -- enqueueMarketingPost verifies
// betpro:shadow:picks:<shadowRecordId> actually exists in LIVE_KV before queuing. Callers that
// enqueue a PICK must pre-populate that key (see withShadowRecord below).
const approved = (overrides = {}) => ({
  kind: 'PICK',
  content: 'Pick revisado: ejemplo trazable.',
  shadowRecordId: 'shadow-record-1',
  evidenceReference: 'shadow-record-1',
  approvalReference: 'approval-1',
  approvedBy: 'CEO',
  humanReviewApproved: true,
  ...overrides
});
async function withShadowRecord(env, shadowRecordId = 'shadow-record-1') {
  await env.LIVE_KV.put(`betpro:shadow:picks:${shadowRecordId}`, JSON.stringify({ recordId: shadowRecordId, state: 'HUMAN_APPROVED_TELEGRAM_SENT' }));
  return env;
}

test('builds supported match, goal, odds, pick, thread and image queue records', () => {
  for (const kind of ['MATCH','GOAL','ODDS','PICK','IMAGE']) {
    const result = buildMarketingPost(approved({ kind }));
    assert.equal(result.ok, true);
    assert.equal(result.post.kind, kind);
    assert.equal(result.post.state, 'APPROVED_QUEUED');
  }
  const thread = buildMarketingPost(approved({ kind: 'THREAD', content: '', parts: ['Parte 1', 'Parte 2'] }));
  assert.equal(thread.ok, true);
  assert.equal(thread.post.parts.length, 2);
});

test('keeps unapproved content pending human review instead of publishing automatically', async () => {
  const env = await withShadowRecord({ LIVE_KV: memoryKv(), ...credentials });
  const queued = await enqueueMarketingPost(env, approved({ humanReviewApproved: false, approvalReference: '', approvedBy: '' }), { now: '2026-07-18T12:00:00.000Z' });
  assert.equal(queued.ok, true);
  assert.equal(queued.queued.state, 'PENDING_HUMAN_REVIEW');
  const processed = await processMarketingQueue(env, { now: '2026-07-18T12:01:00.000Z', fetchImpl: async () => { throw new Error('must not publish'); } });
  assert.equal(processed.processed, false);
});

test('publishes one approved queued post and persists the audit result', async () => {
  const env = await withShadowRecord({ LIVE_KV: memoryKv(), ...credentials });
  await enqueueMarketingPost(env, approved(), { now: '2026-07-18T12:00:00.000Z' });
  const result = await processMarketingQueue(env, {
    now: '2026-07-18T12:01:00.000Z',
    nonce: 'nonce',
    timestamp: '1784376000',
    fetchImpl: async (_url, options) => {
      assert.deepEqual(JSON.parse(options.body), { text: 'Pick revisado: ejemplo trazable.' });
      return { ok: true, status: 201, json: async () => ({ data: { id: 'post-1' } }) };
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.post.state, 'PUBLISHED');
  assert.equal(result.post.externalEffectsExecuted, true);
  const queue = await listMarketingQueue(env);
  assert.equal(queue.queue[0].result.postId, 'post-1');
});

test('publishes automatic threads as ordered replies', async () => {
  const env = { LIVE_KV: memoryKv(), ...credentials };
  await enqueueMarketingPost(env, approved({ kind: 'THREAD', content: '', parts: ['Inicio', 'Continuación'] }), { now: '2026-07-18T12:00:00.000Z' });
  const bodies = [];
  let call = 0;
  const result = await processMarketingQueue(env, {
    now: '2026-07-18T12:01:00.000Z',
    nonce: 'nonce',
    timestamp: '1784376000',
    fetchImpl: async (_url, options) => {
      bodies.push(JSON.parse(options.body));
      call += 1;
      return { ok: true, status: 201, json: async () => ({ data: { id: `thread-${call}` } }) };
    }
  });
  assert.equal(result.ok, true);
  assert.deepEqual(bodies, [
    { text: 'Inicio' },
    { text: 'Continuación', reply: { in_reply_to_tweet_id: 'thread-1' } }
  ]);
});

test('requeues transient failures, stops at max attempts and records errors', async () => {
  const env = await withShadowRecord({ LIVE_KV: memoryKv(), ...credentials });
  await enqueueMarketingPost(env, approved({ maxAttempts: 2 }), { now: '2026-07-18T12:00:00.000Z' });
  const failingFetch = async () => ({ ok: false, status: 429, json: async () => ({ title: 'rate limited' }) });
  const first = await processMarketingQueue(env, { now: '2026-07-18T12:01:00.000Z', fetchImpl: failingFetch });
  assert.equal(first.post.state, 'APPROVED_QUEUED');
  const second = await processMarketingQueue(env, { now: '2026-07-18T12:02:00.000Z', fetchImpl: failingFetch });
  assert.equal(second.post.state, 'FAILED');
  const errors = await listMarketingErrors(env);
  assert.equal(errors.errors.length, 2);
  assert.equal(errors.errors[1].attempt, 2);
});
