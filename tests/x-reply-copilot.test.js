import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReplyReviewPacket,
  publishApprovedReply,
  validateReplyDraft
} from '../src/marketing/x-reply-copilot.js';

const base = {
  targetPostId: '1234567890123456789',
  targetAuthor: '@CuentaFutbol',
  sourceUrl: 'https://x.com/CuentaFutbol/status/1234567890123456789',
  eventReference: 'fixture:999:minute:67',
  eventSummary: 'El ritmo del partido cambió tras una sustitución.',
  verifiedFacts: ['Más llegadas al área en los últimos diez minutos', 'La cuota se movió sin cambio de marcador'],
  proposedReply: 'El cambio no está solo en la cuota: aumentaron las llegadas al área y el ritmo tras la sustitución. Aún falta confirmar si el precio compensa.'
};

function env() {
  return {
    BETPRO_X_CONSUMER_KEY: 'consumer',
    BETPRO_X_CONSUMER_SECRET: 'secret',
    BETPRO_X_ACCESS_TOKEN: 'token',
    BETPRO_X_ACCESS_TOKEN_SECRET: 'token-secret'
  };
}

test('builds a human-review packet for a contextual reply', () => {
  const result = buildReplyReviewPacket(base, { now: '2026-08-03T17:38:00.000Z' });
  assert.equal(result.ok, true);
  assert.equal(result.packet.state, 'PENDING_HUMAN_REVIEW');
  assert.equal(result.packet.targetPostId, base.targetPostId);
  assert.equal(result.packet.humanReviewApproved, false);
  assert.match(result.packet.evidenceReference, /fixture:999/);
});

test('rejects replies without verified evidence', () => {
  const result = validateReplyDraft({ ...base, verifiedFacts: [] });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_REPLY_VERIFIED_FACTS_REQUIRED'));
});

test('never publishes before explicit human approval', async () => {
  const built = buildReplyReviewPacket(base);
  const result = await publishApprovedReply(built.packet, env());
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('HUMAN_APPROVAL_REQUIRED'));
});

test('publishes an approved reply using the target post id', async () => {
  const built = buildReplyReviewPacket(base);
  let sentBody = null;
  const result = await publishApprovedReply({
    ...built.packet,
    humanReviewApproved: true,
    approvedBy: 'alvarogavilan',
    approvalReference: 'telegram:x-reply:approved:1'
  }, env(), {
    nonce: 'nonce',
    timestamp: '1785778680',
    fetchImpl: async (_url, request) => {
      sentBody = JSON.parse(request.body);
      return {
        ok: true,
        status: 201,
        async json() { return { data: { id: '9876543210987654321' } }; }
      };
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.postId, '9876543210987654321');
  assert.equal(sentBody.reply.in_reply_to_tweet_id, base.targetPostId);
});
