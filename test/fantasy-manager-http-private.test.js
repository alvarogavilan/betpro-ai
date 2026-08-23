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

test('authorized private dashboard exposes evidence behind decisions', async () => {
  const cookie = await privateCookie();
  const response = await handleFantasyRequest(new Request('https://betpro.test/fantasy', { headers: { cookie } }), env);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Tu director deportivo diario/);
  assert.match(html, /Tendencia oficial 1\/3\/7 días/);
  assert.match(html, /Últimas jornadas cerradas/);
  assert.match(html, /Titularidad conservadora/);
  assert.match(html, /Rival \+ puesto en tu liga/);
  assert.match(html, /Distancia líder/);
  assert.match(html, /XI recomendado · evidencia jugador a jugador/);
  assert.doesNotMatch(html, /CAPTAIN|PREMIUM/i);
});

test('private fantasy status is standard-only, advertises read capabilities and keeps writes disabled', async () => {
  const cookie = await privateCookie();
  const response = await handleFantasyRequest(new Request('https://betpro.test/api/fantasy/status', { headers: { cookie } }), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.mode, 'STANDARD');
  assert.equal(body.private, true);
  assert.equal(body.writesEnabled, false);
  assert.ok(body.capabilities.includes('OFFICIAL_MARKET_TRENDS'));
  assert.ok(body.capabilities.includes('RECENT_FORM'));
  assert.ok(body.capabilities.includes('JORNADA_CONTEXT'));
  assert.ok(body.capabilities.includes('STARTING_PROBABILITY'));
  assert.ok(body.capabilities.includes('PRIVATE_LEAGUE_RACE_CONTEXT'));
  assert.ok(!body.capabilities.some(item => item.includes('CAPTAIN') || item.includes('PREMIUM')));
});
