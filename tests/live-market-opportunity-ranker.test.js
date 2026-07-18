const test=require('node:test');
const assert=require('node:assert/strict');
const {
  evaluateMarketOpportunity,
  opportunityScore,
  rankVerifiedMarketOpportunities
}=require('../src/intelligence/live-market-opportunity-ranker');

test('ranks the highest expected value instead of defaulting to a result market',()=>{
  const ranked=rankVerifiedMarketOpportunities([
    {market:'next_goal',selection:'home',bet365Verified:true,bet365Quote:{price:2.1},modelProbability:0.51,evidence:{score:72,signalCount:3}},
    {market:'corners_live',selection:'over',bet365Verified:true,bet365Quote:{price:1.95},modelProbability:0.62,evidence:{score:78,signalCount:5,totalCorners:8,minute:61}},
    {market:'cards_live',selection:'over',bet365Verified:false,bet365Quote:{price:2.2},modelProbability:0.7,evidence:{score:90,signalCount:6,totalCards:4}}
  ]);
  assert.equal(ranked.length,2);
  assert.equal(ranked[0].market,'corners_live');
  assert.equal(ranked[0].marketFamily,'corners');
  assert.equal(ranked[0].opportunityRank,1);
  assert.ok(ranked[0].expectedValue>ranked[1].expectedValue);
  assert.ok(ranked[0].edge>0);
});

test('never treats an unverified Bet365 market as selectable',()=>{
  const ranked=rankVerifiedMarketOpportunities([
    {market:'shots_live',selection:'over',bet365Verified:false,bet365Quote:{price:2.4},modelProbability:0.7,evidence:{score:99,signalCount:9,totalShots:28}},
    {market:'total_goals_live',selection:'over',bet365Verified:true,bet365Quote:{price:1.9},modelProbability:0.58,evidence:{score:62,signalCount:3}}
  ]);
  assert.deepEqual(ranked.map(item=>item.market),['total_goals_live']);
});

test('requires a model probability and positive expected value',()=>{
  const missingProbability=evaluateMarketOpportunity({
    market:'corners_live',bet365Verified:true,bet365Quote:{price:2.05},evidence:{score:85,totalCorners:10}
  });
  assert.equal(missingProbability.selectionEligible,false);
  assert.ok(missingProbability.rejectionReasons.includes('MODEL_PROBABILITY_REQUIRED'));

  const negativeValue=evaluateMarketOpportunity({
    market:'btts_live',bet365Verified:true,bet365Quote:{price:1.7},modelProbability:0.5,evidence:{score:80}
  });
  assert.equal(negativeValue.selectionEligible,false);
  assert.ok(negativeValue.rejectionReasons.includes('NO_POSITIVE_EXPECTED_VALUE'));
});

test('does not award fixed preference to any market family',()=>{
  const result=evaluateMarketOpportunity({
    market:'next_goal',bet365Verified:true,bet365Quote:{price:2},modelProbability:0.6,evidence:{score:75,signalCount:4}
  });
  const corners=evaluateMarketOpportunity({
    market:'corners_live',bet365Verified:true,bet365Quote:{price:2},modelProbability:0.6,evidence:{score:75,signalCount:4}
  });
  assert.equal(result.expectedValue,corners.expectedValue);
  assert.equal(result.edge,corners.edge);
  assert.equal(result.opportunityScore,corners.opportunityScore);
});

test('keeps opportunity scores bounded',()=>{
  const highScore=opportunityScore({market:'corners_live',bet365Verified:true,bet365Quote:{price:50},modelProbability:1,evidence:{score:100,signalCount:100,totalCorners:20}});
  assert.ok(highScore>0&&highScore<=100);
  assert.equal(opportunityScore({market:'other',bet365Verified:true,bet365Quote:{price:2},modelProbability:0}),0);
});