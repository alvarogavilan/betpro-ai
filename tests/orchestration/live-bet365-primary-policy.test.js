const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('LIVE preserves Bet365 plus minimum three-bookmaker consensus gate',()=>{
  const source=fs.readFileSync(path.join(process.cwd(),'src/orchestration/governed-pick-review-cycle.js'),'utf8');
  assert.match(source,/bookmakerCount<3/);
  assert.match(source,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(source,/BET365_VERIFICATION_REQUIRED/);
  assert.doesNotMatch(source,/peerDepthOptional:true/);
  assert.doesNotMatch(source,/peerDepthMandatory:false/);
});
