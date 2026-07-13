import test from 'node:test';
import assert from 'node:assert/strict';
import { runControlledRemoteProbe } from '../../src/operations/controlled-remote-probe.js';

function env(overrides = {}) {
  return {
    BETPRO_FEED_PROVIDER: 'api-football',
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_API_FOOTBALL_KEY: 'EXAMPLE_ONLY_NON_SECRET',
    ...overrides
  };
}

function response(status = 200, body = '{"ok":true}') {
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

test('remote confirmation is mandatory', async () => {
  let called = false;
  const result = await runControlledRemoteProbe(env(), {}, {
    fetcher: async () => { called = true; return response(); }
  });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes('REMOTE_CONFIRMATION_REQUIRED'));
  assert.equal(called, false);
  assert.equal(result.remote.called, false);
});

test('successful api-football probe is auditable and has no effects', async () => {
  let requestUrl = null;
  let requestOptions = null;
  const result = await runControlledRemoteProbe(env(), { confirmRemote: true }, {
    fetcher: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return response(200, '{"response":{"requests":{"current":1}}}');
    }
  });
  assert.equal(result.ready, true);
  assert.equal(result.provider, 'api-football');
  assert.equal(result.endpoint, 'https://v3.football.api-sports.io/status');
  assert.equal(result.remote.called, true);
  assert.equal(result.remote.ok, true);
  assert.equal(result.remote.status, 200);
  assert.equal(result.kvWritten, false);
  assert.equal(result.externalEffectsExecuted, false);
  assert.equal(result.secretsExposed, false);
  assert.equal(requestUrl, 'https://v3.football.api-sports.io/status');
  assert.equal(requestOptions.method, 'GET');
  assert.equal(requestOptions.redirect, 'error');
  assert.equal(result.safety.telegram, false);
  assert.equal(result.safety.betting, false);
});

test('provider rejection is an explicit blocker', async () => {
  const result = await runControlledRemoteProbe(env(), { confirmRemote: true }, {
    fetcher: async () => response(401, '{"message":"unauthorized"}')
  });
  assert.equal(result.ready, false);
  assert.equal(result.remote.status, 401);
  assert.ok(result.blockers.includes('REMOTE_PROVIDER_REJECTED'));
});

test('disabled provider prevents any network call', async () => {
  let called = false;
  const result = await runControlledRemoteProbe(env({ BETPRO_FEED_PROVIDER_ENABLED: 'false' }), { confirmRemote: true }, {
    fetcher: async () => { called = true; return response(); }
  });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes('FEED_PROVIDER_DISABLED'));
  assert.equal(called, false);
});

test('generic provider requires an endpoint', async () => {
  const result = await runControlledRemoteProbe(env({
    BETPRO_FEED_PROVIDER: 'generic',
    BETPRO_GENERIC_FEED_URL: '',
    BETPRO_GENERIC_FEED_TOKEN: 'EXAMPLE_ONLY_NON_SECRET'
  }), { confirmRemote: true }, { fetcher: async () => response() });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes('FEED_PROVIDER_ENDPOINT_MISSING'));
});

test('secrets are not exposed in the result endpoint', async () => {
  const exampleCredential = 'EXAMPLE_ONLY_NON_SECRET';
  const result = await runControlledRemoteProbe(env({
    BETPRO_FEED_PROVIDER: 'the-odds-api',
    BETPRO_THE_ODDS_API_KEY: exampleCredential
  }), { confirmRemote: true }, { fetcher: async () => response() });
  assert.equal(result.ready, true);
  assert.equal(result.endpoint, 'https://api.the-odds-api.com/v4/sports/');
  assert.equal(JSON.stringify(result).includes(exampleCredential), false);
});
