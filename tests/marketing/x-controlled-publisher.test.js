import test from 'node:test';
import assert from 'node:assert/strict';
import { publishApprovedXPost, validateXPublication } from '../../src/marketing/x-controlled-publisher.js';

function approved(overrides = {}) {
  return {
    channel: 'X',
    state: 'PENDING_HUMAN_REVIEW',
    content: 'BetPro AI publica solo contenido revisado y trazable.',
    humanReviewApproved: true,
    approvedBy: 'CEO',
    approvalReference: 'approval-1',
    evidenceReference: 'pack-1',
    externalEffectsExecuted: false,
    ...overrides
  };
}

const env = {
  BETPRO_X_PUBLISHING_ENABLED: 'true',
  BETPRO_X_USER_ACCESS_TOKEN: 'test-user-token'
};

test('blocks X publication until activation and explicit human approval are present', () => {
  const result = validateXPublication(approved({ humanReviewApproved: false }), {
    BETPRO_X_PUBLISHING_ENABLED: 'false'
  });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_PUBLISHING_NOT_ENABLED'));
  assert.ok(result.blockers.includes('X_USER_ACCESS_TOKEN_REQUIRED'));
  assert.ok(result.blockers.includes('HUMAN_APPROVAL_REQUIRED'));
});

test('publishes one approved post through X API v2 and returns an audit record', async () => {
  let request = null;
  const result = await publishApprovedXPost(approved(), env, {
    now: '2026-07-17T08:00:00.000Z',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, status: 201, json: async () => ({ data: { id: 'x-post-1', text: approved().content } }) };
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.state, 'X_PUBLISHED_AFTER_HUMAN_APPROVAL');
  assert.equal(result.postId, 'x-post-1');
  assert.equal(result.externalEffectsExecuted, true);
  assert.equal(request.url, 'https://api.x.com/2/tweets');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers.authorization, 'Bearer test-user-token');
});

test('fails closed when X rejects the request', async () => {
  const result = await publishApprovedXPost(approved(), env, {
    fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ title: 'Forbidden' }) })
  });
  assert.equal(result.ok, false);
  assert.equal(result.state, 'X_PUBLICATION_FAILED');
  assert.deepEqual(result.blockers, ['X_API_REJECTED_PUBLICATION']);
  assert.equal(result.externalEffectsExecuted, false);
});

test('blocks oversized content and previously executed effects', () => {
  const result = validateXPublication(approved({ content: 'x'.repeat(281), externalEffectsExecuted: true }), env);
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_CHARACTER_LIMIT_EXCEEDED'));
  assert.ok(result.blockers.includes('EXTERNAL_EFFECT_ALREADY_EXECUTED'));
});
