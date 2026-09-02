import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
  LIVE_PEER_DEPTH_OPTIONAL
} from '../src/policy/live-policy.js';

const source = await readFile(new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url), 'utf8');

test('governed LIVE requires Bet365 only and delegates to the policy module', () => {
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED, 1);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL, true);
  assert.match(source, /evaluateLiveBookmakerPolicy/);
  assert.doesNotMatch(source, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.doesNotMatch(source, /minimumBookmakersRequired\s*:\s*3\b/);
});
