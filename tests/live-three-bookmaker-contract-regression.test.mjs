import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const GOVERNED_SOURCE = new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url);
const POLICY_SOURCE = new URL('../src/policy/live-policy.js', import.meta.url);

test('LIVE policy cannot regress to a three-bookmaker promotion gate', async () => {
  const governedSource = await readFile(GOVERNED_SOURCE, 'utf8');
  const policySource = await readFile(POLICY_SOURCE, 'utf8');

  assert.match(governedSource, /evaluateLiveBookmakerPolicy/);
  assert.match(policySource, /LIVE_MINIMUM_BOOKMAKERS_REQUIRED\s*=\s*1/);
  assert.match(policySource, /pricingPolicy:'BET365_ONLY'/);
  assert.doesNotMatch(policySource, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.doesNotMatch(policySource, /LIVE_MINIMUM_BOOKMAKERS_REQUIRED\s*=\s*3/);
});
