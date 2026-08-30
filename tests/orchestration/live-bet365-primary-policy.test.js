const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

// Production policy boundary: LIVE is speed-sensitive and Bet365-primary; PREMATCH keeps market-depth consensus.
let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/orchestration/governed-pick-review-cycle.js?bet365Policy=${sequence}`);}

function selected(){return{market:'next_goal',selection:'home',line:null,period:'live',bet365Verified:true,selectionEligible:true};}
function quote(bookmaker,decimalOdd=2){return{bookmaker,market:'next_goal',selection:'home',line:null,period:'live',timestamp:'2026-08-30T09:00:00.000Z',decimalOdd};}

test('LIVE accepts one exact fresh Bet365 quote without requiring peer bookmakers',async()=>{
  const {evaluateLiveConsensusCandidate}=await loadModule();
  const result=evaluateLiveConsensusCandidate(selected(),[quote('Bet365')]);
  assert.equal(result.ok,true);
  assert.equal(result.bookmakerCount,1);
  assert.equal(result.bet365.bookmaker,'Bet365');
  assert.deepEqual(result.blockers,[]);
});

test('LIVE still fails closed when Bet365 is missing even if peers are present',async()=>{
  const {evaluateLiveConsensusCandidate}=await loadModule();
  const result=evaluateLiveConsensusCandidate(selected(),[quote('Winamax FR',2.02),quote('Unibet',1.98),quote('SingBet',2.01)]);
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('BET365_VERIFICATION_REQUIRED'),true);
});

test('PREMATCH retains the three-bookmaker hard gate',()=>{
  const source=fs.readFileSync(require.resolve('../../src/ingestion/feed-pipeline.js'),'utf8');
  assert.match(source,/const MIN_VALID_BOOKMAKERS\s*=\s*3;/);
  assert.match(source,/validBookmakers\|\|0\)<MIN_VALID_BOOKMAKERS/);
});