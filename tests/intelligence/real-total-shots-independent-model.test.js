const test=require('node:test');
const assert=require('node:assert/strict');
const sporting=require('../../src/intelligence/sporting-probability-model.js');
const analysis=require('../../src/operations/comprehensive-prematch-market-analysis.js');

const timestamp=new Date().toISOString();
function shotTendency({overallTotal,overallOnTarget,overallMatches=10,venueTotal,venueOnTarget,venueMatches=6}){
  return{available:true,shots:{
    total:{perMatch:overallTotal,matches:overallMatches,home:{perMatch:venueTotal,matches:venueMatches},away:{perMatch:venueTotal,matches:venueMatches}},
    onTarget:{perMatch:overallOnTarget,matches:overallMatches,home:{perMatch:venueOnTarget,matches:venueMatches},away:{perMatch:venueOnTarget,matches:venueMatches}}
  }};
}
function shotsEvent(family,line,overrides={}){
  return{eventId:'shots-1',competition:'Test',kickoff:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',market:family,family,period:'full_match',line,selection:'over',odd:1.95,modelProbabilityPct:55,valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',confidence:35,dataQuality:50,risk:75,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:[analysis.INDEPENDENT_PENDING_BLOCKER],blockedReasons:[analysis.INDEPENDENT_PENDING_BLOCKER],availableOdds:[{bookmaker:'Bet365',decimalOdd:1.95,quoteTimestamp:timestamp}],bet365Reference:{bookmaker:'Bet365',decimalOdd:1.95,quoteTimestamp:timestamp},metricsSource:{mode:sporting.INDEPENDENT_PENDING_MODE},intelligenceEvidence:{joined:true},
  sportingAnalysis:{
    homeStatisticalTendency:shotTendency({overallTotal:13.1,overallOnTarget:5.1,venueTotal:13.4,venueOnTarget:5.3}),
    awayStatisticalTendency:shotTendency({overallTotal:10.7,overallOnTarget:4.0,venueTotal:10.9,venueOnTarget:4.1})
  },...overrides};
}

test('total shots uses real home/away shot tendencies and can produce a conservative EV verdict',()=>{
  const event=shotsEvent('total_shots',22.5);
  const lambdas=sporting.deriveShotLambdas(event,'total');
  assert.equal(lambdas.modelKind,'shots_total');
  assert.equal(lambdas.homeLambda,13.4);
  assert.equal(lambdas.awayLambda,10.9);
  const profile=sporting.totalShotsProfile(event,lambdas);
  assert.ok(profile.win>0&&profile.win<1);
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.metricsSource.mode,sporting.INDEPENDENT_MODE);
  assert.equal(result.consensusTrace.independentModel.modelKind,'shots_total');
  assert.equal(result.consensusTrace.independentModel.totalShotsExpected,24.3);
  assert.match(result.sportingThesis,/remates/);
  assert.equal(result.metricsSource.modelProbabilityPct,'independent_real_shot_tendency_poisson_conservative_lower_bound');
});

test('shots on target uses the onTarget tendency, not total shots',()=>{
  const event=shotsEvent('shots_on_target',8.5);
  const lambdas=sporting.deriveShotLambdas(event,'onTarget');
  assert.equal(lambdas.modelKind,'shots_onTarget');
  assert.equal(lambdas.homeLambda,5.3);
  assert.equal(lambdas.awayLambda,4.1);
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.consensusTrace.independentModel.modelKind,'shots_onTarget');
  assert.match(result.sportingThesis,/tiros a puerta/);
});

test('total shots remains fail-closed when either team lacks five real shot samples',()=>{
  const event=shotsEvent('total_shots',22.5,{sportingAnalysis:{
    homeStatisticalTendency:shotTendency({overallTotal:13.1,overallOnTarget:5.1,overallMatches:4,venueTotal:13.4,venueOnTarget:5.3,venueMatches:4}),
    awayStatisticalTendency:shotTendency({overallTotal:10.7,overallOnTarget:4.0,venueTotal:10.9,venueOnTarget:4.1})
  }});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.ok(result.reasonCodes.includes('INDEPENDENT_SAMPLE_TOO_SMALL'));
});

test('non-full-match period is left to the base model chain unmodified',()=>{
  const event=shotsEvent('total_shots',22.5,{period:'first_half'});
  const result=sporting.applySportingProbabilityModel(event);
  assert.notEqual(result.consensusTrace?.independentModel?.modelKind,'shots_total');
});
