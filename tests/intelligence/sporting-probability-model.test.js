const test=require('node:test');
const assert=require('node:assert/strict');
const model=require('../../src/intelligence/sporting-probability-model.js');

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

function strongIndependentEvent(sampleOverrides) {
  const lambdas = { homeLambda: 1.6, awayLambda: 1.1, homeMatches: 5, awayMatches: 5, h2hMatches: 1, ...sampleOverrides };
  const grid = model.scoreGrid(lambdas.homeLambda, lambdas.awayLambda);
  const event = { valueLane: 'BET365_INDEPENDENT', family: 'match_winner', market: 'match_winner', selection: 'home', reasonCodes: [], blockedReasons: [] };
  return { event, lambdas, grid, odd: 2.05, marketProbabilityRaw: 45 };
}
