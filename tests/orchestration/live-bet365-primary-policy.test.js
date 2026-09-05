const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

function source(file){return fs.readFileSync(path.join(process.cwd(),file),'utf8');}
function assertBet365OnlyPolicy(value){
  assert.match(value,/BET365/);
  assert.match(value,/minimumBookmakersRequired:1/);
  assert.match(value,/peerDepthOptional:false/);
  assert.doesNotMatch(value,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
}

// 2026-09-02: the account owner explicitly authorized a Bet365-only LIVE gate in an interactive
// session -- see docs/LIVE_POLICY_AUTHORITY.md and issue #837's latest comment. The >=3-bookmaker
// check lived in src/policy/live-policy.js (evaluateLiveBookmakerPolicy), which
// governed-pick-review-cycle.js delegates to; both now reflect Bet365-only.
test('LIVE governed review requires Bet365 only, per the owner-authorized policy',()=>{
  const value=source('src/orchestration/governed-pick-review-cycle.js');
  const policy=source('src/policy/live-policy.js');
  assert.match(value,/evaluateLiveBookmakerPolicy/);
  assert.match(value,/BET365_VERIFICATION_REQUIRED/);
  assert.match(policy,/LIVE_MINIMUM_BOOKMAKERS_REQUIRED\s*=\s*1/);
  assert.match(policy,/LIVE_PEER_DEPTH_OPTIONAL\s*=\s*false/);
  assert.doesNotMatch(policy,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(policy,/BET365/);
});

// Previously an open question: does the CEO manual-preview lane require 3 bookmakers or is it an
// intentional separate Bet365-only lane? Resolved by the same owner authorization above, which
// applies to LIVE bookmaker count generally, not just the autonomous governed pipeline --
// ceo-live-candidate-gated-preview-v3.js already matches Bet365-only on current main.
test('CEO LIVE gated preview uses the same Bet365-only policy as the governed pipeline',()=>{
  const value=source('src/operations/ceo-live-candidate-gated-preview-v3.js');
  assertBet365OnlyPolicy(value);
  assert.match(value,/BET365_EXACT_QUOTE_REQUIRED/);
});
