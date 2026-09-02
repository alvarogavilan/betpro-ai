import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LIVE_REQUIRED_BOOKMAKER,
  LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
  LIVE_PEER_DEPTH_OPTIONAL,
  LIVE_CEO_MAX_QUOTE_AGE_SECONDS,
  evaluateLiveBookmakerPolicy
} from '../src/policy/live-policy.js';

test('executable LIVE authority requires Bet365 as the only bookmaker gate', () => {
  assert.equal(LIVE_REQUIRED_BOOKMAKER, 'Bet365');
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED, 1);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL, true);
  assert.equal(LIVE_CEO_MAX_QUOTE_AGE_SECONDS, 60);

  const onlyBet365 = evaluateLiveBookmakerPolicy([{bookmaker:'Bet365', decimalOdd:1.75}]);
  assert.equal(onlyBet365.ok, true);
  assert.equal(onlyBet365.pricingPolicy, 'BET365_ONLY');
  assert.equal(onlyBet365.minimumBookmakersRequired, 1);
  assert.equal(onlyBet365.peerDepthOptional, true);
  assert.deepEqual(onlyBet365.blockers, []);

  const withoutBet365 = evaluateLiveBookmakerPolicy([{bookmaker:'Winamax FR', decimalOdd:1.76}]);
  assert.equal(withoutBet365.ok, false);
  assert.deepEqual(withoutBet365.blockers, ['BET365_VERIFICATION_REQUIRED']);

  const empty = evaluateLiveBookmakerPolicy([]);
  assert.equal(empty.ok, false);
  assert.deepEqual(empty.blockers, ['BET365_VERIFICATION_REQUIRED']);
});

test('runtime and authority forbid a three-bookmaker blocker while preserving safety gates', () => {
  const source = readFileSync('src/orchestration/governed-pick-review-cycle.js', 'utf8');
  const policy = readFileSync('src/policy/live-policy.js', 'utf8');
  const config = readFileSync('wrangler.toml', 'utf8');
  const authority = readFileSync('docs/LIVE_POLICY_AUTHORITY.md', 'utf8');

  assert.match(source, /evaluateLiveBookmakerPolicy\(quotes\)/);
  assert.doesNotMatch(policy, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(config, /BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS\s*=\s*"Bet365"/);
  assert.match(config, /BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.match(authority, /minimumBookmakersRequired: 1/);
  assert.match(authority, /PENDING_HUMAN_REVIEW/);
  assert.match(authority, /No automatic betting or payments/);
});
