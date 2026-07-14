const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCommitteeDecision, buildMatchDossier } = require('../../src/intelligence/match-dossier');

function validEvent(overrides = {}) {
  return {
    eventId: 'fixture-1',
    status: 'PRE_MATCH',
    homeTeam: 'Zhejiang',
    awayTeam: 'Qingdao Hainiu FC',
    market: 'match_winner',
    selection: 'away',
    historicalContext: { source: 'api-football', headToHead: { matches: 2 } },
    sportingAnalysis: {
      source: 'api-football',
      homeForm: { matches: 5, wins: 3 },
      awayForm: { matches: 5, wins: 2 }
    },
    marketAnalysis: {
      market: 'match_winner',
      selection: 'away',
      bet365Reference: { bookmaker: 'Bet365', decimalOdd: 6.25 }
    },
    sportingThesis: 'La selección away se apoya en cinco partidos recientes de cada equipo y dos enfrentamientos directos reales.',
    risks: ['La cuota alta implica una probabilidad de acierto reducida y una varianza elevada.'],
    ...overrides
  };
}

test('approves only when historical, sporting and market evidence are non-empty and selection-specific', () => {
  const decision = buildCommitteeDecision(validEvent());
  assert.equal(decision.approved, true);
  assert.deepEqual(decision.vetoes, []);
  assert.deepEqual(decision.missingEvidence, []);
});

test('vetoes a reused home dossier for an away candidate', () => {
  const decision = buildCommitteeDecision(validEvent({
    marketAnalysis: {
      market: 'match_winner',
      selection: 'home',
      bet365Reference: { bookmaker: 'Bet365', decimalOdd: 1.42 }
    },
    sportingThesis: 'La selección home se apoya en cinco partidos recientes de cada equipo y dos enfrentamientos directos reales.'
  }));
  assert.equal(decision.approved, false);
  assert.ok(decision.vetoes.includes('sporting'));
  assert.ok(decision.vetoes.includes('market'));
  assert.ok(decision.missingEvidence.includes('sporting'));
  assert.ok(decision.missingEvidence.includes('market'));
});

test('vetoes present but empty historical and sporting samples', () => {
  const event = validEvent({
    historicalContext: { source: 'api-football', headToHead: { matches: 0 } },
    sportingAnalysis: {
      source: 'api-football',
      homeForm: { matches: 0 },
      awayForm: { matches: 0 }
    }
  });
  const dossier = buildMatchDossier(event);
  assert.equal(dossier.committee.approved, false);
  assert.ok(dossier.committee.vetoes.includes('historical'));
  assert.ok(dossier.committee.vetoes.includes('sporting'));
  assert.equal(dossier.market, 'match_winner');
  assert.equal(dossier.selection, 'away');
});

test('live mode still requires non-empty live statistics', () => {
  const decision = buildCommitteeDecision(validEvent({ status: 'LIVE', liveStats: {} }));
  assert.equal(decision.approved, false);
  assert.ok(decision.vetoes.includes('live'));
  assert.ok(decision.missingEvidence.includes('live'));
});