import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFootballMemoryRecord } from '../../src/intelligence/football-memory-engine.js';
import { handleInternalPickProposalAdmin } from '../../src/operations/internal-pick-proposal-admin.js';

function token() { return ['unit', 'test', 'admin', 'credential'].join('-'); }
function request(options = {}) {
  return new Request('https://betpro.test/api/admin/picks/propose', options);
}
function memory(id, outcome = 'won') {
  return buildFootballMemoryRecord({
    fixtureId: id,
    competitionId: 'api-football:league:357',
    market: 'over-2.5',
    minute: 62,
    scoreHome: 1,
    scoreAway: 0,
    shotsHome: 12,
    shotsAway: 7,
    shotsOnTargetHome: 5,
    shotsOnTargetAway: 2,
    xgHome: 1.45,
    xgAway: 0.62,
    odds: 1.92,
    outcome,
    bet365Verified: true,
    dataQualityScore: 92
  });
}

const candidate = {
  fixtureId: 'fixture-1',
  competitionId: 'api-football:league:357',
  market: 'over-2.5',
  selection: 'over-2.5',
  minute: 64,
  scoreHome: 1,
  scoreAway: 0,
  shotsHome: 13,
  shotsAway: 7,
  shotsOnTargetHome: 5,
  shotsOnTargetAway: 2,
  xgHome: 1.52,
  xgAway: 0.66,
  odds: 1.9,
  bet365Verified: true,
  liveMode: true,
  observedAt: '2026-07-13T17:29:30.000Z'
};

const payload = {
  candidate,
  memories: [memory('1'), memory('2'), memory('3'), memory('4'), memory('5', 'lost')],
  sportsThesis: 'El ritmo ofensivo, los tiros a puerta y el xG sostienen una expectativa razonable de otro gol.',
  dataQualityScore: 90,
  minimumSample: 5,
  minimumWinRate: 60,
  now: '2026-07-13T17:30:00.000Z'
};

test('route requires configured admin authentication', async () => {
  const response = await handleInternalPickProposalAdmin(request({ method: 'POST' }), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'admin_token_not_configured');
});

test('valid evidence returns only a pending human-review proposal', async () => {
  const adminToken = token();
  const response = await handleInternalPickProposalAdmin(request({
    method: 'POST',
    headers: { 'x-admin-token': adminToken, 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  }), { BETPRO_ADMIN_TOKEN: adminToken });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.proposal.status, 'PENDING_HUMAN_REVIEW');
  assert.equal(body.proposal.humanDecision, null);
  assert.equal(body.persisted, false);
  assert.equal(body.published, false);
  assert.equal(body.executed, false);
  assert.equal(body.safety.telegram, false);
  assert.equal(body.safety.x, false);
  assert.equal(body.safety.betting, false);
  assert.equal(body.safety.payments, false);
});

test('blocked evidence returns conflict without side effects', async () => {
  const adminToken = token();
  const response = await handleInternalPickProposalAdmin(request({
    method: 'POST',
    headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ...payload, candidate: { ...candidate, bet365Verified: false } })
  }), { BETPRO_ADMIN_TOKEN: adminToken });

  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.proposal.status, 'BLOCKED');
  assert.ok(body.proposal.blockers.includes('BET365_MARKET_REQUIRED'));
  assert.equal(body.published, false);
  assert.equal(body.executed, false);
});

test('route rejects GET and malformed JSON', async () => {
  const adminToken = token();
  const getResponse = await handleInternalPickProposalAdmin(request({
    method: 'GET',
    headers: { 'x-admin-token': adminToken }
  }), { BETPRO_ADMIN_TOKEN: adminToken });
  assert.equal(getResponse.status, 405);

  const invalidResponse = await handleInternalPickProposalAdmin(request({
    method: 'POST',
    headers: { 'x-admin-token': adminToken, 'content-type': 'application/json' },
    body: '{'
  }), { BETPRO_ADMIN_TOKEN: adminToken });
  assert.equal(invalidResponse.status, 400);
});
