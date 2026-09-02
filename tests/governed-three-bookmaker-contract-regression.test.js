import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LIVE_MINIMUM_BOOKMAKERS_REQUIRED, LIVE_PEER_DEPTH_OPTIONAL } from '../src/policy/live-policy.js';

const source = await readFile(new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url), 'utf8');

// 2026-09-02: this test previously locked in a Bet365-only (1-bookmaker) LIVE gate, directly
// contradicting the project's own immutable rule that governed LIVE promotion requires Bet365
// plus at least two distinct real bookmakers. See src/policy/live-policy.js and
// docs/LIVE_POLICY_AUTHORITY.md for the restored, correct contract.
test('governed LIVE requires Bet365 plus at least two exact peers, never Bet365-only', () => {
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED, 3);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL, false);
  assert.match(source, /evaluateLiveBookmakerPolicy/);
  assert.doesNotMatch(source, /minimumBookmakersRequired\s*:\s*1\b/);
  assert.doesNotMatch(source, /peerDepthOptional\s*:\s*true\b/);
});
