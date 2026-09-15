import test from 'node:test';
import assert from 'node:assert/strict';
import { runXContextualOutreach } from '../../src/marketing/x-contextual-outreach.js';

// 2026-09-15 (real CEO report: "Twitter está estancado necesito crecimiento y seguidores").
// Real production evidence: /health/x-contextual-outreach showed blockers:["X_API_REJECTED_PUBLICATION"]
// with no further detail -- publishApprovedXPost() already returns the real X API httpStatus and
// apiError (detail/type) on a rejected reply, but runXContextualOutreach's persisted status
// dropped both, making a real rejection undiagnosable without live Cloudflare log access. This
// verifies the real API error now survives into the persisted/returned status.

function kv() {
  const map = new Map();
  return { async get(key) { return map.has(key) ? map.get(key) : null; }, async put(key, value) { map.set(key, value); } };
}
function xEnv(overrides = {}) {
  return {
    LIVE_KV: kv(),
    BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'true',
    BETPRO_X_CONTEXTUAL_OUTREACH_ENABLED: 'true',
    BETPRO_X_CONSUMER_KEY: 'ck', BETPRO_X_CONSUMER_SECRET: 'cs',
    BETPRO_X_ACCESS_TOKEN: 'at', BETPRO_X_ACCESS_TOKEN_SECRET: 'ats',
    ...overrides
  };
}
function searchResponse(candidates) {
  return new Response(JSON.stringify({
    data: candidates.map(c => ({ id: c.postId, text: c.text, author_id: c.authorId, created_at: c.createdAt, public_metrics: { like_count: c.likeCount, reply_count: c.replyCount, retweet_count: c.retweetCount } })),
    includes: { users: candidates.map(c => ({ id: c.authorId, username: c.authorUsername })) }
  }), { status: 200, headers: { 'content-type': 'application/json' } });
}

test('a real X API rejection on the reply attempt surfaces its httpStatus and apiError in the status, not just a generic blocker code', async () => {
  const candidate = { postId: '999', authorId: '111', authorUsername: 'realfan', text: 'análisis fútbol y probabilidad hoy', createdAt: new Date().toISOString(), likeCount: 3, replyCount: 1, retweetCount: 0 };
  const fetchImpl = async (url) => {
    if (String(url).includes('/tweets/search/')) return searchResponse([candidate]);
    return new Response(JSON.stringify({ title: 'Forbidden', detail: 'You are not allowed to reply to this Tweet.' }), { status: 403, headers: { 'content-type': 'application/json' } });
  };
  const result = await runXContextualOutreach(xEnv(), { fetchImpl, force: true });
  assert.equal(result.ok, false);
  assert.deepEqual(result.blockers, ['X_API_REJECTED_PUBLICATION']);
  assert.equal(result.httpStatus, 403);
  assert.equal(result.apiError.detail, 'You are not allowed to reply to this Tweet.');
});

test('a real X API rejection on the search step (before any reply is even attempted) also surfaces its httpStatus and apiError, not just a generic blocker code', async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes('/tweets/search/')) return new Response(JSON.stringify({ title: 'Unauthorized', detail: 'Unauthorized to search recent Tweets.' }), { status: 401, headers: { 'content-type': 'application/json' } });
    throw new Error('should never reach the reply step when search itself fails');
  };
  const result = await runXContextualOutreach(xEnv(), { fetchImpl, force: true });
  assert.equal(result.ok, false);
  assert.deepEqual(result.blockers, ['X_API_REJECTED_SEARCH']);
  assert.equal(result.httpStatus, 401);
  assert.equal(result.apiError.detail, 'Unauthorized to search recent Tweets.');
});

test('a successful reply still reports no apiError', async () => {
  const candidate = { postId: '1000', authorId: '112', authorUsername: 'realfan2', text: 'value y probabilidad en apuestas', createdAt: new Date().toISOString(), likeCount: 3, replyCount: 1, retweetCount: 0 };
  const fetchImpl = async (url) => {
    if (String(url).includes('/tweets/search/')) return searchResponse([candidate]);
    return new Response(JSON.stringify({ data: { id: 'reply-1' } }), { status: 201, headers: { 'content-type': 'application/json' } });
  };
  const result = await runXContextualOutreach(xEnv(), { fetchImpl, force: true });
  assert.equal(result.ok, true);
  assert.equal(result.apiError, null);
  assert.equal(result.replyPostId, 'reply-1');
});
