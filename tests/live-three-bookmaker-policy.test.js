import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('governed LIVE requires exact Bet365 but never blocks on peer bookmaker count',()=>{
  const source=readFileSync('src/orchestration/governed-pick-review-cycle.js','utf8');
  const config=readFileSync('wrangler.toml','utf8');

  assert.match(source,/DEFAULT_LIVE_CONSENSUS_BOOKMAKERS=\['Bet365'\]/);
  assert.match(source,/minimumBookmakersRequired:1,peerDepthOptional:true/);
  assert.doesNotMatch(source,/MIN_LIVE_BOOKMAKERS=3/);
  assert.doesNotMatch(source,/THREE_BOOKMAKER_CONSENSUS_REQUIRED/);

  const liveLine=config.split('\n').find(line=>line.startsWith('BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS'))||'';
  assert.equal(liveLine.trim(),'BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS = "Bet365"');
});
