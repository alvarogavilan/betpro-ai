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

// 2026-09-02: the >=3-bookmaker check now lives in src/policy/live-policy.js
// (evaluateLiveBookmakerPolicy), which governed-pick-review-cycle.js delegates to, instead of
// being inlined here. Check for delegation and the real policy module's contract instead of
// literal source text that moved.
test('LIVE governed review requires Bet365 plus at least three exact bookmakers',()=>{
  const value=source('src/orchestration/governed-pick-review-cycle.js');
  const policy=source('src/policy/live-policy.js');
  assert.match(value,/evaluateLiveBookmakerPolicy/);
  assert.match(value,/BET365_VERIFICATION_REQUIRED/);
  assert.match(policy,/LIVE_MINIMUM_BOOKMAKERS_REQUIRED\s*=\s*3/);
  assert.match(policy,/LIVE_PEER_DEPTH_OPTIONAL\s*=\s*false/);
  assert.match(policy,/bookmakers\.length\s*<\s*LIVE_MINIMUM_BOOKMAKERS_REQUIRED/);
  assert.match(policy,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(policy,/BET365/);
});

// KNOWN OPEN QUESTION -- not resolved by this commit, left failing on purpose:
// src/operations/ceo-live-candidate-gated-preview-v3.js is a CEO/admin-gated manual preview
// (called from live-candidate-preview-page.js and the manual Telegram send in
// live-prematch-entrypoint-v51.js), not the autonomous governed committee pipeline -- a human
// already reviews its output directly. Its Bet365-only, peerDepthOptional:true behavior may be
// an intentional separate lane analogous to the documented BET365_INDEPENDENT lane (a human
// personally reviews and takes responsibility for a single-bookmaker-verified pick), or it may
// be the same regression that governed-pick-review-cycle.js had. This needs an explicit human
// decision (does the CEO manual-preview lane require 3 bookmakers or not?), not a silent fix in
// either direction, so it is intentionally left red pending that decision -- see the PR/issue
// discussion for context rather than "fixing" this assertion.
test('CEO LIVE gated preview cannot bypass the three-bookmaker minimum',()=>{
  const value=source('src/operations/ceo-live-candidate-gated-preview-v3.js');
  assertMandatoryThreeBookmakers(value);
  assert.match(value,/BET365_EXACT_QUOTE_REQUIRED/);
});
