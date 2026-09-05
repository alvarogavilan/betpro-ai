const test=require('node:test');
const assert=require('node:assert/strict');
const sporting=require('../../src/intelligence/sporting-probability-model.js');

const timestamp=new Date().toISOString();
function firstHalfForm({goalsFor,goalsAgainst,matches=6}){
  return{available:true,source:'real api-football score.halftime rows already fetched for team form; zero new API calls',sampleSource:'overall',relevantVenue:'home',matches,matchesWithHalftimeScore:matches,venueMatchesWithHalftimeScore:0,averageGoalsFor:goalsFor,averageGoalsAgainst:goalsAgainst,averageTotalGoals:goalsFor+goalsAgainst,over05Pct:70,over15Pct:20,bttsPct:15};
}
function firstHalfEvent(overrides={}){
  return{
    eventId:'first-half-real-1',sport:'football',competition:'Test',market:'total_goals',family:'total_goals',period:'first_half',line:0.5,selection:'over',
    odd:1.72,modelProbabilityPct:58,valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',confidence:35,dataQuality:70,risk:75,
    radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:['SINGLE_BOOKMAKER_SPORTING_EVIDENCE_REQUIRED'],blockedReasons:['SINGLE_BOOKMAKER_SPORTING_EVIDENCE_REQUIRED'],
    availableOdds:[{bookmaker:'Bet365',decimalOdd:1.72,quoteTimestamp:timestamp}],bet365Reference:{bookmaker:'Bet365',decimalOdd:1.72,quoteTimestamp:timestamp},
    metricsSource:{mode:sporting.INDEPENDENT_PENDING_MODE},intelligenceEvidence:{joined:true},
    sportingAnalysis:{homeForm:{firstHalf:firstHalfForm({goalsFor:0.7,goalsAgainst:0.3})},awayForm:{firstHalf:firstHalfForm({goalsFor:0.5,goalsAgainst:0.4})}},
    ...overrides
  };
}

// 2026-09-05 (CTO P0, first market of the "flujo obligatorio" list): "Over 0.5 goles 1a parte" --
// deriveFirstHalfLambdas reads home/awayForm.firstHalf (attached by summarizeForm from real
// score.halftime rows, see team-first-half-goal-form.js / PR #1355), never Bet365's price, and
// feeds the same Poisson settlement math every other family already uses.
test('deriveFirstHalfLambdas returns null when first-half evidence is genuinely unavailable -- never fabricated', () => {
  assert.equal(sporting.deriveFirstHalfLambdas({ sportingAnalysis: { homeForm: {}, awayForm: {} } }), null);
  assert.equal(sporting.deriveFirstHalfLambdas({ sportingAnalysis: { homeForm: { firstHalf: { available: false, reason: 'NOT_ENOUGH_REAL_HALFTIME_SCORES' } }, awayForm: { firstHalf: firstHalfForm({ goalsFor: 0.5, goalsAgainst: 0.4 }) } } }), null);
});

test('total goals 1st half uses real first-half team form and can produce an independent EV verdict', () => {
  const event = firstHalfEvent();
  const lambdas = sporting.deriveFirstHalfLambdas(event);
  assert.equal(lambdas.modelKind, 'first_half_goals');
  assert.ok(Math.abs(lambdas.homeLambda - 0.55) < 1e-9, `expected home lambda (0.7+0.4)/2=0.55, got ${lambdas.homeLambda}`);
  assert.ok(Math.abs(lambdas.awayLambda - 0.4) < 1e-9, `expected away lambda (0.5+0.3)/2=0.4, got ${lambdas.awayLambda}`);
  const result = sporting.applySportingProbabilityModel(event);
  assert.equal(result.metricsSource.mode, sporting.INDEPENDENT_MODE);
  assert.equal(result.consensusTrace.independentModel.modelKind, 'first_half_goals');
  assert.ok(Number.isFinite(result.consensusTrace.independentModel.homeExpectedGoals));
  assert.ok(!result.blockedReasons.includes('INDEPENDENT_MARKET_MODEL_UNSUPPORTED'));
});

test('total goals 1st half fails closed when either team lacks real first-half evidence', () => {
  const event = firstHalfEvent({ sportingAnalysis: { homeForm: { firstHalf: { available: false, reason: 'NOT_ENOUGH_REAL_HALFTIME_SCORES' } }, awayForm: { firstHalf: firstHalfForm({ goalsFor: 0.5, goalsAgainst: 0.4 }) } } });
  const result = sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus, 'BLOCKED');
  assert.ok(result.reasonCodes.includes('INDEPENDENT_SAMPLE_TOO_SMALL'));
  assert.equal(result.consensusTrace.independentModel.modelKind, 'first_half_goals');
});

test('first_half period is supported ONLY for total_goals -- every other family/period combination stays untouched', () => {
  const btts = sporting.applySportingProbabilityModel(firstHalfEvent({ market: 'btts', family: 'btts', selection: 'yes', line: undefined }));
  assert.deepEqual(btts, firstHalfEvent({ market: 'btts', family: 'btts', selection: 'yes', line: undefined }));
  const secondHalf = sporting.applySportingProbabilityModel(firstHalfEvent({ period: 'second_half' }));
  assert.deepEqual(secondHalf, firstHalfEvent({ period: 'second_half' }));
});

test('first_half total_goals is only priced in the independent lane, never the hybrid market-blend lane', () => {
  const event = firstHalfEvent({ valueLane: undefined, metricsSource: { mode: 'market_consensus_v1' } });
  const result = sporting.applySportingProbabilityModel(event);
  assert.deepEqual(result, event);
});
