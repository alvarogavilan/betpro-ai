const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

function source(file){return fs.readFileSync(path.join(process.cwd(),file),'utf8');}
function assertBet365PrimaryPeerOptional(value){
  assert.doesNotMatch(value,/bookmakerCount\s*<\s*3/);
  assert.doesNotMatch(value,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.doesNotMatch(value,/THREE_FRESH_EXACT_BOOKMAKERS_REQUIRED/);
  assert.match(value,/BET365/);
  assert.match(value,/peerDepthOptional:true/);
}

test('LIVE governed review keeps Bet365 mandatory while peer-bookmaker depth is optional',()=>{
  const value=source('src/orchestration/governed-pick-review-cycle.js');
  assertBet365PrimaryPeerOptional(value);
  assert.match(value,/BET365_VERIFICATION_REQUIRED/);
  assert.match(value,/live-bet365-primary-price-depth-v1/);
});

test('CEO LIVE gated preview cannot reintroduce a three-bookmaker veto',()=>{
  const value=source('src/operations/ceo-live-candidate-gated-preview-v3.js');
  assertBet365PrimaryPeerOptional(value);
  assert.match(value,/BET365_EXACT_QUOTE_REQUIRED/);
});
