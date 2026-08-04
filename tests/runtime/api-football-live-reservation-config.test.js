const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function tomlValue(source,key){
  const match=source.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`,'m'));
  return match?match[1]:'';
}

test('production keeps API-Football available to the governed prematch and LIVE lanes',()=>{
  const source=fs.readFileSync('wrangler.toml','utf8');
  assert.equal(tomlValue(source,'BETPRO_LEGACY_CRON_ENABLED'),'false');
  assert.equal(tomlValue(source,'BETPRO_CRON_ENABLED'),'true');
  assert.equal(tomlValue(source,'BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED'),'true');
  assert.equal(tomlValue(source,'BETPRO_LIVE_SKIP_PREMATCH_FEED'),'false');
  assert.equal(tomlValue(source,'BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS'),'api-football,generic');
});
