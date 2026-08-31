import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url), 'utf8');

test('governed LIVE keeps Bet365 plus >=3 exact-bookmaker consensus', () => {
  assert.match(source, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.match(source, /minimumBookmakersRequired:3/);
  assert.match(source, /peerDepthOptional:false/);
  assert.match(source, /bookmakerCount<3/);
  assert.match(source, /Bet365','Winamax FR','SingBet','William Hill','Betway/);
  assert.doesNotMatch(source, /minimumBookmakersRequired:1/);
  assert.doesNotMatch(source, /peerDepthOptional:true/);
});
