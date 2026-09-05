const test=require('node:test');
const assert=require('node:assert/strict');
const sporting=require('../../src/intelligence/sporting-probability-model.js');

const timestamp=new Date().toISOString();
function cornerTendency({overall,overallMatches=10,venue,venueMatches=6}){
  return{available:true,fixturesScanned:overallMatches,matchesWithRealStatisticsData:overallMatches,corners:{perMatch:overall,matches:overallMatches,home:{perMatch:venue,matches:venueMatches},away:{perMatch:venue,matches:venueMatches}},source:'real ingested api-football fixture statistics and events; zero new API calls'};
}
function cornerEvent(overrides={}){
  return{
    eventId:'corners-real-1',sport:'football',competition:'Test',market:'total_corners',family:'total_corners',period:'full_match',line:9.5,selection:'over',
    odd:2,modelProbabilityPct:50,valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',confidence:35,dataQuality:70,risk:75,
    radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:['SINGLE_BOOKMAKER_SPORTING_EVIDENCE_REQUIRED'],blockedReasons:['SINGLE_BOOKMAKER_SPORTING_EVIDENCE_REQUIRED'],
    availableOdds:[{bookmaker:'Bet365',decimalOdd:2,quoteTimestamp:timestamp}],bet365Reference:{bookmaker:'Bet365',decimalOdd:2,quoteTimestamp:timestamp},
    metricsSource:{mode:sporting.INDEPENDENT_PENDING_MODE},intelligenceEvidence:{joined:true},
    sportingAnalysis:{homeStatisticalTendency:cornerTendency({overall:5.8,venue:6}),awayStatisticalTendency:cornerTendency({overall:4.8,venue:5})},
    ...overrides
  };
}

test('null sporting inputs stay missing instead of becoming fabricated zero',()=>{
  const lambdas=sporting.deriveLambdas({sportingAnalysis:{homeForm:{matches:5,averageGoalsFor:2,averageGoalsAgainst:null},awayForm:{matches:5,averageGoalsFor:1,averageGoalsAgainst:2}},historicalContext:{headToHead:{matches:0}}});
  assert.equal(lambdas,null);
});

test('total corners uses real home/away corner tendencies and can produce an independent EV verdict',()=>{
  const event=cornerEvent();
  const lambdas=sporting.deriveCornerLambdas(event);
  assert.equal(lambdas.modelKind,'corners');
  assert.equal(lambdas.homeLambda,6);
  assert.equal(lambdas.awayLambda,5);
  assert.equal(lambdas.homeVenueSplitUsed,true);
  assert.equal(lambdas.awayVenueSplitUsed,true);
  const profile=sporting.totalCornersProfile(event,lambdas);
  assert.ok(profile.win>0.65&&profile.win<0.67);
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.metricsSource.mode,sporting.INDEPENDENT_MODE);
  assert.equal(result.consensusTrace.independentModel.modelKind,'corners');
  assert.equal(result.consensusTrace.independentModel.totalExpectedCorners,11);
  assert.equal(result.ruleStatus,'PASSED');
  assert.ok(result.expectedValue>=2);
  assert.ok(result.expectedEdge>=1.5);
  assert.equal(result.reasonCodes.length,0);
});

test('total corners fails closed when either team lacks five real corner-stat matches',()=>{
  const event=cornerEvent({sportingAnalysis:{homeStatisticalTendency:cornerTendency({overall:5.8,overallMatches:4,venue:6,venueMatches:4}),awayStatisticalTendency:cornerTendency({overall:4.8,venue:5})}});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.ok(result.reasonCodes.includes('INDEPENDENT_SAMPLE_TOO_SMALL'));
  assert.equal(result.consensusTrace.independentModel.ready,false);
  assert.equal(result.consensusTrace.independentModel.modelKind,'corners');
});
