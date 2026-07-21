const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

function value(source,key){return source.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`,'m'))?.[1]||'';}

test('production disables only the competing legacy cron and keeps all governed pick lanes active',()=>{
  const config=fs.readFileSync('wrangler.toml','utf8');
  const router=fs.readFileSync('src/runtime/worker-router.js','utf8');
  assert.equal(value(config,'BETPRO_LEGACY_CRON_ENABLED'),'false');
  assert.equal(value(config,'BETPRO_CRON_ENABLED'),'true');
  assert.equal(value(config,'BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED'),'true');
  assert.equal(value(config,'BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED'),'true');
  assert.match(router,/enabledFlag\(env\.BETPRO_LEGACY_CRON_ENABLED\)/);
  assert.match(router,/runFeedCronWithPrivateReview/);
  assert.match(router,/governedPickReviewCycle\.liveLane/);
  assert.match(router,/governedPickReviewCycle\.combinationLane/);
});
