import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateFirstPickReadiness } from '../../src/operations/first-pick-readiness.js';

function kv() {
  return { async get() { return null; }, async put() {} };
}

function env(overrides = {}) {
  return {
    LIVE_KV: kv(),
    BETPRO_ADMIN_TOKEN: ['unit', 'test', 'admin', 'credential'].join('-'),
    BETPRO_FEED_PROVIDER: 'api-football',
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_API_FOOTBALL_KEY: ['unit', 'test', 'provider', 'credential'].join('-'),
    BETPRO_ODDS_API_IO_KEY: ['unit', 'test', 'odds', 'credential'].join('-'),
    BETPRO_CONTEXT_FEED_URL: 'https://context.example.test/feed',
    BETPRO_CONTEXT_ALLOWED_PUBLISHERS: 'official,wire',
    BETPRO_TELEGRAM_ENABLED: 'false',
    BETPRO_X_ENABLED: 'false',
    BETPRO_BETTING_ENABLED: 'false',
    BETPRO_PAYMENTS_ENABLED: 'false',
    ...overrides
  };
}

function history(id, outcome = 'won') {
  return {
    fixtureId: id,
    competitionId: 'api-football:league:357',
    market: 'over-2.5',
    selection: 'over-2.5',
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
  };
}

function fixture(overrides = {}) {
  return {
    candidate: {
      fixtureId: 'fixture-live-1',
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
      observedAt: '2026-07-13T18:49:30.000Z'
    },
    historicalRows: [history('1'), history('2'), history('3'), history('4'), history('5', 'lost')],
    sportsThesis: 'El ritmo ofensivo, los tiros a puerta y el xG sostienen una expectativa razonable de otro gol.',
    dataQualityScore: 90,
    providerAgreementScore: 90,
    historicalQualityScore: 88,
    minimumReliabilityScore: 75,
    minimumSample: 5,
    minimumWinRate: 60,
    now: '2026-07-13T18:50:00.000Z',
    ...overrides
  };
}

test('configuration and fixture readiness can reach ready without external effects', () => {
  const result = evaluateFirstPickReadiness(env(), { fixture: fixture() });
  assert.equal(result.ready, true);
  assert.deepEqual(result.blockers, []);
  assert.equal(result.fixtureRun.status, 'PENDING_HUMAN_REVIEW');
  assert.equal(result.external.providerCalled, false);
  assert.equal(result.external.kvWritten, false);
  assert.equal(result.safety.humanReviewRequired, true);
});

test('missing bindings, credentials and disabled provider are explicit blockers', () => {
  const result = evaluateFirstPickReadiness({}, {});
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes('LIVE_KV_MISSING'));
  assert.ok(result.blockers.includes('BETPRO_ADMIN_TOKEN_MISSING'));
  assert.ok(result.blockers.includes('FEED_PROVIDER_UNSUPPORTED'));
  assert.ok(result.blockers.includes('FEED_PROVIDER_DISABLED'));
  assert.ok(result.blockers.includes('FEED_PROVIDER_CREDENTIAL_MISSING'));
  assert.ok(result.blockers.includes('BET365_CREDENTIAL_MISSING'));
  assert.ok(result.blockers.includes('CONTEXT_FEED_URL_MISSING'));
  assert.ok(result.blockers.includes('CONTEXT_FEED_ALLOWLIST_MISSING'));
});

test('unsafe external feature flags block first-pick readiness', () => {
  const result = evaluateFirstPickReadiness(env({ BETPRO_TELEGRAM_ENABLED: 'true', BETPRO_BETTING_ENABLED: 'true' }));
  assert.ok(result.blockers.includes('TELEGRAM_MUST_REMAIN_DISABLED'));
  assert.ok(result.blockers.includes('BETTING_MUST_REMAIN_DISABLED'));
  assert.equal(result.ready, false);
});

test('fixture pipeline blockers are preserved in readiness', () => {
  const blocked = fixture();
  blocked.candidate.bet365Verified = false;
  const result = evaluateFirstPickReadiness(env(), { fixture: blocked });
  assert.ok(result.blockers.includes('BET365_MARKET_REQUIRED'));
  assert.equal(result.fixtureRun.ready, false);
  assert.equal(result.ready, false);
});

test('readiness never exposes configured credential values', () => {
  const configured = env();
  const result = evaluateFirstPickReadiness(configured, {});
  assert.equal(result.secretsExposed, false);
  assert.equal(JSON.stringify(result).includes(configured.BETPRO_API_FOOTBALL_KEY), false);
  assert.equal(JSON.stringify(result).includes(configured.BETPRO_ADMIN_TOKEN), false);
  assert.equal(JSON.stringify(result).includes(configured.BETPRO_ODDS_API_IO_KEY), false);
});
