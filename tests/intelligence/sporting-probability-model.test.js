const test=require('node:test');
const assert=require('node:assert/strict');
const model=require('../../src/intelligence/sporting-probability-model.js');
const normalizer=require('../../src/ingestion/bet365-market-normalizer.js');

function baseEvent(extra={}){return{eventId:'e1',market:'match_winner',family:'match_winner',period:'full_match',selection:'home',modelProbabilityPct:45,expectedValue:-1,expectedEdge:-0.45,confidence:66,dataQuality:78,risk:42,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:['NON_POSITIVE_EXPECTED_VALUE','NON_POSITIVE_EDGE'],blockedReasons:['NON_POSITIVE_EXPECTED_VALUE','NON_POSITIVE_EDGE'],availableOdds:[{bookmaker:'Bet365',decimalOdd:2.2,quoteTimestamp:'2026-07-25T10:00:00.000Z'}],bet365Reference:{bookmaker:'Bet365',decimalOdd:2.2,quoteTimestamp:'2026-07-25T10:00:00.000Z'},intelligenceEvidence:{joined:true},sportingAnalysis:{homeForm:{matches:5,averageGoalsFor:1.3,averageGoalsAgainst:1.6},awayForm:{matches:5,averageGoalsFor:1,averageGoalsAgainst:2.88}},historicalContext:{headToHead:{matches:3,averageTotalGoals:3.4}},sportingThesis:'La selección home cuenta con una base deportiva y de mercado verificable.',metricsSource:{mode:'market_consensus_v1'},...extra};}

test('bounded sporting model can rescue a positive-value Bet365 price without removing structural gates',()=>{
  const adjusted=model.applySportingProbabilityModel(baseEvent());
  assert.equal(adjusted.metricsSource.mode,model.HYBRID_MODE);
  assert.equal(adjusted.ruleStatus,'PASSED');
  assert.equal(adjusted.radarState,'ANALYZE');
  assert.ok(adjusted.modelProbabilityPct>45);
  assert.ok(adjusted.expectedValue>0);
  assert.ok(adjusted.expectedEdge>0);
  assert.deepEqual(adjusted.blockedReasons,[]);
  assert.ok(adjusted.consensusTrace.sportingModel.weightPct<=35);
});

test('structural blockers survive even when the sporting probability produces value',()=>{
  const adjusted=model.applySportingProbabilityModel(baseEvent({reasonCodes:['MISSING_MARKET_EVIDENCE','NON_POSITIVE_EXPECTED_VALUE'],blockedReasons:['MISSING_MARKET_EVIDENCE','NON_POSITIVE_EXPECTED_VALUE']}));
  assert.equal(adjusted.ruleStatus,'BLOCKED');
  assert.ok(adjusted.blockedReasons.includes('MISSING_MARKET_EVIDENCE'));
});

test('corners and cards remain market-consensus only until independent event statistics exist',()=>{
  const event=baseEvent({market:'total_corners',family:'total_corners',selection:'over',line:9.5,modelProbabilityPct:54,availableOdds:[{bookmaker:'Bet365',decimalOdd:1.9,quoteTimestamp:'2026-07-25T10:00:00.000Z'}],bet365Reference:{bookmaker:'Bet365',decimalOdd:1.9,quoteTimestamp:'2026-07-25T10:00:00.000Z'}});
  assert.deepEqual(model.applySportingProbabilityModel(event),event);
});

test('half-line goal totals use the same bounded hybrid value calculation',()=>{
  const adjusted=model.applySportingProbabilityModel(baseEvent({market:'total_goals',family:'total_goals',selection:'over',line:2.5,modelProbabilityPct:60,availableOdds:[{bookmaker:'Bet365',decimalOdd:1.7,quoteTimestamp:'2026-07-25T10:00:00.000Z'}],bet365Reference:{bookmaker:'Bet365',decimalOdd:1.7,quoteTimestamp:'2026-07-25T10:00:00.000Z'}}));
  assert.equal(adjusted.metricsSource.mode,model.HYBRID_MODE);
  assert.ok(adjusted.consensusTrace.sportingModel.sportingProbabilityPct>60);
  assert.ok(adjusted.expectedValue>0);
});

// 2026-07-30: deriveLambdas used to read only the flat, last-5-based averageGoalsFor/Against
// even after the pipeline started fetching real 5/10/20 depth -- the extra data was fetched
// but never actually influenced the sporting probability. Now deriveLambdas prefers
// home.weighted/away.weighted (recency + venue-weighted blend over the real fetched depth,
// see weightedFormProfile in intelligence-evidence-join.js) when present.
test('a weighted 5/10/20 + venue-relevant form profile produces a genuinely different (recalculated) probability than the flat last-5 average, not a cosmetic relabel', () => {
  const { weightedFormProfile } = require('../../src/intelligence/intelligence-evidence-join.js');
  // Home team: strong in its most recent 5 (attacking), but its deeper/home-specific record is
  // much weaker -- exactly the kind of signal a flat 5-match average would miss entirely.
  const homeResults = [
    ...Array.from({ length: 5 }, () => ({ result: 'W', scored: 3, conceded: 0, venue: 'away' })),
    ...Array.from({ length: 10 }, () => ({ result: 'L', scored: 0, conceded: 2, venue: 'home' }))
  ];
  const homeWeighted = weightedFormProfile(homeResults, 'home');
  // Away team's weighted profile reproduces its existing flat stats exactly (5 matches, same
  // venue throughout), so only the home side's weighting changes what the model sees.
  const awayResults = Array.from({ length: 5 }, () => ({ result: 'L', scored: 1, conceded: 2.88, venue: 'away' }));
  const awayWeighted = weightedFormProfile(awayResults, 'away');
  const unweightedEvent = baseEvent();
  const weightedEvent = baseEvent({ sportingAnalysis: { homeForm: { ...unweightedEvent.sportingAnalysis.homeForm, weighted: homeWeighted }, awayForm: { ...unweightedEvent.sportingAnalysis.awayForm, weighted: awayWeighted } } });

  const before = model.applySportingProbabilityModel(unweightedEvent);
  const after = model.applySportingProbabilityModel(weightedEvent);

  assert.notEqual(after.consensusTrace.sportingModel.sportingProbabilityPct, before.consensusTrace.sportingModel.sportingProbabilityPct);
  assert.equal(after.consensusTrace.sportingModel.weightedInputs, true);
  assert.equal(before.consensusTrace.sportingModel.weightedInputs, false);
  assert.ok(after.consensusTrace.sportingModel.homeEffectiveSampleSize > 0);
  // The weighted home attack estimate must reflect the weaker, venue-relevant matches more than
  // the flat average would (which was fed a stronger, unweighted 1.3 goals-for input).
  assert.ok(after.consensusTrace.sportingModel.homeExpectedGoals < before.consensusTrace.sportingModel.homeExpectedGoals);
});

// 2026-09-05 (CTO P0, real production evidence): BTTS/match_winner/european_handicap/total_goals
// all landed 2-3 points below Bet365's break-even on a real cycle, while the raw (pre-reserve)
// disagreement ran 4.5-5.6 points in BetPro's favor -- the flat calibration reserve alone erased
// a real signal. `independentCalibrationReserve` now scales down (capped, floor-preserving) with
// real effective sample size beyond the reference minimum (10 = the 5+5 the >=5-match gate
// already requires), instead of ignoring it as before.
test('independentCalibrationReserve matches the pre-existing baseline exactly at the reference minimum evidence (10 effective matches)', () => {
  const baseline = model.independentCalibrationReserve({ h2hMatches: 1, homeEffectiveSampleSize: 5, awayEffectiveSampleSize: 5 }, 0.5, 0.5);
  assert.ok(Math.abs(baseline - 0.075) < 1e-9, `expected the unchanged 0.055+0.02 baseline, got ${baseline}`);
});

test('independentCalibrationReserve shrinks (capped) with real effective sample size beyond the reference minimum', () => {
  const baseline = model.independentCalibrationReserve({ h2hMatches: 1, homeEffectiveSampleSize: 5, awayEffectiveSampleSize: 5 }, 0.5, 0.5);
  const richer = model.independentCalibrationReserve({ h2hMatches: 1, homeEffectiveSampleSize: 15, awayEffectiveSampleSize: 15 }, 0.5, 0.5);
  assert.ok(richer < baseline, 'more real effective sample size must reduce the reserve');
  assert.ok(Math.abs((baseline - richer) - 0.02) < 1e-9, 'the reduction is capped at 0.02 (reached at totalEffectiveSampleSize=30 here)');
});

test('independentCalibrationReserve reduction is capped and never breaches the existing floor', () => {
  const extreme = model.independentCalibrationReserve({ h2hMatches: 10, homeEffectiveSampleSize: 100, awayEffectiveSampleSize: 100 }, 0.5, 0.5);
  assert.ok(extreme >= 0.04, 'the existing clamp(0.04, 0.14) floor must never be breached by this term');
});

test('independentCalibrationReserve never increases when effective sample size is below the reference minimum -- thin evidence keeps the full existing conservatism', () => {
  const baseline = model.independentCalibrationReserve({ h2hMatches: 1, homeEffectiveSampleSize: 5, awayEffectiveSampleSize: 5 }, 0.5, 0.5);
  const thinner = model.independentCalibrationReserve({ h2hMatches: 1, homeEffectiveSampleSize: 2, awayEffectiveSampleSize: 3 }, 0.5, 0.5);
  assert.equal(thinner, baseline, 'below-reference effective sample size must not change the reserve in either direction');
});

test('a candidate with genuinely richer real recent-form evidence gets a smaller reserve end-to-end, without touching any acceptance threshold', () => {
  const thin = strongIndependentEvent({ homeEffectiveSampleSize: 5, awayEffectiveSampleSize: 5 });
  const richer = strongIndependentEvent({ homeEffectiveSampleSize: 15, awayEffectiveSampleSize: 15 });
  const thinResult = model.applyIndependentModel(thin.event, thin.lambdas, thin.grid, thin.odd, thin.marketProbabilityRaw);
  const richerResult = model.applyIndependentModel(richer.event, richer.lambdas, richer.grid, richer.odd, richer.marketProbabilityRaw);
  assert.ok(richerResult.consensusTrace.independentModel.calibrationReservePct < thinResult.consensusTrace.independentModel.calibrationReservePct);
  assert.ok(richerResult.modelProbabilityPct >= thinResult.modelProbabilityPct);
  // Neither the >=5-match gate nor MIN_INDEPENDENT_EV/MIN_INDEPENDENT_EDGE are touched by this fix.
  assert.equal(model.MIN_INDEPENDENT_EV, 0.02);
  assert.equal(model.MIN_INDEPENDENT_EDGE, 0.015);
});

// 2026-09-05 (CTO P0): Asian/European Handicap had no settlement math at all --
// settlementProfileFromGrid returned null for both families, so applyIndependentModel always hit
// INDEPENDENT_MARKET_MODEL_UNSUPPORTED regardless of how much real historical evidence existed.
// These tests use a small synthetic three-outcome grid (not scoreGrid's full Poisson surface) so
// every expected win/push/loss share can be verified by hand.
const SYNTHETIC_GRID = [
  { home: 1, away: 0, p: 0.3 }, // home wins by 1
  { home: 1, away: 1, p: 0.3 }, // draw
  { home: 0, away: 1, p: 0.4 }  // away wins by 1
];

test('asianHandicapComponents keeps whole and half lines as a single component', () => {
  assert.deepEqual(model.asianHandicapComponents(-1), [{ line: -1, weight: 1 }]);
  assert.deepEqual(model.asianHandicapComponents(-0.5), [{ line: -0.5, weight: 1 }]);
  assert.deepEqual(model.asianHandicapComponents(0), [{ line: 0, weight: 1 }]);
});

test('asianHandicapComponents splits quarter lines into two equal-weight whole/half sub-bets', () => {
  assert.deepEqual(model.asianHandicapComponents(-0.25), [{ line: -0.5, weight: 0.5 }, { line: 0, weight: 0.5 }]);
  assert.deepEqual(model.asianHandicapComponents(-0.75), [{ line: -1, weight: 0.5 }, { line: -0.5, weight: 0.5 }]);
  assert.deepEqual(model.asianHandicapComponents(0.25), [{ line: 0, weight: 0.5 }, { line: 0.5, weight: 0.5 }]);
});

test('asianHandicapProfile pushes exactly on a whole-line tie', () => {
  const profile = model.asianHandicapProfile(SYNTHETIC_GRID, -1, 'home');
  assert.ok(Math.abs(profile.push - 0.3) < 1e-9, 'winning by exactly the handicap must push, not win or lose');
  assert.ok(Math.abs(profile.loss - 0.7) < 1e-9);
  assert.ok(Math.abs(profile.win - 0) < 1e-9);
});

test('asianHandicapProfile never pushes on a half line', () => {
  const profile = model.asianHandicapProfile(SYNTHETIC_GRID, -0.5, 'home');
  assert.equal(profile.push, 0);
  assert.ok(Math.abs(profile.win - 0.3) < 1e-9);
  assert.ok(Math.abs(profile.loss - 0.7) < 1e-9);
});

test('asianHandicapProfile splits a quarter line 50/50 across its two whole/half sub-bets', () => {
  const profile = model.asianHandicapProfile(SYNTHETIC_GRID, -0.25, 'home');
  assert.ok(Math.abs(profile.win - 0.3) < 1e-9, `expected win 0.3, got ${profile.win}`);
  assert.ok(Math.abs(profile.push - 0.15) < 1e-9, `expected push 0.15, got ${profile.push}`);
  assert.ok(Math.abs(profile.loss - 0.55) < 1e-9, `expected loss 0.55, got ${profile.loss}`);
});

test('asianHandicapProfile mirrors home/away correctly using the same sign convention as prematch-market-taxonomy.js', () => {
  const home = model.asianHandicapProfile(SYNTHETIC_GRID, -1, 'home');
  const away = model.asianHandicapProfile(SYNTHETIC_GRID, 1, 'away');
  assert.ok(Math.abs(away.win - home.loss) < 1e-9);
  assert.ok(Math.abs(away.loss - home.win) < 1e-9);
  assert.ok(Math.abs(away.push - home.push) < 1e-9);
});

test('europeanHandicapProfile is a real 3-way market that never pushes', () => {
  const home = model.europeanHandicapProfile(SYNTHETIC_GRID, -1, 'home');
  const draw = model.europeanHandicapProfile(SYNTHETIC_GRID, -1, 'draw');
  const away = model.europeanHandicapProfile(SYNTHETIC_GRID, -1, 'away');
  assert.equal(home.push, 0);
  assert.equal(draw.push, 0);
  assert.equal(away.push, 0);
  assert.ok(Math.abs(home.win - 0) < 1e-9);
  assert.ok(Math.abs(draw.win - 0.3) < 1e-9, 'row1 (home wins by exactly 1) becomes a draw once the -1 line is applied');
  assert.ok(Math.abs(away.win - 0.7) < 1e-9);
});

test('settlementProfileFromGrid returns null for handicaps without a real numeric line or a resolved home/away selection -- never fabricates one', () => {
  assert.equal(model.settlementProfileFromGrid({ family: 'asian_handicap', selection: 'home' }, SYNTHETIC_GRID), null);
  assert.equal(model.settlementProfileFromGrid({ family: 'asian_handicap', line: -1, selection: 'draw' }, SYNTHETIC_GRID), null);
  assert.equal(model.settlementProfileFromGrid({ family: 'european_handicap', selection: 'home' }, SYNTHETIC_GRID), null);
});

test('asian_handicap and european_handicap reach real independent settlement math (no longer INDEPENDENT_MARKET_MODEL_UNSUPPORTED) once a real signed line and resolved selection are present', () => {
  const lambdas = { homeLambda: 1.6, awayLambda: 1.1, homeMatches: 5, awayMatches: 5, h2hMatches: 1, homeEffectiveSampleSize: 5, awayEffectiveSampleSize: 5 };
  const grid = model.scoreGrid(lambdas.homeLambda, lambdas.awayLambda);
  for (const family of ['asian_handicap', 'european_handicap']) {
    const event = { valueLane: 'BET365_INDEPENDENT', family, market: family, selection: 'home', line: -0.5, reasonCodes: [], blockedReasons: [] };
    const result = model.applyIndependentModel(event, lambdas, grid, 1.9, 50);
    assert.ok(!result.blockedReasons.includes('INDEPENDENT_MARKET_MODEL_UNSUPPORTED'), `${family} must reach real settlement math, not the unsupported-market gate`);
    assert.equal(result.consensusTrace.independentModel.mode, model.INDEPENDENT_MODE);
  }
});

test('asian_handicap and european_handicap without a real numeric line stay INDEPENDENT_MARKET_MODEL_UNSUPPORTED -- no fabricated line is invented', () => {
  const lambdas = { homeLambda: 1.6, awayLambda: 1.1, homeMatches: 5, awayMatches: 5, h2hMatches: 1 };
  const grid = model.scoreGrid(lambdas.homeLambda, lambdas.awayLambda);
  for (const family of ['asian_handicap', 'european_handicap']) {
    const event = { valueLane: 'BET365_INDEPENDENT', family, market: family, selection: 'home', reasonCodes: [], blockedReasons: [] };
    const result = model.applyIndependentModel(event, lambdas, grid, 1.9, 50);
    assert.equal(result.consensusTrace.independentModel.reason, 'INDEPENDENT_MARKET_MODEL_UNSUPPORTED');
  }
});

// 2026-09-05 (CTO P0): end-to-end proof that the two paired fixes actually compose. Before this
// round, a real API-Football Asian Handicap quote labeled "Real Madrid -0.5" (a) never resolved
// to home/away at all (bet365-market-normalizer.js had no fixture-context-aware selection logic)
// and (b) even if it had, settlementProfileFromGrid had no branch for asian_handicap and would
// have returned null anyway. This test drives the real raw label through both fixes together:
// normalizeBet365MarketRows resolves the selection using the fixture's own real team names, and
// the resulting quote reaches real independent settlement math instead of
// INDEPENDENT_MARKET_MODEL_UNSUPPORTED.
test('a real team-name-labeled Asian Handicap quote resolves through selection normalization AND reaches real independent settlement math end-to-end', () => {
  const markets = [{ name: 'Asian Handicap', updatedAt: '2026-09-05T15:00:00.000Z', odds: [
    { selection: 'Real Madrid -0.5', odds: '1.95' },
    { selection: 'Barcelona +0.5', odds: '1.90' }
  ] }];
  const quotes = normalizer.normalizeBet365MarketRows(markets, { context: { homeTeam: 'Real Madrid', awayTeam: 'Barcelona' } });
  const homeQuote = quotes.find(q => q.selection === 'home');
  assert.ok(homeQuote, 'the real team-name label must resolve to home');
  assert.equal(homeQuote.line, -0.5);

  const lambdas = { homeLambda: 1.6, awayLambda: 1.1, homeMatches: 5, awayMatches: 5, h2hMatches: 1, homeEffectiveSampleSize: 5, awayEffectiveSampleSize: 5 };
  const grid = model.scoreGrid(lambdas.homeLambda, lambdas.awayLambda);
  const event = { valueLane: 'BET365_INDEPENDENT', family: 'asian_handicap', market: 'asian_handicap', selection: homeQuote.selection, line: homeQuote.line, reasonCodes: [], blockedReasons: [] };
  const result = model.applyIndependentModel(event, lambdas, grid, homeQuote.decimalOdd, 50);
  assert.ok(!result.blockedReasons.includes('INDEPENDENT_MARKET_MODEL_UNSUPPORTED'));
  assert.equal(result.consensusTrace.independentModel.mode, model.INDEPENDENT_MODE);
  assert.ok(Number.isFinite(result.modelProbabilityPct));
});

function strongIndependentEvent(sampleOverrides) {
  const lambdas = { homeLambda: 1.6, awayLambda: 1.1, homeMatches: 5, awayMatches: 5, h2hMatches: 1, ...sampleOverrides };
  const grid = model.scoreGrid(lambdas.homeLambda, lambdas.awayLambda);
  const event = { valueLane: 'BET365_INDEPENDENT', family: 'match_winner', market: 'match_winner', selection: 'home', reasonCodes: [], blockedReasons: [] };
  return { event, lambdas, grid, odd: 2.05, marketProbabilityRaw: 45 };
}
