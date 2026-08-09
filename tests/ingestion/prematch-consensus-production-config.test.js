const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function quotedVar(source,name){
  const match=source.match(new RegExp(`^${name}\\s*=\\s*"([^"]+)"$`,'m'));
  return match?.[1]||null;
}

// 2026-08-09 (issue #837, CEO architectural directive): a live account diagnostic confirmed
// odds-api.io's real plan only has Bet365 and Winamax FR selected -- requesting names the plan
// doesn't cover made the whole multi-bookmaker request capability-blocked (real HTTP 403).
// odds-api.io is now an opportunistic, non-blocking Bet365 supplement only; The Odds API's own
// raw feed supplies real peers #2/#3 directly, and the unchanged MIN_VALID_BOOKMAKERS=3 /
// Bet365-mandatory gate is enforced downstream in feed-pipeline.js, not by this basket size.
test('prematch and LIVE request only the bookmakers this odds-api.io account actually has selected',()=>{
  const wrangler=fs.readFileSync('wrangler.toml','utf8');
  const prematch=quotedVar(wrangler,'BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS');
  const live=quotedVar(wrangler,'BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS');
  assert.equal(prematch,live);
  const bookmakers=prematch.split(',').map(value=>value.trim()).filter(Boolean);
  assert.deepEqual(bookmakers,['Bet365','Winamax FR']);
});

test('production preserves peer coverage and forces a bounded governed multimarket scan',()=>{
  const wrangler=fs.readFileSync('wrangler.toml','utf8');
  assert.equal(quotedVar(wrangler,'BETPRO_THE_ODDS_API_REGIONS'),'eu,uk');
  assert.equal(quotedVar(wrangler,'BETPRO_THE_ODDS_API_MARKETS'),'h2h,totals,btts,spreads');
  const scanVersion=quotedVar(wrangler,'BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION');
  assert.match(scanVersion,/^2026-\d{2}-\d{2}-.+/);
  assert.equal(quotedVar(wrangler,'BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS'),'3');
  assert.equal(quotedVar(wrangler,'BETPRO_CRON_DRY_RUN'),'true');
  assert.equal(quotedVar(wrangler,'BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED'),'true');
});

test('prematch adapter consumes the configured basket and retains the three-bookmaker Bet365 gate',()=>{
  const adapter=fs.readFileSync('src/ingestion/odds-api-io-bet365-adapter.js','utf8');
  assert.match(adapter,/BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS/);
  assert.match(adapter,/books\.size\s*>=\s*3/);
  assert.match(adapter,/hasBet365/);
});
