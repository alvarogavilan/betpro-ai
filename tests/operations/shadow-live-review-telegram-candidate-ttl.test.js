import test from 'node:test';
import assert from 'node:assert/strict';
import { sendShadowLivePendingReview, MANUAL_CANDIDATE_PREFIX, CANDIDATE_TTL_SECONDS as SEND_CANDIDATE_TTL_SECONDS } from '../../src/operations/shadow-live-review-telegram.js';
import { CANDIDATE_TTL_SECONDS as REVALIDATE_CANDIDATE_TTL_SECONDS } from '../../src/runtime/live-candidate-manual-publish.js';

// 2026-09-13 (real CEO report: "cuando envío los picks aprobados a grupos me deniega... candidato
// caducado" -- confirmed by the CEO as the exact Telegram alert text). Root cause: the manual-live
// candidate blob backing the approve/discard/revalidate buttons was written with only a 30-minute
// KV TTL, then never refreshed -- so a real, still-live, still-decidable pick's buttons silently
// started returning CEO_MANUAL_CANDIDATE_EXPIRED (410) the moment more than half an hour passed
// since the notification was first sent, while the Telegram message and its buttons stayed
// visibly clickable for the rest of the match. This proves the real write now uses a TTL that
// comfortably outlives a full match (regulation + stoppage + extra time + penalties), not the
// original 30-minute value.
function response(payload, { status = 200 } = {}) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

function baseRecord(overrides = {}) {
  return {
    state: 'SHADOW_PENDING_HUMAN_REVIEW',
    recordId: 'shadow-live-1',
    fixtureId: 'fixture-ttl-1',
    market: 'total_goals_live',
    selection: 'over',
    odds: 1.85,
    observedAt: new Date(Date.parse('2026-09-13T20:00:00.000Z') - 10_000).toISOString(),
    publication: {
      live: true,
      status: 'live',
      fixtureId: 'fixture-ttl-1',
      homeTeam: 'River Plate',
      awayTeam: 'Boca Juniors',
      competition: 'Liga Profesional',
      market: 'total_goals_live',
      selection: 'over',
      line: 2.5,
      period: 'full_time',
      odds: 1.85,
      bet365Verified: true,
      modelProbability: 0.6,
      impliedProbability: 1 / 1.85,
      edge: 0.06,
      expectedValue: 0.11,
      fairOdds: 1 / 0.6,
      committeeApproved: true,
      evidence: { market: { bet365Reference: { period: 'full_time' } } }
    },
    ...overrides
  };
}

test('the manual-live candidate blob is stored with a TTL that comfortably outlives a full real match, not the original 30-minute value', async () => {
  const nowMs = Date.parse('2026-09-13T20:00:10.000Z');
  const puts = [];
  const store = {
    async get() { return null; },
    async put(key, value, options) { puts.push({ key, options }); },
    async delete() {},
    async list() { return { keys: [] }; }
  };
  const record = baseRecord();
  const result = await sendShadowLivePendingReview(
    { LIVE_KV: store, BETPRO_ADMIN_TOKEN: 'test-secret' },
    record,
    'shadow:key:ttl-1',
    { token: 'telegram-token', chatId: 'telegram-chat' },
    { nowMs, fetchImpl: async () => response({ ok: true, result: { message_id: 42, chat: { id: 'telegram-chat' } } }) }
  );
  assert.equal(result.ok, true);
  const candidatePut = puts.find(p => p.key.startsWith(MANUAL_CANDIDATE_PREFIX));
  assert.ok(candidatePut, 'the candidate blob backing the approve/discard/revalidate buttons must be persisted');
  assert.equal(candidatePut.options.expirationTtl, 3 * 60 * 60, 'must comfortably outlive a full match (90 min + stoppage/ET/pens), not the original 30-minute value that caused real false "candidato caducado" denials');
  assert.ok(candidatePut.options.expirationTtl > 30 * 60, 'must never regress back to the original 30-minute TTL that caused the real incident');
});

// live-candidate-manual-publish.js's "revalidar" button rewrites the exact same KV blob
// (CANDIDATE_KEY_PREFIX === MANUAL_CANDIDATE_PREFIX) with its own local TTL constant -- if the two
// ever drift apart, a revalidate click could silently re-shorten the candidate's real lifetime
// back toward the original incident's 30 minutes.
test('the initial-send and revalidate-rewrite TTLs stay in lockstep, both well above the original 30-minute value', () => {
  assert.equal(SEND_CANDIDATE_TTL_SECONDS, REVALIDATE_CANDIDATE_TTL_SECONDS);
  assert.ok(SEND_CANDIDATE_TTL_SECONDS > 30 * 60);
});
