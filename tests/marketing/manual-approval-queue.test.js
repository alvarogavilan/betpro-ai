import test from 'node:test';
import assert from 'node:assert/strict';
import { buildManualApprovalQueue } from '../../src/marketing/manual-approval-queue.js';

test('queues X and free Telegram drafts for human review only', () => {
  const result = buildManualApprovalQueue([
    { id: 'x-1', channel: 'X', content: 'Borrador para X', sourcePackId: 'pack-1' },
    { id: 'tg-1', channel: 'TELEGRAM_FREE', content: 'Borrador para Telegram gratuito', sourcePackId: 'pack-1' }
  ], '2026-07-16T06:30:00.000Z');

  assert.equal(result.ok, true);
  assert.equal(result.queue.length, 2);
  assert.equal(result.queue.every((item) => item.state === 'PENDING_HUMAN_REVIEW'), true);
  assert.equal(result.queue.every((item) => item.humanReviewApproved === false), true);
  assert.equal(result.queue.every((item) => item.externalEffectsExecuted === false), true);
  assert.equal(result.safety.xAutomaticPublishing, false);
  assert.equal(result.safety.telegramAutomaticSending, false);
});

test('blocks any request that attempts an external effect', () => {
  const result = buildManualApprovalQueue([
    { channel: 'X', content: 'No publicar', sourcePackId: 'pack-2', autoPublish: true }
  ]);

  assert.equal(result.ok, false);
  assert.equal(result.blocked.length, 1);
  assert.ok(result.blocked[0].blockers.includes('EXTERNAL_EFFECTS_DISABLED'));
});

test('blocks unsupported channels and untraceable drafts', () => {
  const result = buildManualApprovalQueue([
    { channel: 'INSTAGRAM', content: 'Contenido sin origen' }
  ]);

  assert.equal(result.ok, false);
  assert.ok(result.blocked[0].blockers.includes('SUPPORTED_CHANNEL_REQUIRED'));
  assert.ok(result.blocked[0].blockers.includes('SOURCE_PACK_REQUIRED'));
});
