import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVE_REQUIRED_BOOKMAKER,
  LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
  LIVE_PEER_DEPTH_OPTIONAL,
  evaluateLiveBookmakerPolicy
} from '../src/policy/live-policy.js';

test('governed LIVE requires Bet365 plus at least three distinct bookmakers',()=>{
  assert.equal(LIVE_REQUIRED_BOOKMAKER,'Bet365');
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED,3);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL,false);

  const onlyBet365=evaluateLiveBookmakerPolicy([{bookmaker:'Bet365',decimalOdd:1.75}]);
  assert.equal(onlyBet365.ok,false);
  assert.deepEqual(onlyBet365.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const twoBooks=evaluateLiveBookmakerPolicy([
    {bookmaker:'Bet365',decimalOdd:1.75},
    {bookmaker:'Winamax FR',decimalOdd:1.76}
  ]);
  assert.equal(twoBooks.ok,false);
  assert.deepEqual(twoBooks.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const threeBooks=evaluateLiveBookmakerPolicy([
    {bookmaker:'Bet365',decimalOdd:1.75},
    {bookmaker:'Winamax FR',decimalOdd:1.76},
    {bookmaker:'William Hill',decimalOdd:1.74}
  ]);
  assert.equal(threeBooks.ok,true);
  assert.deepEqual(threeBooks.blockers,[]);

  const threeWithoutBet365=evaluateLiveBookmakerPolicy([
    {bookmaker:'Winamax FR',decimalOdd:1.76},
    {bookmaker:'William Hill',decimalOdd:1.74},
    {bookmaker:'Betway',decimalOdd:1.73}
  ]);
  assert.equal(threeWithoutBet365.ok,false);
  assert.deepEqual(threeWithoutBet365.blockers,['BET365_VERIFICATION_REQUIRED']);
});
