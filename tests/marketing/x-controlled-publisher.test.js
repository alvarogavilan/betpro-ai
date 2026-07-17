import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOAuth1Authorization, publishApprovedXPost, validateXPublication } from '../../src/marketing/x-controlled-publisher.js';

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
  BETPRO_X_CONSUMER_KEY: 'consumer-key',
  BETPRO_X_CONSUMER_SECRET: 'consumer-secret',
  BETPRO_X_ACCESS_TOKEN: 'access-token',
  BETPRO_X_ACCESS_TOKEN_SECRET: 'access-token-secret'
};

test('blocks X publication until all OAuth secrets and explicit human approval are present', () => {
  const result = validateXPublication(approved({ humanReviewApproved: false }), {});
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('X_CONSUMER_KEY_REQUIRED'));
  assert.ok(result.blockers.includes('X_CONSUMER_SECRET_REQUIRED'));
  assert.ok(result.blockers.includes('X_ACCESS_TOKEN_REQUIRED'));
  assert.ok(result.blockers.includes('X_ACCESS_TOKEN_SECRET_REQUIRED'));
  assert.ok(result.blockers.includes('HUMAN_APPROVAL_REQUIRED'));
});

test('builds an OAuth 1.0a HMAC-SHA1 authorization header without exposing secrets', () => {
  const header = buildOAuth1Authorization('POST', 'https://api.x.com/2/tweets', {
    consumerKey: env.BETPRO_X_CONSUMER_KEY,
    consumerSecret: env.BETPRO_X_CONSUMER_SECRET,
    accessToken: env.BETPRO_X_ACCESS_TOKEN,
    accessTokenSecret: env.BETPRO_X_ACCESS_TOKEN_SECRET
  }, { nonce: 'fixed-nonce', timestamp: '1784275200' });

  assert.match(header, /^OAuth /);
  assert.match(header, /oauth_consumer_key="consumer-key"/);
  assert.match(header, /oauth_token="access-token"/);
  assert.match(header, /oauth_signature_method="HMAC-SHA1"/);
  assert.match(header, /oauth_signature="[^"]+"/);
  assert.doesNotMatch(header, /consumer-secret/);
  assert.doesNotMatch(header, /access-token-secret/);
});

test('publishes one approved post through X API v2 and returns an audit record', async () => {
  let request = null;
  const result = await publishApprovedXPost(approved(), env, {
    now: '2026-07-17T08:00:00.000Z',
    nonce: 'fixed-nonce',
    timestamp: '1784275200',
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
  assert.match(request.options.headers.authorization, /^OAuth /);
  assert.deepEqual(JSON.parse(request.options.body), { text: approved().content });
});

test('fails closed when X rejects the request', async () => {
  const result = await publishApprovedXPost(approved(), env, {
    nonce: 'fixed-nonce',
    timestamp: '1784275200',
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
