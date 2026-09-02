const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/orchestration/governed-pick-review-cycle.js?bet365Gate=${sequence}`);}

// 2026-09-02 (commit bd047a92, "restore mandatory 3-bookmaker LIVE consensus"): Bet365 alone no
// longer clears the gate -- src/policy/live-policy.js requires LIVE_MINIMUM_BOOKMAKERS_REQUIRED=3
// with LIVE_PEER_DEPTH_OPTIONAL=false. A lone exact Bet365 quote is correctly blocked; three
// distinct exact bookmakers (Bet365 mandatory among them) clears it.
test('LIVE bookmaker gate requires three distinct exact bookmakers; a lone Bet365 quote is blocked',async()=>{
  const {evaluateLiveConsensusCandidate}=await loadModule();
  const selected={market:'next_goal',selection:'home',line:null,period:'live'};
  const quote={bookmaker:'Bet365',market:'next_goal',selection:'home',line:null,period:'live',timestamp:'2026-08-30T18:30:00.000Z',decimalOdd:2.05};
  const bet365Only=evaluateLiveConsensusCandidate(selected,[quote]);
  assert.equal(bet365Only.ok,false);
  assert.equal(bet365Only.bookmakerCount,1);
  assert.equal(bet365Only.bet365.bookmaker,'Bet365');
  assert.equal(bet365Only.peerDepthOptional,false);
  assert.deepEqual(bet365Only.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const quotes=[
    quote,
    {bookmaker:'SingBet',market:'next_goal',selection:'home',line:null,period:'live',timestamp:'2026-08-30T18:30:00.000Z',decimalOdd:2.08},
    {bookmaker:'Unibet',market:'next_goal',selection:'home',line:null,period:'live',timestamp:'2026-08-30T18:30:00.000Z',decimalOdd:2.02}
  ];
  const withThree=evaluateLiveConsensusCandidate(selected,quotes);
  assert.equal(withThree.ok,true);
  assert.equal(withThree.bookmakerCount,3);
  assert.deepEqual(withThree.blockers,[]);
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
