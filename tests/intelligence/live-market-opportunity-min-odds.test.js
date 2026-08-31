const test=require('node:test');
const assert=require('node:assert/strict');
const ranker=require('../../src/intelligence/live-market-opportunity-ranker.js');

function candidate(decimalOdd){
  return {
    market:'total_goals_live',
    selection:'over',
    line:1.5,
    minute:55,
    signalCount:4,
    modelProbability:0.90,
    bet365Verified:true,
    bet365Quote:{bookmaker:'Bet365',decimalOdd},
    evidence:{scoreline:{total:1}}
  };
}

test('LIVE generation rejects Bet365 odds below the global 1.40 floor even with strong edge and EV',()=>{
  const result=ranker.evaluateMarketOpportunity(candidate(1.39));
  assert.equal(result.edge>0.03,true);
  assert.equal(result.expectedValue>0.05,true);
  assert.equal(result.selectionEligible,false);
  assert.ok(result.rejectionReasons.includes('MINIMUM_ODDS_1_40_REQUIRED'));
  assert.equal(result.qualityGates.minOdds,1.40);
});

test('LIVE generation allows exactly 1.40 when every other quality gate passes',()=>{
  const result=ranker.evaluateMarketOpportunity(candidate(1.40));
  assert.equal(result.selectionEligible,true);
  assert.equal(result.rejectionReasons.includes('MINIMUM_ODDS_1_40_REQUIRED'),false);
  assert.equal(result.qualityGates.minOdds,1.40);
});
