const test = require('node:test');
const assert = require('node:assert/strict');
const { buildMatchDossier, buildCommitteeDecision } = require('../../src/intelligence/match-dossier');
const { publishabilityGate } = require('../../src/orchestration/pick-pipeline-orchestrator');

function baseEvent(overrides = {}) {
  const now = Date.now();
  return {
    eventId: 'evt-committee-1',
    sport: 'football',
    competition: 'La Liga',
    homeTeam: 'Real Betis',
    awayTeam: 'Villarreal',
    kickoff: new Date(now + 4 * 60 * 60 * 1000).toISOString(),
    status: 'PRE_MATCH',
    market: 'total_goals_over_2_5',
    selection: 'over',
    metricsSource: { mode: 'market_consensus_v1' },
    availableOdds: [{ bookmaker: 'Bet365', decimalOdd: 1.92, quoteTimestamp: new Date(now - 30_000).toISOString() }],
    historicalContext: { homeLast10: 7, awayLast10: 6, sampleSize: 20 },
    sportingAnalysis: {
      source: 'api-football',
      homeForm: { matches: 5, wins: 3, draws: 1, losses: 1 },
      awayForm: { matches: 5, wins: 2, draws: 2, losses: 1 }
    },
    marketAnalysis: {
      source: 'observable_market_consensus_and_bet365',
      market: 'total_goals_over_2_5',
      selection: 'over',
      bookmakerCount: 8,
      consensusProbabilityPct: 56,
      fairOdd: 1.79,
      bet365Reference: {
        bookmaker: 'Bet365',
        decimalOdd: 1.92,
        quoteTimestamp: new Date(now - 30_000).toISOString()
      }
    },
    sportingThesis: 'La selección over 2,5 goles se apoya en cinco partidos recientes de cada equipo y un contexto táctico favorable a un partido abierto.',
    risks: ['Una alineación conservadora podría reducir el ritmo inicial.'],
    ...overrides
  };
}

test('committee vetoes a remote pick without persistent historical evidence', () => {
  const decision = buildCommitteeDecision(baseEvent({ historicalContext: null }));
  assert.equal(decision.approved, false);
  assert.ok(decision.vetoes.includes('historical'));
  assert.ok(decision.missingEvidence.includes('historical'));
});

test('committee vetoes a candidate that does not document material risks', () => {
  const decision = buildCommitteeDecision(baseEvent({ risks: [] }));
  assert.equal(decision.approved, false);
  assert.ok(decision.vetoes.includes('devils_advocate'));
});

test('same-day prematch candidate passes only with full aligned evidence and Bet365 quote', () => {
  const event = baseEvent();
  const gate = publishabilityGate(event);
  assert.equal(gate.allowed, true);
  assert.equal(gate.dossier.committee.approved, true);
  assert.equal(gate.dossier.mode, 'PRE_MATCH');
});

test('live candidate requires current live evidence in addition to all other departments', () => {
  const rejected = publishabilityGate(baseEvent({ status: 'IN_PROGRESS', liveStats: null }));
  assert.equal(rejected.allowed, false);
  assert.ok(rejected.blockers.includes('COMMITTEE_VETO_LIVE'));

  const approved = publishabilityGate(baseEvent({
    status: 'IN_PROGRESS',
    liveStats: { minute: 64, shots: [15, 5], shotsOnTarget: [7, 2], corners: [8, 1], momentum: 'home' }
  }));
  assert.equal(approved.allowed, true);
  assert.equal(approved.dossier.committee.mode, 'LIVE');
});

test('match dossier preserves auditable selection-specific departmental evidence', () => {
  const dossier = buildMatchDossier(baseEvent());
  assert.equal(dossier.model, 'match-dossier-v2');
  assert.equal(dossier.committee.model, 'betpro-committee-v2');
  assert.equal(dossier.committee.votes.length, 6);
  assert.equal(dossier.evidence.historical.sampleSize, 20);
  assert.equal(dossier.market, 'total_goals_over_2_5');
  assert.equal(dossier.selection, 'over');
});

// 2026-09-14 (explicit CEO request: "fortalecer el laboratorio de pruebas... que aporte más
// seguridad"). backtest_confidence must never block a real pick just because the ensemble backtest
// (football-backtest-ensemble.js) hasn't gotten to that market/competition yet -- a partial
// rollout must read as "not yet measured", never as a manufactured pass or fail.
test('backtest_confidence approves when no ensemble data has ever been attached (partial rollout is never a silent block)', () => {
  const decision = buildCommitteeDecision(baseEvent());
  const vote = decision.votes.find(v => v.department === 'backtest_confidence');
  assert.equal(vote.approved, true);
  assert.equal(vote.veto, false);
  assert.equal(decision.approved, true);
});

test('backtest_confidence approves when the ensemble has never measured this exact market/competition', () => {
  const decision = buildCommitteeDecision(baseEvent({ backtestConfidence: { covered: false } }));
  const vote = decision.votes.find(v => v.department === 'backtest_confidence');
  assert.equal(vote.approved, true);
});

test('backtest_confidence approves when the ensemble is covered but has not yet reached its minimum real sample', () => {
  const decision = buildCommitteeDecision(baseEvent({ backtestConfidence: { covered: true, evidenceReady: false, ensembleConfirmed: false } }));
  const vote = decision.votes.find(v => v.department === 'backtest_confidence');
  assert.equal(vote.approved, true);
});

test('backtest_confidence approves when every independent model variant confirms real historical calibration above chance', () => {
  const decision = buildCommitteeDecision(baseEvent({ backtestConfidence: { covered: true, evidenceReady: true, ensembleConfirmed: true } }));
  const vote = decision.votes.find(v => v.department === 'backtest_confidence');
  assert.equal(vote.approved, true);
  assert.equal(decision.approved, true);
});

test('backtest_confidence VETOES only once there is real, sufficient sample and the variants do not unanimously agree', () => {
  const decision = buildCommitteeDecision(baseEvent({ backtestConfidence: { covered: true, evidenceReady: true, ensembleConfirmed: false } }));
  const vote = decision.votes.find(v => v.department === 'backtest_confidence');
  assert.equal(vote.approved, false);
  assert.equal(vote.veto, true);
  assert.equal(decision.approved, false);
  assert.ok(decision.vetoes.includes('backtest_confidence'));
});
