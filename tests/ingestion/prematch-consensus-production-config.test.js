const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function quotedVar(source,name){
  const match=source.match(new RegExp(`^${name}\\s*=\\s*"([^"]+)"$`,'m'));
  return match?.[1]||null;
}

test('prematch and LIVE use the same governed multi-bookmaker basket',()=>{
  const wrangler=fs.readFileSync('wrangler.toml','utf8');
  const prematch=quotedVar(wrangler,'BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS');
  const live=quotedVar(wrangler,'BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS');
  assert.equal(prematch,live);
  const bookmakers=prematch.split(',').map(value=>value.trim()).filter(Boolean);
  assert.equal(bookmakers[0],'Bet365');
  assert.ok(new Set(bookmakers.map(value=>value.toLowerCase())).size>=3);
  assert.ok(bookmakers.includes('Winamax FR'));
  assert.ok(bookmakers.includes('William Hill'));
});

test('current production config preserves peer coverage and a bounded governed scan',()=>{
  const wrangler=fs.readFileSync('wrangler.toml','utf8');
  assert.equal(quotedVar(wrangler,'BETPRO_THE_ODDS_API_REGIONS'),'eu,uk');
  assert.equal(quotedVar(wrangler,'BETPRO_THE_ODDS_API_MARKETS'),'h2h,totals,btts,spreads');
  assert.equal(quotedVar(wrangler,'BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION'),'2026-07-27-ordered-prematch-handoff-v94');
  assert.equal(quotedVar(wrangler,'BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS'),'3');
  assert.equal(quotedVar(wrangler,'BETPRO_CRON_DRY_RUN'),'true');
  assert.equal(quotedVar(wrangler,'BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED'),'true');
});

test('prematch adapter consumes the configured basket and retains the three-bookmaker Bet365 gate',()=>{
  const adapter=fs.readFileSync('src/ingestion/odds-api-io-bet365-adapter.js','utf8');
  assert.match(adapter,/BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS/);
  assert.match(adapter,/GOVERNED_PREMATCH_MARKETS/);
  assert.match(adapter,/completeBookmakersForMarket/);
  assert.match(adapter,/books\.has\(['"]bet365['"]\)/);
  assert.match(adapter,/books\.size\s*>=\s*3/);
});
