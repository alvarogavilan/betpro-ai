import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCommunityDraftQueue } from '../../src/marketing/community-content-draft-queue.js';

test('builds disabled X and Telegram drafts for all default themes', () => {
  const result = buildCommunityDraftQueue({ date: '2026-07-16' });
  assert.equal(result.ok, true);
  assert.equal(result.drafts.length, 5);
  assert.equal(result.drafts.every((draft) => draft.channels.x.enabled === false), true);
  assert.equal(result.drafts.every((draft) => draft.channels.telegramFree.enabled === false), true);
  assert.equal(result.safety.humanReviewRequired, true);
});

test('keeps X drafts within the character limit', () => {
  const result = buildCommunityDraftQueue({
    date: '2026-07-16',
    themes: ['FOOTBALL_DATA_EDUCATION'],
    context: { insight: 'A'.repeat(500) }
  });
  assert.equal(result.drafts[0].channels.x.content.length <= 280, true);
});

test('blocks any request to publish', () => {
  const result = buildCommunityDraftQueue({ date: '2026-07-16', publish: true });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('PUBLISHING_DISABLED'));
  assert.equal(result.drafts.length, 0);
});

test('rejects unsupported themes', () => {
  const result = buildCommunityDraftQueue({ date: '2026-07-16', themes: ['UNKNOWN'] });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('UNSUPPORTED_THEME:UNKNOWN'));
});
