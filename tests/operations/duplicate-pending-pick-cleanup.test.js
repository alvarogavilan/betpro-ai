import test from 'node:test';
import assert from 'node:assert/strict';
import { findDuplicatePendingPicks, supersedeDuplicatePendingPicks, handleDuplicatePendingPickCleanup } from '../../src/operations/duplicate-pending-pick-cleanup.js';

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
  async list({ prefix, limit } = {}) {
    const keys = [...this.map.keys()].filter(key => key.startsWith(prefix)).slice(0, limit).map(name => ({ name }));
    return { keys };
  }
}

function pendingRecord(overrides = {}) {
  return {
    recordId: 'rec', state: 'SHADOW_PENDING_HUMAN_REVIEW', fixtureId: 'fx-1',
    market: 'total_goals', selection: 'under', publication: { line: 2.5, homeTeam: 'A', awayTeam: 'B' },
    observedAt: '2026-09-14T10:00:00.000Z', createdAt: '2026-09-14T10:00:00.000Z',
    ...overrides
  };
}

// 2026-09-14 (real CEO report, right after the recordId dedup fix merged: "otra vez acaba de
// llegarme un pick prematch repetido al premium"): that fix stops NEW duplicate records from
// being minted but cannot retroactively merge records that were already persisted as separate
// duplicates before it deployed -- each keeps its own already-stable recordId and the review/
// publish cycle keeps finding and delivering every one of them independently.
test('finds a group of pre-existing duplicate PENDING records for the same logical pick', async () => {
  const kv = new MemoryKV();
  await kv.put('betpro:shadow:picks:rec-old', JSON.stringify(pendingRecord({ recordId: 'rec-old', observedAt: '2026-09-14T09:00:00.000Z' })));
  await kv.put('betpro:shadow:picks:rec-new', JSON.stringify(pendingRecord({ recordId: 'rec-new', observedAt: '2026-09-14T10:30:00.000Z' })));
  const result = await findDuplicatePendingPicks({ LIVE_KV: kv });
  assert.equal(result.ok, true);
  assert.equal(result.duplicateGroupCount, 1);
  assert.equal(result.duplicateRecordCount, 1);
  assert.equal(result.groups[0].keep.record.recordId, 'rec-new', 'the most recently observed record must be the one kept');
  assert.equal(result.groups[0].supersede[0].record.recordId, 'rec-old');
});

test('a genuinely different line for the same fixture/market/selection is never grouped as a duplicate', async () => {
  const kv = new MemoryKV();
  await kv.put('betpro:shadow:picks:rec-25', JSON.stringify(pendingRecord({ recordId: 'rec-25', publication: { line: 2.5, homeTeam: 'A', awayTeam: 'B' } })));
  await kv.put('betpro:shadow:picks:rec-35', JSON.stringify(pendingRecord({ recordId: 'rec-35', publication: { line: 3.5, homeTeam: 'A', awayTeam: 'B' } })));
  const result = await findDuplicatePendingPicks({ LIVE_KV: kv });
  assert.equal(result.duplicateGroupCount, 0);
});

test('a record already approved, sent, or settled is NEVER touched, even if it shares the identity of a still-pending duplicate', async () => {
  const kv = new MemoryKV();
  await kv.put('betpro:shadow:picks:rec-sent', JSON.stringify(pendingRecord({ recordId: 'rec-sent', state: 'HUMAN_APPROVED_TELEGRAM_SENT' })));
  await kv.put('betpro:shadow:picks:rec-pending', JSON.stringify(pendingRecord({ recordId: 'rec-pending' })));
  const result = await findDuplicatePendingPicks({ LIVE_KV: kv });
  assert.equal(result.duplicateGroupCount, 0, 'an already-decided record must never be grouped or superseded -- its history is immutable');
});

test('supersedeDuplicatePendingPicks defaults to a dry run: it reports what it would do without writing anything', async () => {
  const kv = new MemoryKV();
  await kv.put('betpro:shadow:picks:rec-old', JSON.stringify(pendingRecord({ recordId: 'rec-old', observedAt: '2026-09-14T09:00:00.000Z' })));
  await kv.put('betpro:shadow:picks:rec-new', JSON.stringify(pendingRecord({ recordId: 'rec-new', observedAt: '2026-09-14T10:30:00.000Z' })));
  const result = await supersedeDuplicatePendingPicks({ LIVE_KV: kv });
  assert.equal(result.ok, true);
  assert.equal(result.dryRun, true);
  assert.equal(result.supersededCount, 0);
  assert.equal(result.wouldSupersedeCount, 1);
  const stillOld = JSON.parse(await kv.get('betpro:shadow:picks:rec-old'));
  assert.equal(stillOld.state, 'SHADOW_PENDING_HUMAN_REVIEW', 'dry run must never mutate KV');
});

test('supersedeDuplicatePendingPicks with dryRun:false marks all but the kept record as SUPERSEDED_DUPLICATE, preserving the record (never deleting it)', async () => {
  const kv = new MemoryKV();
  await kv.put('betpro:shadow:picks:rec-old', JSON.stringify(pendingRecord({ recordId: 'rec-old', observedAt: '2026-09-14T09:00:00.000Z' })));
  await kv.put('betpro:shadow:picks:rec-new', JSON.stringify(pendingRecord({ recordId: 'rec-new', observedAt: '2026-09-14T10:30:00.000Z' })));
  const result = await supersedeDuplicatePendingPicks({ LIVE_KV: kv }, { dryRun: false, at: '2026-09-14T11:00:00.000Z' });
  assert.equal(result.supersededCount, 1);
  const superseded = JSON.parse(await kv.get('betpro:shadow:picks:rec-old'));
  assert.equal(superseded.state, 'SUPERSEDED_DUPLICATE');
  assert.equal(superseded.humanReviewRequired, false);
  assert.equal(superseded.supersededBy, 'rec-new');
  assert.equal(superseded.auditTrail.at(-1).event, 'SUPERSEDED_AS_DUPLICATE_PENDING_PICK');
  const kept = JSON.parse(await kv.get('betpro:shadow:picks:rec-new'));
  assert.equal(kept.state, 'SHADOW_PENDING_HUMAN_REVIEW', 'the kept record must be untouched');
});

// 2026-09-15 (real CEO report: "el resumen del día... tenía 4 repetidos"): logicalIdentity() used
// to hash the raw market/selection/line text, so the exact same real-world bet could produce two
// different identity keys purely from cosmetic text differences -- and therefore never be
// recognized as duplicates by the digest/settlement-notification dedup that reuses this same
// function. These lock in that a taxonomy-alias market name and a differently-formatted line
// number now collapse into the identical identity, the same real bet they always were.
test('a taxonomy-alias market name (e.g. "total_goals_over_2_5" vs canonical "total_goals") no longer produces a different identity for the same real bet', async () => {
  const kv = new MemoryKV();
  await kv.put('betpro:shadow:picks:rec-alias', JSON.stringify(pendingRecord({ recordId: 'rec-alias', market: 'total_goals_over_2_5', observedAt: '2026-09-14T09:00:00.000Z' })));
  await kv.put('betpro:shadow:picks:rec-canonical', JSON.stringify(pendingRecord({ recordId: 'rec-canonical', market: 'total_goals', observedAt: '2026-09-14T10:30:00.000Z' })));
  const result = await findDuplicatePendingPicks({ LIVE_KV: kv });
  assert.equal(result.duplicateGroupCount, 1, 'the alias and the canonical market name must be recognized as the same real bet');
  assert.equal(result.groups[0].keep.record.recordId, 'rec-canonical');
});

test('a differently-formatted line ("2.5" vs "2.50") no longer produces a different identity for the same real bet', async () => {
  const kv = new MemoryKV();
  await kv.put('betpro:shadow:picks:rec-a', JSON.stringify(pendingRecord({ recordId: 'rec-a', publication: { line: 2.5, homeTeam: 'A', awayTeam: 'B' }, observedAt: '2026-09-14T09:00:00.000Z' })));
  await kv.put('betpro:shadow:picks:rec-b', JSON.stringify(pendingRecord({ recordId: 'rec-b', publication: { line: '2.50', homeTeam: 'A', awayTeam: 'B' }, observedAt: '2026-09-14T10:30:00.000Z' })));
  const result = await findDuplicatePendingPicks({ LIVE_KV: kv });
  assert.equal(result.duplicateGroupCount, 1);
});

test('a Spanish/numeric selection alias ("local"/"1" vs "home") no longer produces a different identity for the same real bet', async () => {
  const kv = new MemoryKV();
  await kv.put('betpro:shadow:picks:rec-es', JSON.stringify(pendingRecord({ recordId: 'rec-es', market: 'match_winner', selection: 'local', observedAt: '2026-09-14T09:00:00.000Z' })));
  await kv.put('betpro:shadow:picks:rec-en', JSON.stringify(pendingRecord({ recordId: 'rec-en', market: 'match_winner', selection: 'home', observedAt: '2026-09-14T10:30:00.000Z' })));
  const result = await findDuplicatePendingPicks({ LIVE_KV: kv });
  assert.equal(result.duplicateGroupCount, 1);
});

test('the admin route requires the admin token and defaults to a dry run', async () => {
  const kv = new MemoryKV();
  await kv.put('betpro:shadow:picks:rec-old', JSON.stringify(pendingRecord({ recordId: 'rec-old', observedAt: '2026-09-14T09:00:00.000Z' })));
  await kv.put('betpro:shadow:picks:rec-new', JSON.stringify(pendingRecord({ recordId: 'rec-new', observedAt: '2026-09-14T10:30:00.000Z' })));
  const env = { LIVE_KV: kv, BETPRO_ADMIN_TOKEN: 'secret' };
  const unauthorized = await handleDuplicatePendingPickCleanup(new Request('https://example.test/x', { method: 'POST' }), env);
  assert.equal(unauthorized.status, 401);
  const dryRun = await handleDuplicatePendingPickCleanup(new Request('https://example.test/x', { method: 'POST', headers: { 'x-admin-token': 'secret' } }), env);
  const dryRunBody = await dryRun.json();
  assert.equal(dryRunBody.dryRun, true);
  assert.equal(dryRunBody.wouldSupersedeCount, 1);
  const executed = await handleDuplicatePendingPickCleanup(new Request('https://example.test/x', { method: 'POST', headers: { 'x-admin-token': 'secret', 'content-type': 'application/json' }, body: JSON.stringify({ dryRun: false }) }), env);
  const executedBody = await executed.json();
  assert.equal(executedBody.supersededCount, 1);
});
