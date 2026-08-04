import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFootballMemoryRecord } from '../../src/intelligence/football-memory-engine.js';
import { handleInternalPickAdmin } from '../../src/operations/internal-pick-admin.js';
import { criticalWindowActive } from '../../src/intelligence/api-football-priority-reservation.js';

class MemoryKV {
  constructor(){ this.map = new Map(); }
  async get(key,options){ const raw=this.map.get(key) ?? null; return options?.type==='json'&&raw?JSON.parse(raw):raw; }
  async put(key,value){ this.map.set(key,value); }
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

const body = {
  candidate: {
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
  },
  memories: [memory('1'), memory('2'), memory('3'), memory('4'), memory('5', 'lost')],
  sportsThesis: 'El ritmo ofensivo, los tiros a puerta y el xG sostienen una expectativa razonable de otro gol.',
  dataQualityScore: 90,
  providerAgreementScore: 90,
  historicalQualityScore: 88,
  minimumReliabilityScore: 75,
  minimumSample: 5,
  minimumWinRate: 60,
  now: '2026-07-13T17:30:00.000Z'
};

function request(token = 'test', payload = body, method = 'POST', path = '/api/admin/picks/proposals/build') {
  return new Request(`https://example.com${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-admin-token': token
    },
    body: method === 'POST' ? JSON.stringify(payload) : undefined
  });
}

test('admin token is mandatory', async () => {
  const response = await handleInternalPickAdmin(request('wrong'), { BETPRO_ADMIN_TOKEN: 'test' });
  const result = await response.json();
  assert.equal(response.status, 401);
  assert.equal(result.error, 'unauthorized');
  assert.equal(result.externalEffectsExecuted, undefined);
});

test('valid evidence returns only a pending human-review proposal', async () => {
  const response = await handleInternalPickAdmin(request(), { BETPRO_ADMIN_TOKEN: 'test' });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.ok, true);
  assert.equal(result.proposal.status, 'PENDING_HUMAN_REVIEW');
  assert.equal(result.proposal.dataReliability.reliable, true);
  assert.equal(result.proposal.committee.votes.dataReliabilityOfficer, 'APPROVE');
  assert.equal(result.proposal.humanDecision, null);
  assert.equal(result.proposal.publicationAuthorized, false);
  assert.equal(result.proposal.executionAuthorized, false);
  assert.equal(result.externalEffectsExecuted, false);
  assert.equal(result.safety.telegram, false);
  assert.equal(result.safety.betting, false);
});

test('data reliability blockers return an auditable 422 response', async () => {
  const blocked = structuredClone(body);
  blocked.providerAgreementScore = 40;
  const response = await handleInternalPickAdmin(request('test', blocked), { BETPRO_ADMIN_TOKEN: 'test' });
  const result = await response.json();
  assert.equal(response.status, 422);
  assert.equal(result.ok, false);
  assert.equal(result.proposal.status, 'BLOCKED');
  assert.ok(result.proposal.blockers.includes('PROVIDER_DISAGREEMENT'));
  assert.ok(result.proposal.blockers.includes('DATA_RELIABILITY_VETO'));
  assert.equal(result.externalEffectsExecuted, false);
});

test('committee blockers return an auditable 422 response', async () => {
  const blocked = structuredClone(body);
  blocked.candidate.bet365Verified = false;
  const response = await handleInternalPickAdmin(request('test', blocked), { BETPRO_ADMIN_TOKEN: 'test' });
  const result = await response.json();
  assert.equal(response.status, 422);
  assert.equal(result.ok, false);
  assert.equal(result.proposal.status, 'BLOCKED');
  assert.ok(result.proposal.blockers.includes('BET365_MARKET_REQUIRED'));
  assert.equal(result.externalEffectsExecuted, false);
});

test('protected fixture route runs the full pipeline without external effects', async () => {
  const fixtureBody = { ...body, historicalRows: body.memories };
  delete fixtureBody.memories;
  const response = await handleInternalPickAdmin(
    request('test', fixtureBody, 'POST', '/api/admin/picks/proposals/run-fixture'),
    { BETPRO_ADMIN_TOKEN: 'test' }
  );
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.ok, true);
  assert.equal(result.run.ready, true);
  assert.equal(result.run.stages.memoriesNormalized, 5);
  assert.equal(result.run.trace.externalProviderCalled, false);
  assert.equal(result.run.trace.kvWritten, false);
  assert.equal(result.externalEffectsExecuted, false);
});

test('fixture route returns 422 with full trace when a veto occurs', async () => {
  const fixtureBody = { ...body, historicalRows: body.memories, providerAgreementScore: 30 };
  delete fixtureBody.memories;
  const response = await handleInternalPickAdmin(
    request('test', fixtureBody, 'POST', '/api/admin/picks/proposals/run-fixture'),
    { BETPRO_ADMIN_TOKEN: 'test' }
  );
  const result = await response.json();
  assert.equal(response.status, 422);
  assert.equal(result.ok, false);
  assert.ok(result.run.blockers.includes('PROVIDER_DISAGREEMENT'));
  assert.equal(result.run.externalEffectsExecuted, false);
});

// 2026-08-04 (issue #837 follow-through): a manual, zero-provider-call reservation trigger, so a
// true isolated-window API-Football diagnostic can be taken with the LIVE lane (governed radar
// scan and the legacy scanAndCacheMatches cron cycle) known to be deferring for the duration.
test('reserve-quiet-window activates the shared priority reservation with zero provider calls', async () => {
  const kv = new MemoryKV();
  const originalFetch = global.fetch;
  global.fetch = () => { throw new Error('reserve-quiet-window must never call fetch'); };
  try {
    const response = await handleInternalPickAdmin(
      request('test', {}, 'POST', '/api/admin/picks/reserve-quiet-window'),
      { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: kv }
    );
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.ok, true);
    assert.equal(result.reservation.reserved, true);
    assert.equal(result.externalEffectsExecuted, false);
    assert.equal(await criticalWindowActive({ LIVE_KV: kv }, Date.now()), true);
  } finally { global.fetch = originalFetch; }
});

test('reserve-quiet-window accepts a custom ttlMs', async () => {
  const kv = new MemoryKV();
  const now = Date.parse('2026-08-04T22:00:00.000Z');
  const response = await handleInternalPickAdmin(
    request('test', { ttlMs: 180_000 }, 'POST', '/api/admin/picks/reserve-quiet-window'),
    { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: kv }
  );
  const result = await response.json();
  assert.equal(result.ok, true);
  assert.ok(await criticalWindowActive({ LIVE_KV: kv }, now));
});

test('reserve-quiet-window rejects unauthorized requests without reserving anything', async () => {
  const kv = new MemoryKV();
  const response = await handleInternalPickAdmin(
    request('wrong', {}, 'POST', '/api/admin/picks/reserve-quiet-window'),
    { BETPRO_ADMIN_TOKEN: 'test', LIVE_KV: kv }
  );
  assert.equal(response.status, 401);
  assert.equal(await criticalWindowActive({ LIVE_KV: kv }, Date.now()), false);
});

test('GET cannot build or run proposals', async () => {
  const buildResponse = await handleInternalPickAdmin(request('test', body, 'GET'), { BETPRO_ADMIN_TOKEN: 'test' });
  const runResponse = await handleInternalPickAdmin(
    request('test', body, 'GET', '/api/admin/picks/proposals/run-fixture'),
    { BETPRO_ADMIN_TOKEN: 'test' }
  );
  assert.equal(buildResponse.status, 405);
  assert.equal(runResponse.status, 405);
});
