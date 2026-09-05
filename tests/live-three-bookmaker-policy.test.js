import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LIVE_REQUIRED_BOOKMAKER,
  LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
  LIVE_PEER_DEPTH_OPTIONAL,
  evaluateLiveBookmakerPolicy
} from '../src/policy/live-policy.js';

// 2026-09-02: the account owner explicitly authorized a Bet365-only LIVE gate in an interactive
// session -- see docs/LIVE_POLICY_AUTHORITY.md. This is a deliberate, recorded exception to the
// general "never lower bookmaker minimums" rule, made because the odds-api.io account plan only
// covers Bet365 + Winamax FR (issue #837), so a real >=3-bookmaker LIVE consensus is not
// achievable today. Scoped to LIVE bookmaker count only; no other gate is relaxed.
test('executable LIVE authority requires Bet365 as the only bookmaker gate',()=>{
  assert.equal(LIVE_REQUIRED_BOOKMAKER,'Bet365');
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED,1);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL,false);

  const onlyBet365=evaluateLiveBookmakerPolicy([{bookmaker:'Bet365',decimalOdd:1.75}]);
  assert.equal(onlyBet365.ok,true);
  assert.equal(onlyBet365.pricingPolicy,'BET365_ONLY');
  assert.equal(onlyBet365.minimumBookmakersRequired,1);
  assert.equal(onlyBet365.peerDepthOptional,false);
  assert.deepEqual(onlyBet365.blockers,[]);

  const mixed=evaluateLiveBookmakerPolicy([
    {bookmaker:'Bet365',decimalOdd:1.75},
    {bookmaker:'Winamax FR',decimalOdd:1.80}
  ]);
  assert.equal(mixed.ok,true);
  assert.equal(mixed.bookmakerCount,1);
  assert.equal(mixed.bet365.bookmaker,'Bet365');
  assert.equal(Object.hasOwn(mixed,'peerBookmakers'),false);

  const withoutBet365=evaluateLiveBookmakerPolicy([{bookmaker:'Winamax FR',decimalOdd:1.76}]);
  assert.equal(withoutBet365.ok,false);
  assert.deepEqual(withoutBet365.blockers,['BET365_VERIFICATION_REQUIRED']);

  const empty=evaluateLiveBookmakerPolicy([]);
  assert.equal(empty.ok,false);
  assert.deepEqual(empty.blockers,['BET365_VERIFICATION_REQUIRED']);
});

test('runtime config requests Bet365 only for LIVE and delegates the gate to the policy module',()=>{
  const source=readFileSync('src/orchestration/governed-pick-review-cycle.js','utf8');
  const config=readFileSync('wrangler.toml','utf8');
  const authority=readFileSync('docs/LIVE_POLICY_AUTHORITY.md','utf8');

  assert.match(source,/evaluateLiveBookmakerPolicy\(quotes\)/);
  const liveLine=config.split('\n').find(line=>line.startsWith('BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS'))||'';
  assert.match(liveLine,/Bet365/);
  const configured=liveLine.split('=')[1]?.replaceAll('"','').split(',').map(value=>value.trim()).filter(Boolean)||[];
  assert.deepEqual(configured.map(value=>value.toLowerCase()),['bet365']);
  assert.match(authority,/minimumBookmakersRequired: 1/);
  assert.match(authority,/peerDepthOptional: false/);
  assert.match(authority,/BET365_ONLY/);
});
