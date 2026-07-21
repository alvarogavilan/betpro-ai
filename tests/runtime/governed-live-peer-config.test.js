const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function tomlValue(source,key){const match=source.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`,'m'));return match?match[1]:'';}

test('production LIVE consensus requests the governed selected Winamax peer and not failed Unibet',async()=>{
  const source=fs.readFileSync('wrangler.toml','utf8');
  const configured=tomlValue(source,'BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS');
  const module=await import('../../src/orchestration/governed-pick-review-cycle.js?governed-live-peer');
  const names=module.liveBookmakers({BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:configured});
  assert.equal(names[0],'Bet365');
  assert.equal(names.includes('Winamax FR'),true);
  assert.equal(names.includes('Unibet'),false);
  assert.equal(new Set(names.map(name=>name.toLowerCase())).size,names.length);
  assert.ok(names.length>=3,'three-bookmaker requirement remains possible and unchanged');
});
