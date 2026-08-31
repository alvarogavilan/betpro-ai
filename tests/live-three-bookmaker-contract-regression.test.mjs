import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const SOURCE = new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url);

test('LIVE keeps Bet365 mandatory while peer-bookmaker depth is auxiliary', async () => {
  const source = await readFile(SOURCE, 'utf8');

  assert.doesNotMatch(source, /bookmakerCount<3\)blockers\.push\('THREE_BOOKMAKER_CONSENSUS_REQUIRED'\)/);
  assert.doesNotMatch(source, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(source, /if\(!bet365\)blockers\.push\('BET365_VERIFICATION_REQUIRED'\)/);
  assert.match(source, /peerDepthOptional\s*:\s*true/);
  assert.match(source, /live-bet365-primary-price-depth-v1/);
});
