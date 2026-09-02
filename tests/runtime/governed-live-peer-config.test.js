const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function tomlValue(source,key){const match=source.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`,'m'));return match?match[1]:'';}

// 2026-09-02: the account owner explicitly authorized a Bet365-only LIVE gate in an interactive
// session -- see docs/LIVE_POLICY_AUTHORITY.md. Deliberate, recorded exception to the general
// "never lower bookmaker minimums" rule, scoped to LIVE bookmaker count only, because the
// odds-api.io account plan only covers Bet365 + Winamax FR (issue #837).
test('production LIVE requests Bet365 and no peer bookmaker',async()=>{
  const source=fs.readFileSync('wrangler.toml','utf8');
  const configured=tomlValue(source,'BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS');
  const module=await import('../../src/orchestration/governed-pick-review-cycle.js?governed-live-bet365-only');
  const names=module.liveBookmakers({BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:configured});
  assert.deepEqual(names,['Bet365']);
});
