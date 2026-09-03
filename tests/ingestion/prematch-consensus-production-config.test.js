const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function quotedVar(source,name){
  const match=source.match(new RegExp(`^${name}\\s*=\\s*"([^"]+)"$`,'m'));
  return match?.[1]||null;
}

test('PREMATCH and LIVE request Bet365 only',()=>{
  const wrangler=fs.readFileSync('wrangler.toml','utf8');
  const prematch=quotedVar(wrangler,'BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS');
  const live=quotedVar(wrangler,'BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS');
  assert.deepEqual(prematch.split(',').map(value=>value.trim()).filter(Boolean),['Bet365']);
  assert.deepEqual(live.split(',').map(value=>value.trim()).filter(Boolean),['Bet365']);
  assert.equal(quotedVar(wrangler,'BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS'),'0');
});

test('production preserves governed markets, dry-run and bounded scans',()=>{
  const wrangler=fs.readFileSync('wrangler.toml','utf8');
  assert.equal(quotedVar(wrangler,'BETPRO_THE_ODDS_API_REGIONS'),'eu,uk');
  assert.equal(quotedVar(wrangler,'BETPRO_THE_ODDS_API_MARKETS'),'h2h,totals,btts,spreads');
  assert.match(quotedVar(wrangler,'BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION'),/^2026-\d{2}-\d{2}-.+/);
  assert.equal(quotedVar(wrangler,'BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS'),'3');
  assert.equal(quotedVar(wrangler,'BETPRO_CRON_DRY_RUN'),'true');
  assert.equal(quotedVar(wrangler,'BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED'),'true');
});

test('PREMATCH adapter hard-codes Bet365-only and has no three-book gate',()=>{
  const adapter=fs.readFileSync('src/ingestion/odds-api-io-bet365-adapter.js','utf8');
  const selected=fs.readFileSync('src/ingestion/odds-api-io-selected-consensus.js','utf8');
  assert.match(adapter,/DEFAULT_CONSENSUS_BOOKMAKERS\s*=\s*'Bet365'/);
  assert.match(adapter,/function consensusBookmakers\(\)\s*\{\s*return \['Bet365'\]/);
  assert.doesNotMatch(adapter,/books\.size\s*>=\s*3/);
  assert.match(selected,/function apiFootballThirdSourceAttemptLimit\(\)\{return 0;\}/);
});
