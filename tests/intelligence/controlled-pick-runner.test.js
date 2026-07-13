import test from 'node:test';
import assert from 'node:assert/strict';
import { runControlledPickPipeline } from '../../src/intelligence/controlled-pick-runner.js';

function history(id, outcome = 'won', overrides = {}) {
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
    dataQualityScore: 92,
    ...overrides
  };
}

const candidate = {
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
};

function run(overrides = {}) {
  return runControlledPickPipeline({
    mode: 'fixture',
    candidate,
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
  });
}

test('fixture runner executes the complete pipeline without external effects', () => {
  const result = run();
  assert.equal(result.ready, true);
  assert.equal(result.status, 'PENDING_HUMAN_REVIEW');
  assert.equal(result.stages.inputAccepted, true);
  assert.equal(result.stages.memoriesNormalized, 5);
  assert.equal(result.stages.dataReliabilityPassed, true);
  assert.equal(result.stages.committeePassed, true);
  assert.equal(result.stages.proposalBuilt, true);
  assert.equal(result.proposal.humanReviewRequired, true);
  assert.equal(result.trace.externalProviderCalled, false);
  assert.equal(result.trace.kvWritten, false);
  assert.equal(result.externalEffectsExecuted, false);
  assert.equal(result.safety.telegram, false);
  assert.equal(result.safety.betting, false);
});

test('runner refuses non-fixture mode', () => {
  const result = run({ mode: 'remote' });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes('FIXTURE_MODE_REQUIRED'));
  assert.equal(result.externalEffectsExecuted, false);
});

test('unverified historical rows are discarded and cannot inflate the sample', () => {
  const rows = [history('1'), history('2'), history('3'), history('4'), history('5', 'won', { bet365Verified: false })];
  const result = run({ historicalRows: rows });
  assert.equal(result.stages.memoriesNormalized, 4);
  assert.ok(result.blockers.includes('HISTORICAL_SAMPLE_INSUFFICIENT'));
  assert.equal(result.ready, false);
});

test('data reliability veto stops the complete pipeline', () => {
  const result = run({ providerAgreementScore: 40 });
  assert.equal(result.stages.dataReliabilityPassed, false);
  assert.equal(result.stages.committeePassed, false);
  assert.ok(result.blockers.includes('PROVIDER_DISAGREEMENT'));
  assert.equal(result.proposal.proposalId, null);
});

test('missing candidate and history are explicit runner blockers', () => {
  const result = runControlledPickPipeline({ mode: 'fixture', candidate: {}, historicalRows: [] });
  assert.ok(result.blockers.includes('CANDIDATE_REQUIRED'));
  assert.ok(result.blockers.includes('HISTORICAL_ROWS_REQUIRED'));
  assert.equal(result.ready, false);
});
