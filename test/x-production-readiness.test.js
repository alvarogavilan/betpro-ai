import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizationHeader, credentialState, verifyXProduction } from '../scripts/x-production-readiness.mjs';

const credentials = {
  consumerKey: 'consumer-key',
  consumerSecret: 'consumer-secret',
  accessToken: 'access-token',
  accessTokenSecret: 'access-token-secret'
};

const env = {
  BETPRO_X_CONSUMER_KEY: credentials.consumerKey,
  BETPRO_X_CONSUMER_SECRET: credentials.consumerSecret,
  BETPRO_X_ACCESS_TOKEN: credentials.accessToken,
  BETPRO_X_ACCESS_TOKEN_SECRET: credentials.accessTokenSecret
};

test('reports every missing X production credential explicitly', () => {
  const result = credentialState({});
  assert.equal(result.ok, false);
  assert.deepEqual(result.blockers, [
    'X_CONSUMER_KEY_REQUIRED',
    'X_CONSUMER_SECRET_REQUIRED',
    'X_ACCESS_TOKEN_REQUIRED',
    'X_ACCESS_TOKEN_SECRET_REQUIRED'
  ]);
});

test('builds a deterministic OAuth 1.0 authorization header', () => {
  const header = authorizationHeader(credentials, { nonce: 'nonce', timestamp: '1700000000' });
  assert.match(header, /^OAuth /);
  assert.match(header, /oauth_consumer_key="consumer-key"/);
  assert.match(header, /oauth_token="access-token"/);
  assert.match(header, /oauth_signature=/);
});

test('verifies account access without publishing anything', async () => {
  let request = null;
  const result = await verifyXProduction(env, async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: { id: '123', username: 'betpro' } })
    };
  });

  assert.equal(result.ok, true);
  assert.equal(result.state, 'X_READY_FOR_APPROVED_PUBLICATION');
  assert.equal(result.externalEffectsExecuted, false);
  assert.equal(result.account.username, 'betpro');
  assert.equal(request.options.method, 'GET');
  assert.equal(request.options.body, undefined);
});

test('preserves an authentication rejection as an actionable blocker', async () => {
  const result = await verifyXProduction(env, async () => ({
    ok: false,
    status: 401,
    json: async () => ({ errors: [{ title: 'Unauthorized', detail: 'Invalid or expired token' }] })
  }));

  assert.equal(result.ok, false);
  assert.equal(result.state, 'X_API_AUTH_REJECTED');
  assert.equal(result.httpStatus, 401);
  assert.deepEqual(result.blockers, ['X_API_AUTH_REJECTED']);
  assert.equal(result.externalEffectsExecuted, false);
});
