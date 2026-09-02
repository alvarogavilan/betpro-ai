const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function tomlValue(source,key){const match=source.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`,'m'));return match?match[1]:'';}

test('production LIVE requests Bet365 and no peer bookmaker',async()=>{
  const source=fs.readFileSync('wrangler.toml','utf8');
  const configured=tomlValue(source,'BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS');
  const module=await import('../../src/orchestration/governed-pick-review-cycle.js?governed-live-bet365-only');
  const names=module.liveBookmakers({BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:configured});

  assert.deepEqual(names,['Bet365']);
});
