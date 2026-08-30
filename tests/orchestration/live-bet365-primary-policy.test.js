const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('LIVE keeps Bet365 mandatory while peer-bookmaker depth is optional',()=>{
  const source=fs.readFileSync(path.join(process.cwd(),'src/orchestration/governed-pick-review-cycle.js'),'utf8');
  assert.doesNotMatch(source,/bookmakerCount<3/);
  assert.doesNotMatch(source,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(source,/BET365_VERIFICATION_REQUIRED/);
  assert.match(source,/peerDepthOptional:true/);
  assert.match(source,/live-bet365-primary-price-depth-v1/);
});
