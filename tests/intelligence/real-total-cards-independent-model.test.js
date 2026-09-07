const test=require('node:test');
const assert=require('node:assert/strict');
const sporting=require('../../src/intelligence/sporting-probability-model.js');
const analysis=require('../../src/operations/comprehensive-prematch-market-analysis.js');

const timestamp=new Date().toISOString();
function cardTendency({overall,overallMatches=10,venue,venueMatches=6}){return{available:true,cards:{total:{perMatch:overall,matches:overallMatches,home:{perMatch:venue,matches:venueMatches},away:{perMatch:venue,matches:venueMatches}}}};}
function cardEvent(overrides={}){return{eventId:'cards-1',competition:'Test',kickoff:new Date(Date.now()+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',market:'total_cards',family:'total_cards',period:'full_match',line:4.5,selection:'over',odd:1.95,modelProbabilityPct:55,valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',confidence:35,dataQuality:50,risk:75,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:[analysis.INDEPENDENT_PENDING_BLOCKER],blockedReasons:[analysis.INDEPENDENT_PENDING_BLOCKER],availableOdds:[{bookmaker:'Bet365',decimalOdd:1.95,quoteTimestamp:timestamp}],bet365Reference:{bookmaker:'Bet365',decimalOdd:1.95,quoteTimestamp:timestamp},metricsSource:{mode:sporting.INDEPENDENT_PENDING_MODE},intelligenceEvidence:{joined:true},sportingAnalysis:{homeStatisticalTendency:cardTendency({overall:3.1,venue:3.2}),awayStatisticalTendency:cardTendency({overall:2.7,venue:2.8})},...overrides};}

test('total cards uses real home/away card tendencies and can produce a conservative EV verdict',()=>{
  const event=cardEvent();
  const lambdas=sporting.deriveCardLambdas(event);
  assert.equal(lambdas.modelKind,'cards');
  assert.equal(lambdas.homeLambda,3.2);
  assert.equal(lambdas.awayLambda,2.8);
  const profile=sporting.totalCardsProfile(event,lambdas);
  assert.ok(profile.win>0.70&&profile.win<0.72);
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.metricsSource.mode,sporting.INDEPENDENT_MODE);
  assert.equal(result.ruleStatus,'PASSED');
  assert.equal(result.radarState,'ANALYZE');
  assert.equal(result.consensusTrace.independentModel.modelKind,'cards');
  assert.equal(result.consensusTrace.independentModel.totalExpectedCards,6);
  assert.ok(result.expectedValue>=2);
  assert.ok(result.expectedEdge>=1.5);
  assert.match(result.sportingThesis,/tarjetas/);
  assert.equal(result.metricsSource.modelProbabilityPct,'independent_real_card_tendency_poisson_conservative_lower_bound');
});

test('total cards remains fail-closed when either team lacks five real card samples',()=>{
  const event=cardEvent({sportingAnalysis:{homeStatisticalTendency:cardTendency({overall:3.1,overallMatches:4,venue:3.2,venueMatches:4}),awayStatisticalTendency:cardTendency({overall:2.7,venue:2.8})}});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.ok(result.reasonCodes.includes('INDEPENDENT_SAMPLE_TOO_SMALL'));
});
