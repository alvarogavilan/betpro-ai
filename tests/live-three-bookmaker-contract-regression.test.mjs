import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const SOURCE = new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url);

// 2026-09-02: this test previously asserted the OPPOSITE of the project's own immutable rule
// ("Bet365 plus at least two distinct real bookmakers") by locking in a Bet365-only (1-bookmaker)
// gate and forbidding THREE_BOOKMAKER_CONSENSUS_REQUIRED from ever reappearing in this file. The
// gate itself now lives in src/policy/live-policy.js (evaluateLiveBookmakerPolicy), not inlined
// here, so this checks that governed-pick-review-cycle.js delegates to it rather than re-asserting
// literal source patterns that no longer exist in this file after that refactor.
test('LIVE bookmaker gate is delegated to the governed three-bookmaker policy module', async () => {
  const source = await readFile(SOURCE, 'utf8');

  assert.match(source, /evaluateLiveBookmakerPolicy/);
  assert.doesNotMatch(source, /minimumBookmakersRequired\s*:\s*1\b/);
  assert.doesNotMatch(source, /peerDepthOptional\s*:\s*true\b/);
});
