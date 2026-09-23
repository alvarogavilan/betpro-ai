const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../../src/intelligence/live-market-probability-model');
const lineExpander = require('../../src/intelligence/live-market-line-expander');
const radar = require('../../src/intelligence/live-radar-engine');
const ranker = require('../../src/intelligence/live-market-opportunity-ranker');

function evidence(overrides = {}) {
  return {
    minute: 54,
    signalCount: 5,
    momentumScore: 72,
    scoreline: { home: 1, away: 0, total: 1 },
    totalXg: 2.15,
    totalShotsOnTarget: 8,
    totalShots: 21,
    totalCorners: 8,
    totalCards: 4,
    totalFouls: 22,
    homeXg: 1.55,
    awayXg: 0.6,
    homeShotsOnTarget: 6,
    awayShotsOnTarget: 2,
    ...overrides
  };
}

function bet365Quote(market, selection, line, period = 'live', decimalOdd = 2.05) {
  return { bookmaker: 'Bet365', market, selection, line, period, decimalOdd, timestamp: '2026-09-06T14:40:00.000Z' };
}

test('Poisson tails and exact-line probabilities are bounded and monotonic', () => {
  assert.ok(model.poissonAtLeast(1, 1.4) > model.poissonAtLeast(3, 1.4));
  const candidate = { market: 'total_goals_live', selection: 'over', evidence: evidence() };
  const near = model.probabilityForExactLine(candidate, 1.5);
  const far = model.probabilityForExactLine(candidate, 3.5);
  assert.ok(near > 0 && near < 1);
  assert.ok(far > 0 && far < 1);
  assert.ok(near > far);
});

test('corners, cards, shots and supported handicap receive conservative probabilities when evidence is sufficient', () => {
  for (const [market, line] of [['corners_live', 8.5], ['cards_live', 4.5], ['shots_live', 21.5], ['asian_handicap_live', -0.5]]) {
    const probability = model.probabilityForExactLine({ market, selection: market === 'asian_handicap_live' ? 'home' : 'over', evidence: evidence() }, line);
    assert.ok(probability > 0 && probability < 1, `${market} should have a bounded probability`);
  }
});

test('the model fails closed when minute or statistical evidence is insufficient', () => {
  assert.equal(model.probabilityForExactLine({ market: 'corners_live', selection: 'over', evidence: evidence({ minute: 4 }) }, 8.5), null);
  assert.equal(model.probabilityForExactLine({ market: 'total_goals_live', selection: 'over', evidence: evidence({ totalXg: null, totalShotsOnTarget: null }) }, 1.5), null);
  assert.equal(model.directMarketProbability({ market: 'next_goal', selection: 'home', evidence: evidence({ signalCount: 1 }) }), null);
});

test('direct goal markets obtain probabilities only from live pressure evidence', () => {
  for (const market of ['next_goal', 'team_to_score', 'btts_live']) {
    const probability = model.directMarketProbability({ market, selection: market === 'btts_live' ? 'yes' : 'home', evidence: evidence({ scoreline: { home: 0, away: 0, total: 0 } }) });
    assert.ok(probability > 0 && probability < 1, `${market} should have a bounded probability`);
  }
});

test('line expansion derives probabilities only for exact Bet365 quoted lines', () => {
  const cornerQuotes = [
    bet365Quote('total_corners', 'over', 7.5),
    bet365Quote('total_corners', 'over', 8.5),
    bet365Quote('total_corners', 'over', 9.5)
  ];
  const derived = lineExpander.expandCandidate({ market: 'corners_live', selection: 'over', evidence: evidence() }, cornerQuotes);
  assert.deepEqual(derived.map(item => item.line), [7.5, 8.5, 9.5]);
  assert.ok(derived.every(item => item.modelProbability > 0 && item.modelProbability < 1));
  assert.ok(derived.every(item => item.probabilitySource === 'CONSERVATIVE_OBSERVED_PACE_MODEL_V1'));
  assert.ok(derived.every(item => item.lineGeneration === 'EXACT_FRESH_BET365_QUOTE'));

  const upstream = lineExpander.expandCandidate(
    { market: 'cards_live', selection: 'over', evidence: evidence(), lineProbabilities: { '4.5': 0.77 } },
    [bet365Quote('total_cards', 'over', 4.5)]
  );
  const exact = upstream.find(item => item.line === 4.5);
  assert.equal(exact.modelProbability, 0.77);
  assert.equal(exact.probabilitySource, 'UPSTREAM_LINE_SPECIFIC_MODEL');
});

test('synthetic LIVE line projection is forbidden, including Asian handicap', () => {
  assert.deepEqual(lineExpander.projectedLines({ market: 'asian_handicap_live', selection: 'home', evidence: evidence() }), []);
  const blocked = lineExpander.expandCandidate({ market: 'asian_handicap_live', selection: 'home', evidence: evidence() });
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].line, undefined);
  assert.equal(blocked[0].probabilityBlocker, 'BET365_LIVE_EXACT_LINE_REQUIRED');
});

test('quarter-ball and integer Asian handicap lines cannot become Value until settlement-aware EV exists', () => {
  for (const line of [-0.75, -0.25, 0, 0.25, 0.75]) {
    const result = ranker.evaluateMarketOpportunity({
      market: 'asian_handicap_live', selection: 'home', line,
      modelProbability: 0.78, bet365Verified: true, bet365Quote: { decimalOdd: 1.9 },
      minute: 54, signalCount: 5, evidence: evidence()
    });
    assert.equal(result.selectionEligible, false, `AH ${line} must fail closed`);
    assert.ok(result.rejectionReasons.includes('ASIAN_HANDICAP_SETTLEMENT_MODEL_REQUIRED'));
  }
  const halfGoal = ranker.evaluateMarketOpportunity({
    market: 'asian_handicap_live', selection: 'home', line: -0.5,
    modelProbability: 0.78, bet365Verified: true, bet365Quote: { decimalOdd: 1.9 },
    minute: 54, signalCount: 5, evidence: evidence()
  });
  assert.equal(halfGoal.rejectionReasons.includes('ASIAN_HANDICAP_SETTLEMENT_MODEL_REQUIRED'), false);
});

test('radar output carries the complete evidence contract required by Value once Bet365 supplies the exact line', () => {
  const result = radar.buildLiveRadar({
    status: 'IN_PROGRESS', minute: 54, homeTeam: 'Home', awayTeam: 'Away', homeGoals: 1, awayGoals: 0,
    liveStats: {
      home: { xg: 1.55, shotsOnTarget: 6, totalShots: 14, dangerousAttacks: 42, corners: 6, possession: 61, fouls: 9, yellowCards: 1, redCards: 0 },
      away: { xg: 0.6, shotsOnTarget: 2, totalShots: 7, dangerousAttacks: 21, corners: 2, possession: 39, fouls: 13, yellowCards: 3, redCards: 0 }
    }
  });
  // 2026-09-12 (1ba8df3d): live-radar-engine.js's model identifier moved from 'live-radar-v4' to
  // 'live-radar-v5-market-specific' when partial-stats market-specific pace signals were added;
  // this test was never updated.
  assert.equal(result.model, 'live-radar-v5-market-specific');
  assert.ok(result.recommendedMarkets.length >= 5);
  const totals = result.recommendedMarkets.find(item => item.market === 'total_goals_live');
  assert.deepEqual(totals.evidence.scoreline, { home: 1, away: 0, total: 1 });
  assert.equal(totals.evidence.signalCount, result.signalCount);
  const expanded = lineExpander.expandCandidate(totals, [bet365Quote('total_goals', 'over', 1.5)]).map(item => ({ ...item, bet365Verified: true, bet365Quote: { decimalOdd: 2.2 }, minute: 54, signalCount: result.signalCount }));
  assert.ok(expanded.some(item => ranker.evaluateMarketOpportunity(item).rejectionReasons.includes('MODEL_PROBABILITY_REQUIRED') === false));
});
