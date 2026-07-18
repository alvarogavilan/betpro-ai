import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMultichannelCampaign, enqueueMultichannelCampaign, listMultichannelCampaigns, processNextMultichannelJob } from '../../src/marketing/multichannel-marketing-os.js';

function memoryKv() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, value); }
  };
}

const approved = (overrides = {}) => ({
  channels: ['X', 'TELEGRAM_FREE', 'TELEGRAM_PREMIUM'],
  content: {
    X: 'Contenido aprobado para X.',
    TELEGRAM_FREE: 'Contenido aprobado para Telegram Gratis.',
    TELEGRAM_PREMIUM: 'Contenido aprobado para Telegram Premium.'
  },
  evidenceReference: 'evidence-1',
  approvalReference: 'approval-1',
  approvedBy: 'CEO',
  humanReviewApproved: true,
  ...overrides
});

test('builds one audited job per supported channel', () => {
  const built = buildMultichannelCampaign(approved(), { now: '2026-07-18T14:00:00.000Z' });
  assert.equal(built.ok, true);
  assert.deepEqual(built.campaign.jobs.map((job) => job.channel), ['X', 'TELEGRAM_FREE', 'TELEGRAM_PREMIUM']);
  assert.ok(built.campaign.jobs.every((job) => job.state === 'APPROVED_QUEUED'));
});

test('keeps an unapproved campaign pending and executes no external effect', async () => {
  const env = { LIVE_KV: memoryKv() };
  await enqueueMultichannelCampaign(env, approved({ humanReviewApproved: false, approvalReference: '', approvedBy: '' }), { now: '2026-07-18T14:00:00.000Z' });
  const result = await processNextMultichannelJob(env, { now: '2026-07-18T14:01:00.000Z', fetchImpl: async () => { throw new Error('must not publish'); } });
  assert.equal(result.processed, false);
});

test('publishes Telegram Free and persists a channel-specific audit result', async () => {
  const env = {
    LIVE_KV: memoryKv(),
    TELEGRAM_BOT_TOKEN: 'test',
    BETPRO_TELEGRAM_FREE_CHAT_ID: 'free-chat'
  };
  await enqueueMultichannelCampaign(env, approved({ channels: ['TELEGRAM_FREE'], content: { TELEGRAM_FREE: 'Mensaje gratis.' } }), { now: '2026-07-18T14:00:00.000Z' });
  const result = await processNextMultichannelJob(env, {
    now: '2026-07-18T14:01:00.000Z',
    fetchImpl: async (_url, options) => {
      assert.deepEqual(JSON.parse(options.body), { chat_id: 'free-chat', text: 'Mensaje gratis.', disable_web_page_preview: true });
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 7, chat: { id: 'free-chat' } } }) };
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.job.channel, 'TELEGRAM_FREE');
  assert.equal(result.job.state, 'PUBLISHED');
  const queue = await listMultichannelCampaigns(env);
  assert.equal(queue.campaigns[0].jobs[0].result.messageId, 7);
});

test('rejects unsupported channels and missing channel content', () => {
  const unsupported = buildMultichannelCampaign(approved({ channels: ['INSTAGRAM'], content: { INSTAGRAM: 'x' } }));
  assert.equal(unsupported.ok, false);
  assert.ok(unsupported.blockers.includes('UNSUPPORTED_CHANNEL_INSTAGRAM'));
  const missing = buildMultichannelCampaign(approved({ channels: ['X'], content: {} }));
  assert.equal(missing.ok, false);
  assert.ok(missing.blockers.includes('CONTENT_REQUIRED_X'));
});