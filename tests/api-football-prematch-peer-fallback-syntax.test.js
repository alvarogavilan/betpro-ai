const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('Bet365-only disables the prematch peer fallback and keeps all external safety gates',()=>{
  const config=fs.readFileSync('wrangler.toml','utf8');
  assert.match(config,/BETPRO_MANUAL_PREMATCH_API_FOOTBALL_FALLBACK_ENABLED\s*=\s*"false"/);
  assert.match(config,/BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.doesNotMatch(config,/BETPRO_(AUTOMATIC_BETTING|PAYMENTS)_ENABLED\s*=\s*"true"/);
});
