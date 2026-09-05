import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiscoveryQuery,
  draftReplyForCandidate,
  followAccount,
  pickSearchTerm,
  queueDiscoveredReplyCandidates,
  runXGrowthCycle,
  safetyFilterCandidate,
  scoreDiscoveredPost,
  searchRecentPosts
} from '../../src/marketing/x-discovery.js';
import { listMarketingQueue } from '../../src/marketing/x-marketing-os.js';

function memoryKv() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, value); }
  };
}

const oauth = { BETPRO_X_CONSUMER_KEY: 'cred-a', BETPRO_X_CONSUMER_SECRET: 'cred-b', BETPRO_X_ACCESS_TOKEN: 'cred-c', BETPRO_X_ACCESS_TOKEN_SECRET: 'cred-d' };
function env(extra = {}) { return { LIVE_KV: memoryKv(), ...oauth, BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'true', ...extra }; }

function searchPayload(tweets = [], users = []) {
  return { ok: true, status: 200, json: async () => ({ data: tweets, includes: { users } }) };
}

// ---- 1. Real search capability, real OAuth 1.0a signing ----

test('searchRecentPosts fails closed when OAuth credentials are incomplete', async () => {
  const result = await searchRecentPosts({ BETPRO_X_CONSUMER_KEY: 'only-one' }, { fetchImpl: async () => { throw new Error('must not call network'); } });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_CONSUMER_SECRET_REQUIRED'));
});

test('searchRecentPosts signs a real GET request with query params and returns structured candidates', async () => {
  let capturedUrl = null;
  let capturedAuth = null;
  const result = await searchRecentPosts(env(), {
    term: '#ApuestasDeportivas',
    now: '2026-08-01T10:00:00.000Z',
    nonce: 'nonce-1',
    timestamp: '1784000000',
    fetchImpl: async (url, init) => {
      capturedUrl = String(url);
      capturedAuth = init.headers.authorization;
      return searchPayload(
        [{ id: '1111111111111111111', text: 'Análisis de Value en la Premier League hoy', author_id: 'u1', created_at: '2026-08-01T09:30:00.000Z', public_metrics: { like_count: 4, reply_count: 1, retweet_count: 0 } }],
        [{ id: 'u1', username: 'futbol_datos' }]
      );
    }
  });
  assert.equal(result.ok, true);
  assert.match(capturedUrl, /tweets\/search\/recent\?/);
  assert.match(capturedUrl, /query=/);
  assert.match(decodeURIComponent(capturedUrl), /#ApuestasDeportivas lang:es -is:retweet -is:reply/);
  assert.match(capturedAuth, /^OAuth oauth_consumer_key="cred-a"/);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].postId, '1111111111111111111');
  assert.equal(result.candidates[0].authorUsername, 'futbol_datos');
  assert.equal(result.candidates[0].likeCount, 4);
});

test('searchRecentPosts surfaces a rejected API call without fabricating candidates', async () => {
  const result = await searchRecentPosts(env(), {
    fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ title: 'rate limited' }) })
  });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_API_REJECTED_SEARCH'));
});

test('search term rotation is deterministic, not random', () => {
  const first = pickSearchTerm('2026-08-01T10:00:00.000Z');
  const second = pickSearchTerm('2026-08-01T10:59:00.000Z');
  assert.equal(first, second);
  assert.equal(buildDiscoveryQuery('#Test'), '#Test lang:es -is:retweet -is:reply');
});

// ---- 2. Relevance + safety scoring ----

test('scores a real value-betting-analysis candidate above a low-signal one', () => {
  const strong = scoreDiscoveredPost({ text: 'Análisis del Value real en el mercado de hoy con evidencia', createdAt: '2026-08-01T09:00:00.000Z', likeCount: 10, replyCount: 3 }, { nowMs: Date.parse('2026-08-01T10:00:00.000Z') });
  const weak = scoreDiscoveredPost({ text: 'buenos días a todos', createdAt: '2026-07-01T09:00:00.000Z', likeCount: 0, replyCount: 0 }, { nowMs: Date.parse('2026-08-01T10:00:00.000Z') });
  assert.ok(strong.relevance.score > weak.relevance.score);
});

test('rejects a candidate that mentions a competitor bookmaker by name', () => {
  const result = safetyFilterCandidate({ postId: '1', text: 'Las mejores cuotas están en Bwin, mejor que cualquier análisis.' });
  assert.equal(result.safe, false);
  assert.ok(result.reasons.includes('COMPETITOR_BOOKMAKER_MENTIONED'));
});

test('does not flag Bet365 mentions as a competitor (it is the governed pricing source)', () => {
  const result = safetyFilterCandidate({ postId: '1', text: 'La cuota de Bet365 subió tras la baja confirmada.' });
  assert.equal(result.safe, true);
});

test('rejects spam-shaped source content', () => {
  const result = safetyFilterCandidate({ postId: '2', text: 'Sigue y gana, link en bio para pronósticos gratis 100% seguro' });
  assert.equal(result.safe, false);
  assert.ok(result.reasons.includes('SPAM_SIGNAL'));
});

// ---- 3. Reply drafting -> existing human-reviewed REPLY queue ----

test('drafted replies stay generic, on-topic and free of prohibited/multibook language', () => {
  const draft = draftReplyForCandidate({ text: 'Qué opináis del Value en este mercado' });
  assert.match(draft.content, /Value/);
  assert.doesNotMatch(draft.content, /apuesta\s+segura|ganancia\s+garantizada/i);
  assert.ok(draft.evidenceReference.startsWith('betpro-discovery:reply:'));
});

test('queueDiscoveredReplyCandidates lands every candidate as PENDING_HUMAN_REVIEW, never published', async () => {
  const environment = env();
  const results = await queueDiscoveredReplyCandidates(environment, [
    { postId: '2222222222222222222', text: 'Buen análisis de Value hoy', authorUsername: 'ejemplo', authorId: 'u9' }
  ]);
  assert.equal(results.length, 1);
  assert.equal(results[0].ok, true);
  assert.equal(results[0].state, 'PENDING_HUMAN_REVIEW');
  const queue = await listMarketingQueue(environment);
  assert.equal(queue.queue[0].kind, 'REPLY');
  assert.equal(queue.queue[0].state, 'PENDING_HUMAN_REVIEW');
  assert.equal(queue.queue[0].humanReviewApproved, false);
  assert.equal(queue.queue[0].replyToPostId, '2222222222222222222');
});

// ---- 4. Follow discovery, bounded automatic-policy follow cap ----

test('followAccount fails closed without the account user id', async () => {
  const result = await followAccount(env(), 'target-1', { fetchImpl: async () => { throw new Error('must not call network'); } });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_ACCOUNT_USER_ID_REQUIRED'));
});

test('followAccount performs a real, signed follow call when configured', async () => {
  let capturedUrl = null;
  let capturedBody = null;
  const result = await followAccount(env({ BETPRO_X_ACCOUNT_USER_ID: 'me-1' }), 'target-1', {
    fetchImpl: async (url, init) => { capturedUrl = String(url); capturedBody = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ data: { following: true } }) }; }
  });
  assert.equal(result.ok, true);
  assert.equal(result.following, true);
  assert.match(capturedUrl, /\/2\/users\/me-1\/following$/);
  assert.deepEqual(capturedBody, { target_user_id: 'target-1' });
});

// ---- 6. Orchestrator ----

test('runXGrowthCycle fails closed when automatic publishing is disabled', async () => {
  const result = await runXGrowthCycle({ LIVE_KV: memoryKv(), ...oauth, BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'false' });
  assert.equal(result.ok, false);
  assert.equal(result.ran, false);
  assert.ok(result.blockers.includes('X_AUTOMATIC_POLICY_DISABLED'));
  assert.equal(result.candidatesFound, 0);
});

test('runXGrowthCycle fails closed when OAuth credentials are incomplete', async () => {
  const result = await runXGrowthCycle({ LIVE_KV: memoryKv(), BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'true' });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_OAUTH_CREDENTIALS_INCOMPLETE'));
});

test('runXGrowthCycle discovers, scores, safety-filters and queues high-relevance replies for human review', async () => {
  const environment = env();
  const result = await runXGrowthCycle(environment, {
    now: '2026-08-01T10:00:00.000Z',
    minRelevanceScore: 5,
    fetchImpl: async (url) => {
      if (String(url).includes('/tweets/search/recent')) {
        return searchPayload([
          { id: '3000000000000000001', text: 'Análisis serio de Value con evidencia y probabilidad real', author_id: 'author-1', created_at: '2026-08-01T09:50:00.000Z', public_metrics: { like_count: 5, reply_count: 2, retweet_count: 0 } },
          { id: '3000000000000000002', text: 'Las mejores cuotas siempre en Bwin, mejor que cualquier análisis', author_id: 'author-2', created_at: '2026-08-01T09:50:00.000Z', public_metrics: { like_count: 1, reply_count: 0, retweet_count: 0 } },
          { id: '3000000000000000003', text: 'buenos días', author_id: 'author-3', created_at: '2026-08-01T09:50:00.000Z', public_metrics: { like_count: 0, reply_count: 0, retweet_count: 0 } }
        ], [{ id: 'author-1', username: 'analista_futbol' }, { id: 'author-2', username: 'promo_cuotas' }, { id: 'author-3', username: 'random' }]);
      }
      throw new Error(`unexpected fetch: ${url}`);
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.ran, true);
  assert.equal(result.candidatesFound, 3);
  assert.equal(result.safetyFiltered, 1);
  assert.equal(result.repliesQueued, 1);
  const queue = await listMarketingQueue(environment);
  assert.equal(queue.queue.length, 1);
  assert.equal(queue.queue[0].replyToPostId, '3000000000000000001');
  assert.equal(queue.queue[0].state, 'PENDING_HUMAN_REVIEW');
});

test('runXGrowthCycle does not re-queue a reply for an already-engaged post id', async () => {
  const environment = env();
  const fetchImpl = async () => searchPayload([
    { id: '4000000000000000001', text: 'Análisis real de Value y probabilidad', author_id: 'author-9', created_at: '2026-08-01T09:50:00.000Z', public_metrics: { like_count: 5, reply_count: 1, retweet_count: 0 } }
  ], [{ id: 'author-9', username: 'analista' }]);

  const first = await runXGrowthCycle(environment, { now: '2026-08-01T10:00:00.000Z', minRelevanceScore: 5, fetchImpl });
  assert.equal(first.repliesQueued, 1);

  const second = await runXGrowthCycle(environment, { now: '2026-08-01T12:00:00.000Z', minRelevanceScore: 5, fetchImpl });
  assert.equal(second.duplicatesSkipped, 1);
  assert.equal(second.repliesQueued, 0);
  const queue = await listMarketingQueue(environment);
  assert.equal(queue.queue.length, 1);
});

test('runXGrowthCycle is rate-limited: a second call within the interval is skipped without hitting the network', async () => {
  const environment = env();
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return searchPayload([]); };
  const first = await runXGrowthCycle(environment, { now: '2026-08-01T10:00:00.000Z', fetchImpl });
  assert.equal(first.ran, true);
  const second = await runXGrowthCycle(environment, { now: '2026-08-01T10:05:00.000Z', fetchImpl });
  assert.equal(second.ran, false);
  assert.equal(second.skipped, 'X_GROWTH_CYCLE_NOT_DUE');
  assert.equal(calls, 1);
});

test('runXGrowthCycle caps automatic follows at the configured daily limit', async () => {
  const environment = env({ BETPRO_X_ACCOUNT_USER_ID: 'me-1', BETPRO_X_AUTOMATIC_DAILY_FOLLOW_LIMIT: '1' });
  let followCalls = 0;
  const result = await runXGrowthCycle(environment, {
    now: '2026-08-01T10:00:00.000Z',
    minRelevanceScore: 5,
    fetchImpl: async (url) => {
      const target = String(url);
      if (target.includes('/tweets/search/recent')) {
        return searchPayload([
          { id: '5000000000000000001', text: 'Análisis real de Value hoy', author_id: 'author-a', created_at: '2026-08-01T09:50:00.000Z', public_metrics: { like_count: 5, reply_count: 1, retweet_count: 0 } },
          { id: '5000000000000000002', text: 'Otro análisis de Value con evidencia', author_id: 'author-b', created_at: '2026-08-01T09:50:00.000Z', public_metrics: { like_count: 5, reply_count: 1, retweet_count: 0 } }
        ], [{ id: 'author-a', username: 'a' }, { id: 'author-b', username: 'b' }]);
      }
      if (target.includes('/following')) { followCalls += 1; return { ok: true, status: 200, json: async () => ({ data: { following: true } }) }; }
      throw new Error(`unexpected fetch: ${url}`);
    }
  });
  assert.equal(result.followsExecuted, 1);
  assert.equal(followCalls, 1);
  assert.equal(result.followsSkipped, 1);
});

test('runXGrowthCycle skips follow discovery entirely when the account user id is not configured', async () => {
  const environment = env();
  const result = await runXGrowthCycle(environment, {
    now: '2026-08-01T10:00:00.000Z',
    minRelevanceScore: 5,
    fetchImpl: async (url) => {
      if (String(url).includes('/following')) throw new Error('must not attempt to follow without an account id');
      return searchPayload([
        { id: '6000000000000000001', text: 'Análisis real de Value hoy', author_id: 'author-z', created_at: '2026-08-01T09:50:00.000Z', public_metrics: { like_count: 5, reply_count: 1, retweet_count: 0 } }
      ], [{ id: 'author-z', username: 'z' }]);
    }
  });
  assert.equal(result.followsExecuted, 0);
  assert.ok(result.followBlockers.includes('X_ACCOUNT_USER_ID_REQUIRED'));
});
