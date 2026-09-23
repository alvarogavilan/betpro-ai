const test=require('node:test');
const assert=require('node:assert/strict');
const sporting=require('../../src/intelligence/sporting-probability-model.js');
const analysis=require('../../src/operations/comprehensive-prematch-market-analysis.js');

const timestamp=new Date().toISOString();
// FOR = shots the team itself takes; AGAINST = shots the team concedes (derived from the
// opponent's own "for" numbers in the same real historical fixtures -- see
// intelligence-evidence-join.js's fetchTeamStatisticalTendencyContext).
function shotTendency({forTotal,forOnTarget,againstTotal,againstOnTarget,matches=10,venueMatches=6}){
  return{available:true,shots:{
    total:{perMatch:forTotal,matches,home:{perMatch:forTotal,matches:venueMatches},away:{perMatch:forTotal,matches:venueMatches}},
    onTarget:{perMatch:forOnTarget,matches,home:{perMatch:forOnTarget,matches:venueMatches},away:{perMatch:forOnTarget,matches:venueMatches}},
    totalAgainst:{perMatch:againstTotal,matches,home:{perMatch:againstTotal,matches:venueMatches},away:{perMatch:againstTotal,matches:venueMatches}},
    onTargetAgainst:{perMatch:againstOnTarget,matches,home:{perMatch:againstOnTarget,matches:venueMatches},away:{perMatch:againstOnTarget,matches:venueMatches}}
  }};
}
function fullTendencyEvent(family,line,overrides={}){
  const odd=overrides.odd??1.95;
  return{eventId:'shots-1',competition:'Test',kickoff:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',market:family,family,period:'full_match',line,selection:'over',odd,modelProbabilityPct:55,valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',confidence:35,dataQuality:50,risk:75,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:[analysis.INDEPENDENT_PENDING_BLOCKER],blockedReasons:[analysis.INDEPENDENT_PENDING_BLOCKER],availableOdds:[{bookmaker:'Bet365',decimalOdd:odd,quoteTimestamp:timestamp}],bet365Reference:{bookmaker:'Bet365',decimalOdd:odd,quoteTimestamp:timestamp},metricsSource:{mode:sporting.INDEPENDENT_PENDING_MODE},intelligenceEvidence:{joined:true},
  sportingAnalysis:{
    homeStatisticalTendency:shotTendency({forTotal:13.1,forOnTarget:5.1,againstTotal:9.8,againstOnTarget:3.6}),
    awayStatisticalTendency:shotTendency({forTotal:10.7,forOnTarget:4.0,againstTotal:12.4,againstOnTarget:4.9})
  },...overrides};
}

test('total shots blends own attacking tendency with the specific opponent\'s conceding tendency (opponent-adjusted)',()=>{
  const event=fullTendencyEvent('total_shots',23.5);
  const lambdas=sporting.deriveShotLambdas(event,'total_shots');
  assert.equal(lambdas.modelKind,'total_shots');
  assert.equal(lambdas.opponentAdjusted,true);
  // home expected = mean(home-for-at-home=13.1, away-against-away=12.4) = 12.75
  assert.equal(lambdas.homeLambda,12.75);
  // away expected = mean(away-for-away=10.7, home-against-home=9.8) = 10.25
  assert.equal(lambdas.awayLambda,10.25);
});

test('shots stay SHADOW_ONLY (never a real pick) even when the model produces a real positive-EV verdict',()=>{
  const event=fullTendencyEvent('total_shots',22.5,{odd:2.4,modelProbabilityPct:45});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.radarState,'BLOCKED');
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.equal(result.shadowOnly,true);
  assert.equal(result.shadowModelState,'SHADOW_ONLY');
  assert.ok(result.reasonCodes.includes('SHOTS_MODEL_CALIBRATION_PENDING'));
  // the real computed model must still be attached for the shadow ledger to compare later
  assert.equal(result.consensusTrace.independentModel.modelKind,'total_shots');
  assert.equal(result.consensusTrace.independentModel.opponentAdjusted,true);
  assert.match(result.sportingThesis,/remates/);
});

test('shots on target uses the onTarget/onTargetAgainst evidence, not total shots',()=>{
  const event=fullTendencyEvent('shots_on_target',9.5);
  const lambdas=sporting.deriveShotLambdas(event,'shots_on_target');
  assert.equal(lambdas.modelKind,'shots_on_target');
  assert.equal(lambdas.homeLambda,(5.1+4.9)/2);
  assert.equal(lambdas.awayLambda,(4.0+3.6)/2);
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.consensusTrace.independentModel.modelKind,'shots_on_target');
  assert.match(result.sportingThesis,/tiros a puerta/);
});

test('fails closed when the opponent\'s conceded-shots sample is missing, even if the team\'s own attacking sample is fine',()=>{
  const event=fullTendencyEvent('total_shots',23.5,{sportingAnalysis:{
    homeStatisticalTendency:shotTendency({forTotal:13.1,forOnTarget:5.1,againstTotal:9.8,againstOnTarget:3.6}),
    awayStatisticalTendency:{available:true,shots:{total:{perMatch:10.7,matches:10,home:{perMatch:null,matches:0},away:{perMatch:10.7,matches:6}},onTarget:{perMatch:4.0,matches:10,home:{perMatch:null,matches:0},away:{perMatch:4.0,matches:6}},totalAgainst:{perMatch:null,matches:0,home:{perMatch:null,matches:0},away:{perMatch:null,matches:0}},onTargetAgainst:{perMatch:null,matches:0,home:{perMatch:null,matches:0},away:{perMatch:null,matches:0}}}}
  }});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.ok(result.reasonCodes.includes('INDEPENDENT_SAMPLE_TOO_SMALL'));
});

test('fails closed when either team has fewer than 5 real matches overall',()=>{
  const event=fullTendencyEvent('total_shots',23.5,{sportingAnalysis:{
    homeStatisticalTendency:shotTendency({forTotal:13.1,forOnTarget:5.1,againstTotal:9.8,againstOnTarget:3.6,matches:4,venueMatches:4}),
    awayStatisticalTendency:shotTendency({forTotal:10.7,forOnTarget:4.0,againstTotal:12.4,againstOnTarget:4.9})
  }});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.ok(result.reasonCodes.includes('INDEPENDENT_SAMPLE_TOO_SMALL'));
});

test('non-full-match period is left to the base model chain unmodified',()=>{
  const event=fullTendencyEvent('total_shots',23.5,{period:'first_half'});
  const result=sporting.applySportingProbabilityModel(event);
  assert.notEqual(result.consensusTrace?.independentModel?.modelKind,'total_shots');
});

test('team_shots prices only the named team, opponent-adjusted, and stays SHADOW_ONLY',()=>{
  const event=fullTendencyEvent('team_shots',12.5,{team:'Home',odd:2.5,modelProbabilityPct:45});
  const teamLambda=sporting.deriveTeamShotLambda(event,'total_shots');
  assert.equal(teamLambda.side,'home');
  assert.equal(teamLambda.lambda,12.75);
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.radarState,'BLOCKED');
  assert.equal(result.shadowOnly,true);
  assert.equal(result.consensusTrace.independentModel.modelKind,'team_shots');
});

test('team_shots fails closed when event.team does not exactly match either side',()=>{
  const event=fullTendencyEvent('team_shots',12.5,{team:'Some Other Club'});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.ok(result.reasonCodes.includes('INDEPENDENT_TEAM_IDENTITY_UNRESOLVED'));
});

test('team_shots_on_target prices the away team when named',()=>{
  const event=fullTendencyEvent('team_shots_on_target',4.5,{team:'Away'});
  const teamLambda=sporting.deriveTeamShotLambda(event,'shots_on_target');
  assert.equal(teamLambda.side,'away');
  assert.equal(teamLambda.lambda,(4.0+3.6)/2);
});
