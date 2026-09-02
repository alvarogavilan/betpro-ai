import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LIVE_REQUIRED_BOOKMAKER,
  LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
  LIVE_PEER_DEPTH_OPTIONAL,
  evaluateLiveBookmakerPolicy
} from '../src/policy/live-policy.js';

test('executable LIVE authority requires Bet365 plus at least two exact peers',()=>{
  assert.equal(LIVE_REQUIRED_BOOKMAKER,'Bet365');
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED,3);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL,false);

  const onlyBet365=evaluateLiveBookmakerPolicy([{bookmaker:'Bet365',decimalOdd:1.75}]);
  assert.equal(onlyBet365.ok,false);
  assert.equal(onlyBet365.pricingPolicy,'BET365_PLUS_MARKET_CONSENSUS');
  assert.equal(onlyBet365.minimumBookmakersRequired,3);
  assert.equal(onlyBet365.peerDepthOptional,false);
  assert.deepEqual(onlyBet365.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const bet365PlusOne=evaluateLiveBookmakerPolicy([
    {bookmaker:'Bet365',decimalOdd:1.75},
    {bookmaker:'Winamax FR',decimalOdd:1.76}
  ]);
  assert.equal(bet365PlusOne.ok,false);
  assert.deepEqual(bet365PlusOne.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const threeWithBet365=evaluateLiveBookmakerPolicy([
    {bookmaker:'Bet365',decimalOdd:1.75},
    {bookmaker:'Winamax FR',decimalOdd:1.76},
    {bookmaker:'William Hill',decimalOdd:1.74}
  ]);
  assert.equal(threeWithBet365.ok,true);
  assert.deepEqual(threeWithBet365.blockers,[]);

  const threeWithoutBet365=evaluateLiveBookmakerPolicy([
    {bookmaker:'Winamax FR',decimalOdd:1.76},
    {bookmaker:'William Hill',decimalOdd:1.74},
    {bookmaker:'Betway',decimalOdd:1.77}
  ]);
  assert.equal(threeWithoutBet365.ok,false);
  assert.deepEqual(threeWithoutBet365.blockers,['BET365_VERIFICATION_REQUIRED']);
});

test('runtime delegates LIVE bookmaker gating to the policy module and keeps freshness controls unchanged',()=>{
  const source=readFileSync('src/orchestration/governed-pick-review-cycle.js','utf8');
  const config=readFileSync('wrangler.toml','utf8');
  const authority=readFileSync('docs/LIVE_POLICY_AUTHORITY.md','utf8');

  assert.match(source,/evaluateLiveBookmakerPolicy\(quotes\)/);
  assert.match(config,/BETPRO_PROVIDER_FRESHNESS_SECONDS = "900"/);
  assert.match(config,/BETPRO_CEO_LIVE_MIN_ODDS = "1.40"/);
  assert.match(authority,/minimumBookmakersRequired: 3/);
  assert.match(authority,/peerDepthOptional: false/);
  assert.match(authority,/BET365_PLUS_MARKET_CONSENSUS/);
  assert.match(authority,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
});