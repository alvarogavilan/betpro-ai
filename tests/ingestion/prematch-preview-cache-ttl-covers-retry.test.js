const test = require('node:test');
const assert = require('node:assert/strict');
const feedPipeline = require('../../src/ingestion/feed-pipeline.js');
const { followUpCachedPrematchReview, FEED_RESULT_CACHE_KEY } = require('../../src/operations/cached-prematch-review-followup.js');

// Production diagnosis: PREMATCH_CRON (7 * * * *, hourly) is the only tick that re-runs
// runFeedPickPipeline(). LIVE_CRON (*/15 * * * *) deliberately bypasses it (see PR #756's
// liveOnlyFeedBypassEnabled()). Every retry of followUpCachedPrematchReview() outside the one
// immediately chained after ingestion depends on feed:ingestion:last-preview:v1 (FEED_RESULT_CACHE_KEY)
// still being in KV. With the previous 300-second (5-minute) TTL, none of the fixed */15 ticks
// (:00/:15/:30/:45) fall inside the freshness window after an hourly :07 ingestion, so the
// candidate got exactly one real attempt at clearing enrichPickWithApiFootballCurrentTeamNews()
// per hour -- if official lineups weren't published yet (they typically appear ~60-75 minutes
// before kickoff), the candidate was silently dropped until the next hourly cycle.

function ttlAwareKv(clock) {
  const store = new Map();
  return {
    async get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      if (Number.isFinite(entry.expiresAtMs) && clock.nowMs >= entry.expiresAtMs) { store.delete(key); return null; }
      return entry.value;
    },
    async put(key, value, options = {}) {
      const ttlSeconds = Number(options?.expirationTtl);
      const expiresAtMs = Number.isFinite(ttlSeconds) ? clock.nowMs + ttlSeconds * 1000 : Infinity;
      store.set(key, { value, expiresAtMs });
    },
    async delete(key) { store.delete(key); }
  };
}

const STUB_HANDOFF = async () => ({ ok: true, attempted: true, reviewRequested: false, skipped: 'test_stub_handoff' });

test('runFeedPickPipeline and followUpCachedPrematchReview read/write the exact same cache key', () => {
  assert.equal(feedPipeline.CACHE_KEY, FEED_RESULT_CACHE_KEY);
});

test('the prematch preview cache TTL comfortably outlives a realistic LIVE_CRON retry gap', async () => {
  const clock = { nowMs: Date.parse('2026-07-27T11:07:00.000Z') };
  const LIVE_KV = ttlAwareKv(clock);
  const env = { LIVE_KV };

  const ingested = await feedPipeline.runFeedPickPipeline({ env, source: 'fixture' });
  assert.ok(ingested.bestPick, 'the fixture pipeline must produce a real candidate to cache');

  // Simulate the elapsed time until the next LIVE_CRON tick after an hourly PREMATCH_CRON
  // ingestion -- a realistic retry gap, well short of a full hour, but past the old 5-minute TTL.
  clock.nowMs += 600 * 1000; // +10 minutes

  const followUp = await followUpCachedPrematchReview(env, { handoffRunner: STUB_HANDOFF });

  assert.notEqual(followUp.skipped, 'no_cached_prematch_pick', 'the candidate must survive to be retried at the next real cron tick');
  assert.equal(followUp.currentTeamNews.attempted, true, 'enrichPickWithApiFootballCurrentTeamNews() must get a real chance to run on the retry');
});

test('the cache TTL is bounded, not indefinite', () => {
  assert.ok(Number.isFinite(feedPipeline.PICK_PREVIEW_CACHE_TTL_SECONDS));
  assert.ok(feedPipeline.PICK_PREVIEW_CACHE_TTL_SECONDS > 900, 'must exceed one full LIVE_CRON interval (15 minutes)');
  assert.ok(feedPipeline.PICK_PREVIEW_CACHE_TTL_SECONDS < 3600, 'must stay well short of the next hourly PREMATCH_CRON re-ingestion');
});
