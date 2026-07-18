const test=require('node:test');
const assert=require('node:assert/strict');
const {opportunityScore,rankVerifiedMarketOpportunities}=require('../src/intelligence/live-market-opportunity-ranker');

test('ranks the strongest verified evidence instead of defaulting to a result market',()=>{
  const ranked=rankVerifiedMarketOpportunities([
    {market:'next_goal',selection:'home',bet365Verified:true,bet365Quote:{price:1.8},evidence:{score:64,signalCount:3}},
    {market:'corners_live',selection:'over',bet365Verified:true,bet365Quote:{price:2.05},evidence:{score:78,signalCount:5,totalCorners:8,minute:61}},
    {market:'cards_live',selection:'over',bet365Verified:false,bet365Quote:{price:2.2},evidence:{score:90,signalCount:6,totalCards:4}}
  ]);
  assert.equal(ranked.length,2);
  assert.equal(ranked[0].market,'corners_live');
  assert.equal(ranked[0].marketFamily,'corners');
  assert.equal(ranked[0].opportunityRank,1);
  assert.ok(ranked[0].opportunityScore>ranked[1].opportunityScore);
});

test('never treats an unverified Bet365 market as selectable',()=>{
  const ranked=rankVerifiedMarketOpportunities([
    {market:'shots_live',selection:'over',bet365Verified:false,evidence:{score:99,signalCount:9,totalShots:28}},
    {market:'total_goals_live',selection:'over',bet365Verified:true,bet365Quote:{price:1.9},evidence:{score:62,signalCount:3}}
  ]);
  assert.deepEqual(ranked.map(item=>item.market),['total_goals_live']);
});

test('keeps opportunity scores bounded and evidence-driven',()=>{
  assert.equal(opportunityScore({market:'corners_live',bet365Quote:{price:50},evidence:{score:500,signalCount:100,totalCorners:20}}),100);
  assert.equal(opportunityScore({market:'other',evidence:{score:-100,signalCount:-10}}),0);
});
