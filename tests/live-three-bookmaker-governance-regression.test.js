import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const governedPath = new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url);
const policyPath = new URL('../src/policy/live-policy.js', import.meta.url);
const wranglerPath = new URL('../wrangler.toml', import.meta.url);

// 2026-09-02: the account owner explicitly authorized a Bet365-only LIVE gate in an interactive
// session -- see docs/LIVE_POLICY_AUTHORITY.md. Deliberate, recorded exception to the general
// "never lower bookmaker minimums" rule, scoped to LIVE bookmaker count only, because the
// odds-api.io account plan only covers Bet365 + Winamax FR (issue #837).
test('governed LIVE uses the Bet365-only policy and no three-bookmaker blocker', async () => {
  const governedSource = await readFile(governedPath, 'utf8');
  const policySource = await readFile(policyPath, 'utf8');
  assert.match(governedSource, /evaluateLiveBookmakerPolicy/);
  assert.match(policySource, /LIVE_MINIMUM_BOOKMAKERS_REQUIRED\s*=\s*1/);
  assert.match(policySource, /LIVE_PEER_DEPTH_OPTIONAL\s*=\s*true/);
  assert.match(policySource, /pricingPolicy:'BET365_ONLY'/);
  assert.doesNotMatch(policySource, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
});

test('LIVE provider configuration requests Bet365 and no peer bookmaker', async () => {
  const source = await readFile(wranglerPath, 'utf8');
  const match = source.match(/BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS\s*=\s*"([^"]+)"/);
  assert.ok(match);
  const books = [...new Set(match[1].split(',').map(value => value.trim().toLowerCase()).filter(Boolean))];
  assert.deepEqual(books, ['bet365']);
});
