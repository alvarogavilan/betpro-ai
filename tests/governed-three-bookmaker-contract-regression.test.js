import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/orchestration/governed-pick-review-cycle.js', import.meta.url), 'utf8');

test('governed LIVE requires Bet365 only and treats every peer as optional context', () => {
  assert.match(source, /minimumBookmakersRequired:1/);
  assert.match(source, /peerDepthOptional:true/);
  assert.match(source, /DEFAULT_LIVE_CONSENSUS_BOOKMAKERS=\['Bet365'\]/);
  assert.doesNotMatch(source, /THREE_BOOKMAKER_CONSENSUS_REQUIRED/);
  assert.doesNotMatch(source, /minimumBookmakersRequired:3/);
  assert.doesNotMatch(source, /peerDepthOptional:false/);
  assert.doesNotMatch(source, /bookmakerCount<3/);
});
