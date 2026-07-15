const test=require('node:test');
const assert=require('node:assert/strict');
const { buildAccumulator }=require('../src/intelligence/football-accumulator-risk-engine');

function leg(overrides={}){
  return {
    fixtureId:'fixture-a',
    market:'total_goals',
    selection:'over',
    line:2.5,
    modelProbability:0.68,
    decimalOdd:1.85,
    bet365Verified:true,
    humanReviewRequired:true,
    sportingThesis:'Sustained attacking pressure supported by live statistics.',
    sameGameCorrelationVerified:true,
    ...overrides
  };
}

test('approves only a positive-edge verified accumulator for human review',()=>{
  const result=buildAccumulator([
    leg(),
    leg({ fixtureId:'fixture-b',market:'btts',selection:'yes',line:null,modelProbability:0.66,decimalOdd:1.9 })
  ]);
  assert.equal(result.approved,true);
  assert.equal(result.status,'ACCUMULATOR_READY_FOR_HUMAN_REVIEW');
  assert.equal(result.humanReviewRequired,true);
  assert.equal(result.publish,false);
  assert.equal(result.betting,false);
});

test('rejects unverified same-game correlation',()=>{
  const result=buildAccumulator([
    leg({ sameGameCorrelationVerified:false }),
    leg({ market:'btts',selection:'yes',line:null,sameGameCorrelationVerified:false })
  ]);
  assert.equal(result.approved,false);
  assert.ok(result.blockers.includes('UNVERIFIED_SAME_GAME_CORRELATION'));
});

test('rejects legs without Bet365 verification or sporting thesis',()=>{
  const result=buildAccumulator([
    leg({ bet365Verified:false }),
    leg({ fixtureId:'fixture-b',sportingThesis:'' })
  ]);
  assert.equal(result.approved,false);
  assert.ok(result.blockers.includes('BET365_VERIFICATION_REQUIRED'));
  assert.ok(result.blockers.includes('SPORTING_THESIS_REQUIRED'));
});