import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LIVE_MINIMUM_BOOKMAKERS_REQUIRED, LIVE_PEER_DEPTH_OPTIONAL } from '../src/policy/live-policy.js';

const source = await readFile(new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url), 'utf8');

// 2026-09-02: the account owner explicitly authorized a Bet365-only LIVE gate in an interactive
// session (docs/LIVE_POLICY_AUTHORITY.md), because the odds-api.io account plan only covers
// Bet365 + Winamax FR, making a real >=3-bookmaker LIVE consensus unachievable today. This is a
// deliberate, recorded exception to the general "never lower bookmaker minimums" rule, scoped to
// LIVE bookmaker count only -- it does not relax any other gate and does not apply to PREMATCH.
test('governed LIVE requires Bet365 only, per the owner-authorized exception', () => {
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED, 1);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL, true);
  assert.match(source, /evaluateLiveBookmakerPolicy/);
});
