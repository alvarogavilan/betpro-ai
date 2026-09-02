import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const SOURCE = new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url);

// 2026-09-02: the actual bookmaker-count contract (Bet365-only for LIVE, per the owner-authorized
// exception in docs/LIVE_POLICY_AUTHORITY.md) lives in src/policy/live-policy.js
// (evaluateLiveBookmakerPolicy), not inlined here, so this only checks that
// governed-pick-review-cycle.js delegates to that module rather than hardcoding its own
// contradictory literal values.
test('LIVE bookmaker gate is delegated to the governed three-bookmaker policy module', async () => {
  const source = await readFile(SOURCE, 'utf8');

  assert.match(source, /evaluateLiveBookmakerPolicy/);
  assert.doesNotMatch(source, /minimumBookmakersRequired\s*:\s*1\b/);
  assert.doesNotMatch(source, /peerDepthOptional\s*:\s*true\b/);
});
