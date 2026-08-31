import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const SOURCE = new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url);

test('LIVE keeps Bet365 plus at least three exact bookmakers as a hard gate', async () => {
  const source = await readFile(SOURCE, 'utf8');

  assert.match(source, /bookmakerCount<3\)blockers\.push\('THREE_BOOKMAKER_CONSENSUS_REQUIRED'\)/);
  assert.match(source, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(source, /if\(!bet365\)blockers\.push\('BET365_VERIFICATION_REQUIRED'\)/);
  assert.doesNotMatch(source, /peerDepthOptional\s*:\s*true/);
  assert.match(source, /live-three-bookmaker-price-depth-v1/);
});
