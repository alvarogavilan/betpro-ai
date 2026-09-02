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

test('executable LIVE authority requires Bet365 plus two exact peers', () => {
  assert.equal(LIVE_REQUIRED_BOOKMAKER, 'Bet365');
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED, 3);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL, false);
  assert.equal(LIVE_CEO_MAX_QUOTE_AGE_SECONDS, 60);

  const onlyBet365 = evaluateLiveBookmakerPolicy([{bookmaker:'Bet365', decimalOdd:1.75}]);
  assert.equal(onlyBet365.ok, false);
  assert.deepEqual(onlyBet365.blockers, ['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const threeBooks = evaluateLiveBookmakerPolicy([
    {bookmaker:'Bet365', decimalOdd:1.75},
    {bookmaker:'Pinnacle', decimalOdd:1.78},
    {bookmaker:'William Hill', decimalOdd:1.76}
  ]);
  assert.equal(threeBooks.ok, true);
  assert.equal(threeBooks.bookmakerCount, 3);

  const noBet365 = evaluateLiveBookmakerPolicy([
    {bookmaker:'Pinnacle', decimalOdd:1.78},
    {bookmaker:'William Hill', decimalOdd:1.76},
    {bookmaker:'Betfair', decimalOdd:1.77}
  ]);
  assert.equal(noBet365.ok, false);
  assert.deepEqual(noBet365.blockers, ['BET365_VERIFICATION_REQUIRED']);
});

test('authority preserves downstream safety controls', () => {
  const source = readFileSync('src/orchestration/governed-pick-review-cycle.js', 'utf8');
  const policy = readFileSync('src/policy/live-policy.js', 'utf8');
  const config = readFileSync('wrangler.toml', 'utf8');
  const authority = readFileSync('docs/LIVE_POLICY_AUTHORITY.md', 'utf8');
  assert.match(source, /evaluateLiveBookmakerPolicy\(quotes\)/);
  assert.match(policy, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(config, /BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.match(authority, /minimumBookmakersRequired: 3/);
  assert.match(authority, /PENDING_HUMAN_REVIEW/);
  assert.match(authority, /No automatic betting or payments/);
});
