import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('governed LIVE fails closed unless Bet365 plus at least two exact peers are available',()=>{
  const source=readFileSync('src/orchestration/governed-pick-review-cycle.js','utf8');
  const config=readFileSync('wrangler.toml','utf8');

  assert.match(source,/MIN_LIVE_BOOKMAKERS=3/);
  assert.match(source,/bookmakerCount<MIN_LIVE_BOOKMAKERS\)blockers\.push\('THREE_BOOKMAKER_CONSENSUS_REQUIRED'\)/);
  assert.match(source,/minimumBookmakersRequired:MIN_LIVE_BOOKMAKERS,peerDepthOptional:false/);
  assert.doesNotMatch(source,/minimumBookmakersRequired:1,peerDepthOptional:true/);

  const liveLine=config.split('\n').find(line=>line.startsWith('BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS'))||'';
  assert.match(liveLine,/Bet365/);
  const configured=liveLine.split('=')[1]?.replaceAll('"','').split(',').map(value=>value.trim()).filter(Boolean)||[];
  assert.ok(new Set(configured.map(value=>value.toLowerCase())).size>=3,'LIVE config must request at least three distinct bookmakers');
});
