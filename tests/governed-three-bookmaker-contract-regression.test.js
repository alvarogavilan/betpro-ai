import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LIVE_MINIMUM_BOOKMAKERS_REQUIRED, LIVE_PEER_DEPTH_OPTIONAL } from '../src/policy/live-policy.js';

const source = await readFile(new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url), 'utf8');

test('governed LIVE requires Bet365 plus at least two exact peers', () => {
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED, 3);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL, false);
  assert.match(source, /evaluateLiveBookmakerPolicy/);
});
