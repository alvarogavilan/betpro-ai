import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFantasyRequest } from '../src/fantasy/fantasy-manager-http.js';

const env = { BETPRO_FANTASY_ACCESS_KEY: 'private-test-key' };

async function privateCookie() {
  const response = await handleFantasyRequest(new Request('https://betpro.test/api/fantasy/private-login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ accessKey: 'private-test-key' })
  }), env);
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';')[0];
}

test('does not intercept non-fantasy BetPro routes', async () => {
  const response = await handleFantasyRequest(new Request('https://betpro.test/api/operations/pick-status'), env);
  assert.equal(response, null);
});

test('fantasy UI exposes only a private login screen without a session', async () => {
  const response = await handleFantasyRequest(new Request('https://betpro.test/fantasy'), env);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /ÁREA PRIVADA/);
  assert.doesNotMatch(html, /Tu director deportivo diario/);
});

test('private fantasy status is standard-only and keeps writes disabled', async () => {
  const cookie = await privateCookie();
  const response = await handleFantasyRequest(new Request('https://betpro.test/api/fantasy/status', { headers: { cookie } }), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.mode, 'STANDARD');
  assert.equal(body.private, true);
  assert.equal(body.writesEnabled, false);
  assert.ok(!body.capabilities.some(item => item.includes('CAPTAIN') || item.includes('PREMIUM')));
});
