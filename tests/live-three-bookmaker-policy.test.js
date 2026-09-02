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
  assert.equal(onlyBet365.minimumBookmakersRequired,3);
  assert.equal(onlyBet365.peerDepthOptional,false);
  assert.deepEqual(onlyBet365.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const threeBooks=evaluateLiveBookmakerPolicy([
    {bookmaker:'Bet365',decimalOdd:1.75},
    {bookmaker:'William Hill',decimalOdd:1.73},
    {bookmaker:'Betway',decimalOdd:1.72}
  ]);
  assert.equal(threeBooks.ok,true);
  assert.equal(threeBooks.bookmakerCount,3);

  const peersWithoutBet365=evaluateLiveBookmakerPolicy([
    {bookmaker:'William Hill'},
    {bookmaker:'Betway'},
    {bookmaker:'SingBet'}
  ]);
  assert.equal(peersWithoutBet365.ok,false);
  assert.deepEqual(peersWithoutBet365.blockers,['BET365_VERIFICATION_REQUIRED']);
});

test('runtime config requests enough bookmakers to satisfy the governed gate',()=>{
  const source=readFileSync('src/orchestration/governed-pick-review-cycle.js','utf8');
  const config=readFileSync('wrangler.toml','utf8');
  const authority=readFileSync('docs/LIVE_POLICY_AUTHORITY.md','utf8');

  assert.match(source,/evaluateLiveBookmakerPolicy\(quotes\)/);
  const liveLine=config.split('\n').find(line=>line.startsWith('BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS'))||'';
  assert.match(liveLine,/Bet365/);
  const configured=liveLine.split('=')[1]?.replaceAll('"','').split(',').map(value=>value.trim()).filter(Boolean)||[];
  assert.ok(new Set(configured.map(value=>value.toLowerCase())).size>=3,'LIVE config must request at least three distinct bookmakers');
  assert.match(authority,/minimumBookmakersRequired: 3/);
  assert.match(authority,/peerDepthOptional: false/);
  assert.match(authority,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
});
