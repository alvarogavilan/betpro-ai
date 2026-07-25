import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LIVE_SKIP_PREMATCH_FEED_ENV,
  liveOnlyFeedBypassEnabled,
  liveOnlyAdaptiveSkip
} from '../src/runtime/worker-router.js';

test('LIVE-only provider isolation is explicit and opt-in',()=>{
  assert.equal(LIVE_SKIP_PREMATCH_FEED_ENV,'BETPRO_LIVE_SKIP_PREMATCH_FEED');
  assert.equal(liveOnlyFeedBypassEnabled({BETPRO_LIVE_SKIP_PREMATCH_FEED:'true'}),true);
  assert.equal(liveOnlyFeedBypassEnabled({BETPRO_LIVE_SKIP_PREMATCH_FEED:'false'}),false);
});

test('LIVE-only bypass uses adaptive skip so the governed LIVE lane still executes',()=>{
  const result=liveOnlyAdaptiveSkip({cron:'betpro-live-every-fifteen-minutes-v70'});
  assert.equal(result.ok,true);
  assert.equal(result.skipped,true);
  assert.equal(result.reason,'adaptive_cadence');
  assert.equal(result.liveOnly,true);
  assert.equal(result.source,'live_provider_isolation');
  assert.equal(result.metrics.providerError,null);
  assert.equal(result.safety.dryRun,true);
  assert.equal(result.safety.humanReviewRequired,true);
  assert.equal(result.safety.externalEffectsExecuted,false);
});
