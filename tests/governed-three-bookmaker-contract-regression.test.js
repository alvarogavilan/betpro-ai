import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LIVE_MINIMUM_BOOKMAKERS_REQUIRED, LIVE_PEER_DEPTH_OPTIONAL } from '../src/policy/live-policy.js';

const source = await readFile(new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url), 'utf8');

// Owner-authorized global contract: only Bet365 is queried and retained. No peer depth applies;
// every other quality, freshness, evidence and human-review gate remains fail-closed.
test('governed LIVE requires Bet365 only, per the owner-authorized exception', () => {
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED, 1);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL, false);
  assert.match(source, /evaluateLiveBookmakerPolicy/);
});
