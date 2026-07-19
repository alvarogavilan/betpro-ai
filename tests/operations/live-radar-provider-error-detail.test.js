import assert from 'node:assert/strict';
import test from 'node:test';
import { runLiveRadarScan } from '../../src/operations/live-radar-admin.js';

test('preserves bounded API-Football rate-limit detail while keeping the fail-closed blocker', async () => {
  const providerMessage='Too many requests. You have exceeded the limit of requests per minute.';
  const result=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'diagnostic-test-key' },{
    deferStatistics:true,
    fetchImpl:async()=>new Response(JSON.stringify({ errors:{ rateLimit:providerMessage },response:[] }),{
      status:200,
      headers:{ 'content-type':'application/json' }
    })
  });

  assert.equal(result.ok,true);
  assert.equal(result.eventsAnalyzed,0);
  assert.equal(result.providerErrors.length,1);
  assert.equal(result.providerErrors[0].error,'API_FOOTBALL_RATE_LIMITED');
  assert.match(result.providerErrors[0].detail,/exceeded the limit of requests per minute/i);
  assert.ok(result.providerErrors[0].detail.length<=500);
  assert.equal(result.safety.externalEffectsExecuted,false);
});
