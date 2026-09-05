const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/orchestration/governed-pick-review-cycle.js?bet365Gate=${sequence}`);}

// 2026-09-03 (issue #837, owner-authorized GLOBAL Bet365-only policy, superseding the
// 2026-09-02 LIVE-only note below): src/policy/live-policy.js now has
// LIVE_MINIMUM_BOOKMAKERS_REQUIRED=1, LIVE_PEER_DEPTH_OPTIONAL=false -- a lone exact Bet365 quote
// clears the gate on its own; there is no peer depth left to be "optional" about. Verified
// empirically.
test('LIVE bookmaker gate accepts one exact Bet365 quote alone',async()=>{
  const {evaluateLiveConsensusCandidate}=await loadModule();
  const selected={market:'next_goal',selection:'home',line:null,period:'live'};
  const quote={bookmaker:'Bet365',market:'next_goal',selection:'home',line:null,period:'live',timestamp:'2026-08-30T18:30:00.000Z',decimalOdd:2.05};
  const result=evaluateLiveConsensusCandidate(selected,[quote]);
  assert.equal(result.ok,true);
  assert.equal(result.bookmakerCount,1);
  assert.equal(result.bet365.bookmaker,'Bet365');
  assert.equal(result.peerDepthOptional,false);
  assert.deepEqual(result.blockers,[]);
});

test('LIVE bookmaker gate still rejects peer-only depth when Bet365 is absent',async()=>{
  const {evaluateLiveConsensusCandidate}=await loadModule();
  const selected={market:'next_goal',selection:'home',line:null,period:'live'};
  const quotes=[
    {bookmaker:'SingBet',market:'next_goal',selection:'home',line:null,period:'live',timestamp:'2026-08-30T18:30:00.000Z',decimalOdd:2.08},
    {bookmaker:'Unibet',market:'next_goal',selection:'home',line:null,period:'live',timestamp:'2026-08-30T18:30:00.000Z',decimalOdd:2.02}
  ];
  const result=evaluateLiveConsensusCandidate(selected,quotes);
  assert.equal(result.ok,false);
  assert.equal(result.bet365,null);
  assert.equal(result.blockers.includes('BET365_VERIFICATION_REQUIRED'),true);
});

test('canonical LIVE builder fails closed when consensus is incorrectly marked ok without Bet365',async()=>{
  const {buildLiveCanonicalPick}=await loadModule();
  const result=buildLiveCanonicalPick({
    event:{radar:{bestVerifiedMarket:{market:'next_goal',selection:'home',line:null,period:'live'}}},
    consensus:{ok:true,bet365:null,quotes:[],bookmakerCount:0,blockers:[]}
  });
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['BET365_VERIFICATION_REQUIRED']);
});
