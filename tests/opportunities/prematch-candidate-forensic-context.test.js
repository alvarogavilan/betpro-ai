const test=require('node:test');
const assert=require('node:assert/strict');
const {normalizeOpportunity,buildForensicContext}=require('../../src/opportunities/opportunity-normalizer');

test('discarded PREMATCH opportunity preserves exact private fixture, Bet365 and model context',()=>{
  const input={
    eventId:'fixture-123',homeTeam:'Real Home',awayTeam:'Real Away',competition:'Real League',kickoff:'2026-09-06T18:00:00.000Z',
    market:'asian_handicap',family:'asian_handicap',selection:'home',line:-0.5,period:'full_match',
    bookmaker:'Bet365',odd:1.4,quoteTimestamp:'2026-09-06T17:55:00.000Z',
    availableOdds:[{bookmaker:'Bet365',decimalOdd:1.4,quoteTimestamp:'2026-09-06T17:55:00.000Z'}],
    modelProbabilityPct:82.05,fairOdd:1.22,expectedEdge:10.62,expectedValue:null,
    confidence:75,dataQuality:80,risk:20,radarState:'BLOCKED',ruleStatus:'BLOCKED',
    blockedReasons:['EXPECTED_VALUE_MISSING'],reasonCodes:['EXPECTED_VALUE_MISSING'],
    metricsSource:{mode:'sporting-independent-v1'},
    consensusTrace:{valueLane:'BET365_INDEPENDENT',independentModel:{model:'asian-handicap-history-v1',homeMatches:8,awayMatches:7,h2hMatches:3}}
  };
  const result=normalizeOpportunity(input,0);
  assert.equal(result.forensicContext.private,true);
  assert.deepEqual(result.forensicContext.fixture,{home:'Real Home',away:'Real Away',competition:'Real League',kickoff:'2026-09-06T18:00:00.000Z'});
  assert.deepEqual(result.forensicContext.market,{family:'asian_handicap',selection:'home',line:-0.5,period:'full_match'});
  assert.equal(result.forensicContext.pricing.bookmaker,'Bet365');
  assert.equal(result.forensicContext.pricing.decimalOdd,1.4);
  assert.equal(result.forensicContext.pricing.quoteTimestamp,'2026-09-06T17:55:00.000Z');
  assert.equal(result.forensicContext.pricing.breakEvenProbabilityPct,71.43);
  assert.equal(result.forensicContext.model.modelProbabilityPct,82.05);
  assert.equal(result.forensicContext.model.fairOdd,1.22);
  assert.equal(result.forensicContext.model.expectedEdgePct,10.62);
  assert.equal(result.forensicContext.model.expectedValuePct,null);
  assert.deepEqual(result.forensicContext.model.independentSample,{homeMatches:8,awayMatches:7,h2hMatches:3,homeCornersMatches:null,awayCornersMatches:null,model:'asian-handicap-history-v1',status:null});
  assert.ok(result.blockedReasons.includes('EXPECTED_VALUE_MISSING'));
});

test('forensic context never coerces missing Bet365 odd or EV to zero',()=>{
  const context=buildForensicContext({homeTeam:'A',awayTeam:'B',market:'btts',selection:'yes',period:'full_match',modelProbabilityPct:null,fairOdd:null},{expectedEdge:NaN,expectedValue:NaN},null);
  assert.equal(context.pricing.decimalOdd,null);
  assert.equal(context.pricing.breakEvenProbabilityPct,null);
  assert.equal(context.model.modelProbabilityPct,null);
  assert.equal(context.model.expectedEdgePct,null);
  assert.equal(context.model.expectedValuePct,null);
});
