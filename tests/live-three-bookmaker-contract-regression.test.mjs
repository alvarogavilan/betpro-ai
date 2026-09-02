import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const governedSource = await readFile(new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url), 'utf8');
const policySource = await readFile(new URL('../src/policy/live-policy.js', import.meta.url), 'utf8');

test('LIVE delegates to mandatory three-bookmaker policy', () => {
  assert.match(governedSource, /evaluateLiveBookmakerPolicy/);
  assert.match(policySource, /LIVE_MINIMUM_BOOKMAKERS_REQUIRED\s*=\s*3/);
  assert.match(policySource, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
});
