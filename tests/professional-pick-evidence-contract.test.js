import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateProfessionalPickEvidence,
  rankEligibleMarketCandidates
} from '../src/picks/professional-pick-evidence-contract.js';

function market(marketName, edge, confidence = 0.8) {
  return {
    market: marketName,
    modelProbability: 0.58,
    impliedProbability: 0.52,
    edge,
    confidence
  };
}

function professionalCandidate() {
  return {
    live: false,
    odds: 1.91,
    edge: 0.06,
    bet365Verified: true,
    sportsThesis: 'El candidato se apoya en una muestra estable de temporada, rendimiento separado por localía, rivales comparables y volumen ofensivo sostenido. La selección conserva valor frente al precio Bet365 y se invalida si las alineaciones reducen de forma material la capacidad ofensiva prevista.',
    evidence: {
      historical: {
        homeRecent: { sampleSize: 20 },
        awayRecent: { sampleSize: 20 },
        homeAtHome: { sampleSize: 10 },
        awayAway: { sampleSize: 10 },
        comparableOpponents: { sampleSize: 8 },
        homeSeason: { sampleSize: 30 },
        awaySeason: { sampleSize: 30 },
        headToHead: { sampleSize: 4 }
      }
    },
    marketCandidates: [
      market('totals', 0.06),
      market('btts', 0.035),
      market('asian_handicap', 0.03),
      market('double_chance', 0.025),
      market('corners', 0.02),
      market('cards', 0.015),
      market('team_totals', 0.028),
      market('first_half', 0.018)
    ],
    discardedMarkets: [
      { market: 'btts', reason: 'La dependencia de conversión visitante empeora la relación entre riesgo y precio.' },
      { market: 'corners', reason: 'La línea exige un ritmo de saques de esquina superior al observado ante rivales similares.' },
      { market: 'double_chance', reason: 'La protección adicional reduce demasiado la cuota y elimina el margen estadístico disponible.' }
    ]
  };
}

test('rejects the five-match generic 1X2 pattern', () => {
  const candidate = professionalCandidate();
  candidate.odds = 5.5;
  candidate.edge = 0.01;
  candidate.sportsThesis = 'Solo se revisaron cinco partidos recientes.';
  candidate.evidence.historical = {
    homeRecent: { sampleSize: 5 },
    awayRecent: { sampleSize: 5 },
    homeAtHome: { sampleSize: 3 },
    awayAway: { sampleSize: 3 },
    comparableOpponents: { sampleSize: 0 },
    homeSeason: { sampleSize: 5 },
    awaySeason: { sampleSize: 5 }
  };
  candidate.marketCandidates = [market('match_winner', 0.01)];
  candidate.discardedMarkets = [];

  const result = evaluateProfessionalPickEvidence(candidate);

  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('HOME_STABLE_SAMPLE_REQUIRED'));
  assert.ok(result.blockers.includes('AWAY_STABLE_SAMPLE_REQUIRED'));
  assert.ok(result.blockers.includes('MARKET_PORTFOLIO_TOO_SMALL'));
  assert.ok(result.blockers.includes('MARKET_FAMILY_DIVERSITY_REQUIRED'));
  assert.ok(result.blockers.includes('PREMATCH_ODDS_OUTSIDE_QUALITY_RANGE'));
  assert.ok(result.blockers.includes('MINIMUM_EDGE_NOT_MET'));
});

test('accepts a diversified and quantified professional candidate', () => {
  const result = evaluateProfessionalPickEvidence(professionalCandidate());
  assert.equal(result.ok, true);
  assert.deepEqual(result.blockers, []);
  assert.equal(result.diagnostics.marketCandidates, 8);
  assert.ok(result.diagnostics.marketFamilies.includes('goals'));
  assert.ok(result.diagnostics.marketFamilies.includes('handicap'));
});

test('ranks markets by positive edge adjusted for confidence', () => {
  const ranked = rankEligibleMarketCandidates([
    market('totals', 0.05, 0.9),
    market('btts', 0.07, 0.5),
    market('corners', -0.02, 0.9),
    { market: 'cards', edge: 0.08 }
  ]);

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].market, 'totals');
  assert.equal(ranked[1].market, 'btts');
});

test('treats tiny head-to-head samples as warnings, not primary proof', () => {
  const candidate = professionalCandidate();
  candidate.evidence.historical.headToHead = { sampleSize: 2 };
  const result = evaluateProfessionalPickEvidence(candidate);
  assert.equal(result.ok, true);
  assert.ok(result.warnings.includes('HEAD_TO_HEAD_SAMPLE_TOO_SMALL_FOR_MATERIAL_WEIGHT'));
});
