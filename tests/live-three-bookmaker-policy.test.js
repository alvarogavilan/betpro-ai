import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LIVE_REQUIRED_BOOKMAKER,
  LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
  LIVE_PEER_DEPTH_OPTIONAL,
  evaluateLiveBookmakerPolicy
} from '../src/policy/live-policy.js';

test('executable LIVE authority requires Bet365 plus at least three distinct bookmakers',()=>{
  assert.equal(LIVE_REQUIRED_BOOKMAKER,'Bet365');
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED,3);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL,false);

  const onlyBet365=evaluateLiveBookmakerPolicy([{bookmaker:'Bet365',decimalOdd:1.75}]);
  assert.equal(onlyBet365.ok,false);
  assert.deepEqual(onlyBet365.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const two=evaluateLiveBookmakerPolicy([
    {bookmaker:'Bet365',decimalOdd:1.75},
    {bookmaker:'Winamax FR',decimalOdd:1.76}
  ]);
  assert.equal(two.ok,false);
  assert.deepEqual(two.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const three=evaluateLiveBookmakerPolicy([
    {bookmaker:'Bet365',decimalOdd:1.75},
    {bookmaker:'Winamax FR',decimalOdd:1.76},
    {bookmaker:'William Hill',decimalOdd:1.74}
  ]);
  assert.equal(three.ok,true);
  assert.deepEqual(three.blockers,[]);

  const noBet365=evaluateLiveBookmakerPolicy([
    {bookmaker:'Winamax FR',decimalOdd:1.76},
    {bookmaker:'William Hill',decimalOdd:1.74},
    {bookmaker:'Betway',decimalOdd:1.73}
  ]);
  assert.equal(noBet365.ok,false);
  assert.deepEqual(noBet365.blockers,['BET365_VERIFICATION_REQUIRED']);
});

test('governed cycle delegates LIVE bookmaker authority to the fail-closed policy module',()=>{
  const source=readFileSync('src/orchestration/governed-pick-review-cycle.js','utf8');
  const authority=readFileSync('docs/LIVE_POLICY_AUTHORITY.md','utf8');
  assert.match(source,/evaluateLiveBookmakerPolicy\(quotes\)/);
  assert.match(authority,/minimumBookmakersRequired: 3/);
  assert.match(authority,/peerDepthOptional: false/);
  assert.match(authority,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
});
