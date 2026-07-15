const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPickExplanation } = require('../src/intelligence/pick-explanation-builder');

const dossier = {
  evidence: {
    historical: {
      source: 'api-football',
      fixtureId: 1586077,
      headToHead: { matches: 2, homeTeamWins: 1, draws: 0, awayTeamWins: 1 }
    },
    sporting: {
      source: 'api-football',
      fixtureId: 1586077,
      homeForm: { matches: 5, wins: 4, draws: 1, losses: 0, averageGoalsFor: 1.8, averageGoalsAgainst: 0.8 },
      awayForm: { matches: 3, wins: 3, draws: 0, losses: 0, averageGoalsFor: 3, averageGoalsAgainst: 0 }
    },
    market: {
      source: 'observable_market_consensus_and_bet365',
      bookmakerCount: 26,
      consensusProbabilityPct: 31.96,
      fairOdd: 3.13,
      expectedValuePct: 2.27,
      expectedEdgePct: 0.71
    }
  },
  committee: {
    approved: true,
    thesis: 'Argentina supera los filtros deportivo, histórico y de mercado.',
    risks: ['Muestra visitante inferior a cinco partidos.']
  }
};

test('builds an evidence-grounded explanation without inventing claims', () => {
  const explanation = buildPickExplanation({
    event: { homeTeam: 'England', awayTeam: 'Argentina' },
    opportunity: { market: 'match_winner', selection: 'away' },
    dossier,
    referenceQuote: { bookmaker: 'Bet365', decimalOdd: 3, quoteTimestamp: '2026-07-15T12:34:49.805Z' }
  });

  assert.equal(explanation.model, 'evidence-grounded-pick-explanation-v1');
  assert.equal(explanation.recommendation, 'Argentina en match_winner');
  assert.match(explanation.sportingFactors[0], /4 victorias/);
  assert.match(explanation.sportingFactors[1], /3 victorias/);
  assert.match(explanation.marketFactors[0], /26 casas/);
  assert.match(explanation.marketFactors[1], /EV \+2.27%/);
  assert.match(explanation.marketFactors[2], /Bet365 @3/);
  assert.deepEqual(explanation.risks, ['Muestra visitante inferior a cinco partidos.']);
  assert.equal(explanation.trace.committeeApproved, true);
  assert.equal(explanation.trace.bet365Verified, true);
});

test('does not fabricate historical or sporting facts when evidence is absent', () => {
  const explanation = buildPickExplanation({
    event: { homeTeam: 'A', awayTeam: 'B' },
    opportunity: { market: 'match_winner', selection: 'home' },
    dossier: { evidence: {}, committee: { approved: true, risks: [] } }
  });

  assert.deepEqual(explanation.historicalFactors, []);
  assert.deepEqual(explanation.sportingFactors, []);
  assert.deepEqual(explanation.marketFactors, []);
  assert.equal(explanation.trace.bet365Verified, false);
});
