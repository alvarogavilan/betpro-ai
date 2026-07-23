const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('v42 keeps automatic betting and payments disabled while enabling only the prematch peer fallback',()=>{
  const config=fs.readFileSync('wrangler.toml','utf8');
  assert.match(config,/BETPRO_MANUAL_PREMATCH_API_FOOTBALL_FALLBACK_ENABLED\s*=\s*"true"/);
  assert.match(config,/BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.doesNotMatch(config,/BETPRO_(AUTOMATIC_BETTING|PAYMENTS)_ENABLED\s*=\s*"true"/);
});
