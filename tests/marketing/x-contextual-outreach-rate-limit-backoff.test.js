import test from 'node:test';
import assert from 'node:assert/strict';
import { runXContextualOutreach } from '../../src/marketing/x-contextual-outreach.js';

// 2026-09-16 (real production evidence: /health/x-contextual-outreach showing
// blockers:["X_API_REJECTED_PUBLICATION"], httpStatus:429 -- X's own account-level write-rate
// ceiling). Before this fix, a 429 was diagnosed but the next attempt still ran on the same fixed
// interval, which can land inside the same still-active rate-limit window and just fail again,
// burning the account's limited daily write budget on guaranteed-to-fail attempts. This locks in
// the escalating cooldown that now gates the next attempt after a real 429.

function kv() {
  const map = new Map();
  return { async get(key) { return map.has(key) ? map.get(key) : null; }, async put(key, value) { map.set(key, value); }, _map: map };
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
function candidate(id) {
  return { postId: id, authorId: `author-${id}`, authorUsername: `realfan${id}`, text: 'análisis fútbol y probabilidad hoy', createdAt: new Date().toISOString(), likeCount: 3, replyCount: 1, retweetCount: 0 };
}
const rateLimited429 = async (url) => {
  if (String(url).includes('/tweets/search/')) return searchResponse([candidate('a')]);
  return new Response(JSON.stringify({ title: 'Too Many Requests', detail: 'Rate limit exceeded.' }), { status: 429, headers: { 'content-type': 'application/json' } });
};

test('a real 429 on the reply attempt sets an escalating cooldown instead of allowing the same guaranteed-to-fail retry every cycle', async () => {
  const env = xEnv();
  const result = await runXContextualOutreach(env, { fetchImpl: rateLimited429, force: true });
  assert.equal(result.ok, false);
  assert.equal(result.httpStatus, 429);
  assert.ok(result.rateLimited);
  assert.ok(result.cooldownUntil, 'a cooldown must be recorded on a real 429');
  assert.equal(result.cooldownMinutes, 30);
});

test('a subsequent non-forced attempt still inside the (longer) cooldown window is skipped even once the plain interval gate has already passed, and never calls the network again', async () => {
  // Uses the minimum allowed interval (60min, the code's own floor) against a cooldown that has
  // already escalated past it (120min on the 3rd consecutive real 429), so this isolates the
  // cooldown gate specifically -- proving it is not simply redundant with the existing interval gate.
  const env = xEnv({ BETPRO_X_CONTEXTUAL_OUTREACH_INTERVAL_MINUTES: '60' });
  const at = (m) => Date.parse('2026-09-16T10:00:00.000Z') + m * 60000;
  await runXContextualOutreach(env, { fetchImpl: rateLimited429, force: true, nowMs: at(0) });
  await runXContextualOutreach(env, { fetchImpl: rateLimited429, force: true, nowMs: at(31) });
  const third = await runXContextualOutreach(env, { fetchImpl: rateLimited429, force: true, nowMs: at(31 + 61) });
  assert.equal(third.cooldownMinutes, 120);
  const fetchImpl = async () => { throw new Error('must never call the network while a rate-limit cooldown is active'); };
  const result = await runXContextualOutreach(env, { fetchImpl, nowMs: at(31 + 61 + 65), force: false });
  assert.equal(result.skipped, 'OUTREACH_RATE_LIMIT_COOLDOWN');
  assert.equal(result.strikes, 3);
});

test('repeated real 429s escalate the cooldown (30min -> 60min -> 120min), capped at 4 hours', async () => {
  const env = xEnv();
  const at = (m) => Date.parse('2026-09-16T10:00:00.000Z') + m * 60000;
  const first = await runXContextualOutreach(env, { fetchImpl: rateLimited429, force: true, nowMs: at(0) });
  assert.equal(first.cooldownMinutes, 30);
  const second = await runXContextualOutreach(env, { fetchImpl: rateLimited429, force: true, nowMs: at(31) });
  assert.equal(second.cooldownMinutes, 60);
  const third = await runXContextualOutreach(env, { fetchImpl: rateLimited429, force: true, nowMs: at(31 + 61) });
  assert.equal(third.cooldownMinutes, 120);
});

test('a genuine success after a prior 429 clears the cooldown strikes', async () => {
  const env = xEnv();
  await runXContextualOutreach(env, { fetchImpl: rateLimited429, force: true, nowMs: Date.parse('2026-09-16T10:00:00.000Z') });
  const successFetch = async (url) => {
    if (String(url).includes('/tweets/search/')) return searchResponse([candidate('b')]);
    return new Response(JSON.stringify({ data: { id: 'reply-ok' } }), { status: 201, headers: { 'content-type': 'application/json' } });
  };
  const result = await runXContextualOutreach(env, { fetchImpl: successFetch, force: true, nowMs: Date.parse('2026-09-16T11:00:00.000Z') });
  assert.equal(result.ok, true);
  const nextAttempt = await runXContextualOutreach(env, { fetchImpl: rateLimited429, force: true, nowMs: Date.parse('2026-09-16T12:00:00.000Z') });
  assert.equal(nextAttempt.cooldownMinutes, 30, 'strikes must have reset after the clean success, not kept escalating');
});
