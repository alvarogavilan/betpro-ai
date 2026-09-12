const test=require('node:test');
const assert=require('node:assert/strict');
const {
  evaluateMarketOpportunity,
  opportunityScore,
  rankVerifiedMarketOpportunities,
  marketMinSignalCount
}=require('../src/intelligence/live-market-opportunity-ranker');

const live=(overrides={})=>({minute:61,evidence:{score:72,signalCount:4,minute:61},...overrides});

test('ranks the highest expected value across exact verified live markets',()=>{
  const ranked=rankVerifiedMarketOpportunities([
    live({market:'next_goal',selection:'home',bet365Verified:true,bet365Quote:{price:2.1},modelProbability:0.51}),
    live({market:'corners_live',selection:'over',line:8.5,bet365Verified:true,bet365Quote:{price:1.95},modelProbability:0.62,evidence:{score:78,signalCount:5,totalCorners:8,minute:61}}),
    live({market:'cards_live',selection:'over',line:4.5,bet365Verified:false,bet365Quote:{price:2.2},modelProbability:0.7,evidence:{score:90,signalCount:6,totalCards:4,minute:61}})
  ]);
  assert.equal(ranked.length,2);
  assert.equal(ranked[0].market,'corners_live');
  assert.equal(ranked[0].marketFamily,'corners');
  assert.equal(ranked[0].opportunityRank,1);
  assert.ok(ranked[0].expectedValue>ranked[1].expectedValue);
  assert.ok(ranked[0].edge>=0.03);
});

test('never treats an unverified Bet365 market as selectable',()=>{
  const ranked=rankVerifiedMarketOpportunities([
    live({market:'shots_live',selection:'over',line:25.5,bet365Verified:false,bet365Quote:{price:2.4},modelProbability:0.7,evidence:{score:99,signalCount:9,totalShots:28,minute:70}}),
    live({market:'total_goals_live',selection:'over',line:2.5,bet365Verified:true,bet365Quote:{price:1.9},modelProbability:0.58,evidence:{score:62,signalCount:3,minute:61}})
  ]);
  assert.deepEqual(ranked.map(item=>item.market),['total_goals_live']);
});

test('requires probability, exact line, minute and sufficient observable signals',()=>{
  const missingProbability=evaluateMarketOpportunity({
    market:'corners_live',line:9.5,minute:60,bet365Verified:true,bet365Quote:{price:2.05},evidence:{score:85,signalCount:4,totalCorners:10}
  });
  assert.ok(missingProbability.rejectionReasons.includes('MODEL_PROBABILITY_REQUIRED'));

  const missingLine=evaluateMarketOpportunity(live({market:'corners_live',bet365Verified:true,bet365Quote:{price:2.05},modelProbability:0.58}));
  assert.ok(missingLine.rejectionReasons.includes('EXACT_LIVE_LINE_REQUIRED'));

  const missingMinute=evaluateMarketOpportunity({market:'next_goal',selection:'home',bet365Verified:true,bet365Quote:{price:2.1},modelProbability:0.55,evidence:{signalCount:4}});
  assert.ok(missingMinute.rejectionReasons.includes('LIVE_MINUTE_REQUIRED'));

  const shallow=evaluateMarketOpportunity(live({market:'next_goal',selection:'home',bet365Verified:true,bet365Quote:{price:2.1},modelProbability:0.55,evidence:{signalCount:2,minute:61}}));
  assert.ok(shallow.rejectionReasons.includes('LIVE_SIGNAL_COUNT_INSUFFICIENT'));
});

test('uses market-specific signal minima for independent pace markets',()=>{
  assert.equal(marketMinSignalCount({market:'corners_live'}),1);
  assert.equal(marketMinSignalCount({market:'cards_live'}),1);
  assert.equal(marketMinSignalCount({market:'shots_live'}),2);
  assert.equal(marketMinSignalCount({market:'next_goal'}),3);

  const corners=evaluateMarketOpportunity(live({market:'corners_live',selection:'over',line:8.5,bet365Verified:true,bet365Quote:{price:2},modelProbability:0.62,evidence:{signalCount:1,totalCorners:8,minute:61}}));
  assert.equal(corners.rejectionReasons.includes('LIVE_SIGNAL_COUNT_INSUFFICIENT'),false);

  const cards=evaluateMarketOpportunity(live({market:'cards_live',selection:'over',line:4.5,bet365Verified:true,bet365Quote:{price:2},modelProbability:0.62,evidence:{signalCount:1,totalCards:4,minute:61}}));
  assert.equal(cards.rejectionReasons.includes('LIVE_SIGNAL_COUNT_INSUFFICIENT'),false);

  const shotsTooShallow=evaluateMarketOpportunity(live({market:'shots_live',selection:'over',line:23.5,bet365Verified:true,bet365Quote:{price:2},modelProbability:0.62,evidence:{signalCount:1,totalShots:20,minute:61}}));
  assert.ok(shotsTooShallow.rejectionReasons.includes('LIVE_SIGNAL_COUNT_INSUFFICIENT'));
});

test('requires material live edge and expected value instead of any positive difference',()=>{
  const weak=evaluateMarketOpportunity(live({market:'next_goal',selection:'home',bet365Verified:true,bet365Quote:{price:2},modelProbability:0.515}));
  assert.equal(weak.selectionEligible,false);
  assert.ok(weak.rejectionReasons.includes('MINIMUM_LIVE_EDGE_REQUIRED'));
  assert.ok(weak.rejectionReasons.includes('MINIMUM_LIVE_EXPECTED_VALUE_REQUIRED'));
});

test('does not award fixed preference to any market family',()=>{
  const result=evaluateMarketOpportunity(live({market:'next_goal',bet365Verified:true,bet365Quote:{price:2},modelProbability:0.6,evidence:{score:75,signalCount:4,minute:61}}));
  const corners=evaluateMarketOpportunity(live({market:'corners_live',line:8.5,bet365Verified:true,bet365Quote:{price:2},modelProbability:0.6,evidence:{score:75,signalCount:4,minute:61}}));
  assert.equal(result.expectedValue,corners.expectedValue);
  assert.equal(result.edge,corners.edge);
  assert.equal(result.opportunityScore,corners.opportunityScore);
});

test('keeps opportunity scores bounded',()=>{
  const highScore=opportunityScore(live({market:'corners_live',line:20.5,bet365Verified:true,bet365Quote:{price:50},modelProbability:1,evidence:{score:100,signalCount:100,totalCorners:20,minute:75}}));
  assert.ok(highScore>0&&highScore<=100);
  assert.equal(opportunityScore({market:'other',bet365Verified:true,bet365Quote:{price:2},modelProbability:0}),0);
});
