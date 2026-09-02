const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function value(source,key){return source.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`,'m'))?.[1]||'';}

test('production disables only the competing legacy cron and keeps all governed pick lanes active',()=>{
  const config=fs.readFileSync('wrangler.toml','utf8');
  const wrapper=fs.readFileSync('src/runtime/worker-router.js','utf8');
  const base=fs.readFileSync('src/runtime/worker-router-base.js','utf8');
  assert.equal(value(config,'BETPRO_LEGACY_CRON_ENABLED'),'false');
  assert.equal(value(config,'BETPRO_CRON_ENABLED'),'true');
  assert.equal(value(config,'BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED'),'true');
  // Combinations are PREMATCH-only, and PREMATCH acquisition is currently isolated
  // (BETPRO_LIVE_SKIP_PREMATCH_FEED), so the automatic combination review cron stays off.
  assert.equal(value(config,'BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED'),'false');
  assert.match(base,/enabledFlag\(env\.BETPRO_LEGACY_CRON_ENABLED\)/);
  assert.match(wrapper,/runBoundedGovernedFeed/);
  assert.match(base,/governedPickReviewCycle\.liveLane/);
  assert.match(base,/governedPickReviewCycle\.combinationLane/);
});
