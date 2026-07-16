import test from 'node:test';
import assert from 'node:assert/strict';
import { planCommunityContent } from '../../src/marketing/community-content-calendar.js';

test('creates a morning draft slot with both channels disabled', () => {
  const result = planCommunityContent({ now: '2026-07-16T09:00:00Z' });
  assert.equal(result.ok, true);
  assert.equal(result.state, 'DRAFT_SLOT_READY');
  assert.equal(result.slot.id, 'MORNING');
  assert.equal(result.slot.channels.x.enabled, false);
  assert.equal(result.slot.channels.telegramFree.enabled, false);
  assert.equal(result.safety.canPublish, false);
});

test('blocks publishing attempts', () => {
  const result = planCommunityContent({ now: '2026-07-16T18:00:00Z', xPublish: true });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('PUBLISHING_DISABLED'));
});

test('blocks hours outside configured windows', () => {
  const result = planCommunityContent({ now: '2026-07-16T03:00:00Z' });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('NO_ACTIVE_CONTENT_WINDOW'));
});
