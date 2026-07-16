import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLiveSignalEvidence } from '../../src/live/live-signal-evidence-gate.js';

const valid = {
  live: true,
  minute: 67,
  observedAt: '2026-07-16T06:40:00.000Z',
  market: 'total_goals_over_2_5',
  selection: 'over',
  stats: { shots: 15, shotsOnTarget: 7, dangerousAttacks: 42, corners: 8 },
  sportsThesis: 'El ritmo ofensivo, los tiros a puerta y la presión sostenida respaldan que el partido mantenga producción de ocasiones.'
};

test('allows a fresh live signal to reach the committee only', () => {
  const result = evaluateLiveSignalEvidence(valid, '2026-07-16T06:40:45.000Z');
  assert.equal(result.approved, true);
  assert.equal(result.state, 'LIVE_SIGNAL_READY_FOR_COMMITTEE');
  assert.equal(result.safety.committeeRequired, true);
  assert.equal(result.safety.humanReviewRequired, true);
  assert.equal(result.safety.dryRun, true);
  assert.equal(result.safety.externalEffectsAllowed, false);
});

test('blocks stale or evidence-free live signals', () => {
  const result = evaluateLiveSignalEvidence({
    ...valid,
    observedAt: '2026-07-16T06:35:00.000Z',
    stats: {},
    sportsThesis: 'Parece interesante.'
  }, '2026-07-16T06:40:45.000Z');

  assert.equal(result.approved, false);
  assert.ok(result.blockers.includes('LIVE_EVIDENCE_STALE'));
  assert.ok(result.blockers.includes('LIVE_STATS_REQUIRED'));
  assert.ok(result.blockers.includes('SPORTING_THESIS_REQUIRED'));
});

test('blocks every external-effect request', () => {
  const result = evaluateLiveSignalEvidence({ ...valid, telegramSend: true }, '2026-07-16T06:40:45.000Z');
  assert.equal(result.approved, false);
  assert.ok(result.blockers.includes('EXTERNAL_EFFECTS_DISABLED'));
});
