import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const governedPath = new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url);
const policyPath = new URL('../src/policy/live-policy.js', import.meta.url);
const wranglerPath = new URL('../wrangler.toml', import.meta.url);

// 2026-09-02: the >=3-bookmaker gate now lives in src/policy/live-policy.js
// (evaluateLiveBookmakerPolicy) and governed-pick-review-cycle.js delegates to it, rather than
// inlining the "bookmakerCount<3" check directly. Check the policy module for the real contract
// and the caller for delegation, instead of grepping the caller for source text that moved.
test('governed LIVE review requires Bet365 plus at least three exact bookmakers', async () => {
  const governedSource = await readFile(governedPath, 'utf8');
  const policySource = await readFile(policyPath, 'utf8');
  assert.match(governedSource, /evaluateLiveBookmakerPolicy/);
  assert.match(policySource, /bookmakers\.length<LIVE_MINIMUM_BOOKMAKERS_REQUIRED\)blockers\.push\('THREE_BOOKMAKER_CONSENSUS_REQUIRED'\)/);
  assert.match(policySource, /LIVE_MINIMUM_BOOKMAKERS_REQUIRED\s*=\s*3/);
  assert.match(policySource, /LIVE_PEER_DEPTH_OPTIONAL\s*=\s*false/);
  assert.doesNotMatch(governedSource, /pricingPolicy:'BET365_ONLY'/);
});

// The >=3-bookmaker gate is enforced against whatever quotes odds-api.io actually returns
// (see the test above), not against this request basket. The basket itself is capped at the
// odds-api.io account's real subscribed plan (issue #837: requesting names outside the plan
// 403s the entire response, opportunistic Bet365 supplement included), so it must include
// Bet365 but must NOT be widened past what the account can actually serve.
test('LIVE provider configuration requests Bet365 and stays within the subscribed odds-api.io plan', async () => {
  const source = await readFile(wranglerPath, 'utf8');
  const match = source.match(/BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS\s*=\s*"([^"]+)"/);
  assert.ok(match);
  const books = [...new Set(match[1].split(',').map(value => value.trim().toLowerCase()).filter(Boolean))];
  assert.ok(books.includes('bet365'));
  assert.deepEqual(books, ['bet365', 'winamax fr']);
});
