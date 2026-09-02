const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function tomlValue(source,key){const match=source.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`,'m'));return match?match[1]:'';}

// 2026-08-09 (issue #837, CEO architectural directive): a live account diagnostic confirmed this
// odds-api.io plan only has Bet365 and Winamax FR selected -- requesting names the plan doesn't
// cover made the whole multi-bookmaker request capability-blocked (real HTTP 403). odds-api.io is
// now an opportunistic, non-blocking Bet365/peer supplement only; the unchanged
// MIN_VALID_BOOKMAKERS=3 / Bet365-mandatory gate is enforced downstream, not by this basket size.
test('production LIVE consensus requests only the bookmakers this odds-api.io account actually has selected',async()=>{
  const source=fs.readFileSync('wrangler.toml','utf8');
  const configured=tomlValue(source,'BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS');
  const module=await import('../../src/orchestration/governed-pick-review-cycle.js?governed-live-peer');
  const names=module.liveBookmakers({BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:configured});
  assert.deepEqual(names,['Bet365','Winamax FR']);
});
