const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

function source(file){return fs.readFileSync(path.join(process.cwd(),file),'utf8');}
function assertMandatoryThreeBookmakers(value){
  assert.match(value,/bookmakerCount\s*<\s*3|bookmakers\.size\s*<\s*3/);
  assert.match(value,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(value,/BET365/);
  assert.match(value,/peerDepthOptional:false/);
  assert.doesNotMatch(value,/peerDepthOptional:true/);
}

test('LIVE governed review requires Bet365 plus at least three exact bookmakers',()=>{
  const value=source('src/orchestration/governed-pick-review-cycle.js');
  assertMandatoryThreeBookmakers(value);
  assert.match(value,/BET365_VERIFICATION_REQUIRED/);
  assert.match(value,/live-three-bookmaker-price-depth-v1/);
});

test('CEO LIVE gated preview cannot bypass the three-bookmaker minimum',()=>{
  const value=source('src/operations/ceo-live-candidate-gated-preview-v3.js');
  assertMandatoryThreeBookmakers(value);
  assert.match(value,/BET365_EXACT_QUOTE_REQUIRED/);
});
