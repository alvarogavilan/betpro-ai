const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/worker-router.js?pick-status-api-football-quota=${sequence}`);}

class MemoryKV{
  constructor(entries=[]){this.map=new Map(entries);}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

// 2026-09-06 (CTO P0, real production evidence): the owner upgraded to API-Football's paid Ultra
// plan and observed the daily quota exhausted again within hours -- "eso a que se debe con el
// plan Ultra que pago". api-football-backpressure.js already persists a real, KV-backed per-lane
// daily request counter and the exact moment a real DAILY_QUOTA_EXHAUSTED response was observed
// (readiness-service.js's apiFootballQuotaStatus(), a pure KV read -- see its own doc comment: it
// never makes a real API-Football HTTP call), but it was previously wired ONLY into the
// provider-calling POST /api/operations/readiness/run report -- answering "why" required
// deliberately spending more real quota just to read it. This proves it now reaches the
// already-zero-cost GET /api/operations/pick-status instead.
function utcDay(atMs){return new Date(atMs).toISOString().slice(0,10);}

test('public pick status surfaces the real per-lane API-Football daily quota without any provider cost',async()=>{
  // Use the actual current UTC day because apiFootballQuotaStatus() intentionally reads today's
  // persisted counter. A fixed calendar date makes this integration test expire at midnight UTC.
  const day=utcDay(Date.now());
  const observedAt=`${day}T00:15:00.000Z`;
  const quota={day,total:842,byLane:{live:800,prematch:30,settlement:10,backfill:2,unspecified:0}};
  const exhaustion={day,observedAt,requestsAtExhaustion:812};
  const kv=new MemoryKV([
    [`provider:api-football:daily-quota:v1:${day}`,JSON.stringify(quota)],
    ['provider:api-football:daily-exhaustion:v1',JSON.stringify(exhaustion)]
  ]);
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus({LIVE_KV:kv,BETPRO_CRON_ENABLED:'true',BETPRO_CRON_DRY_RUN:'true'});
  assert.ok(status.apiFootballQuota, 'apiFootballQuota must be present on the already-existing zero-cost status endpoint');
  assert.equal(status.apiFootballQuota.available,true);
  assert.equal(status.apiFootballQuota.totalRequestsToday,842);
  assert.equal(status.apiFootballQuota.byLane.live,800, 'the live lane -- the every-minute fast cycle -- must be visible as the real, dominant consumer');
  assert.equal(status.apiFootballQuota.byLane.prematch,30);
  assert.equal(status.apiFootballQuota.byLane.backfill,2, 'backfill must show its real, reserved-and-bounded share, not an inflated one');
  assert.equal(status.apiFootballQuota.exhaustion.active,true);
  assert.equal(status.apiFootballQuota.exhaustion.observedAt,observedAt);
  assert.equal(status.safety.apiFootballQuotaReadOnlyKvNoProviderCost,true);
});

// The zero/fresh-state and error-tolerance behavior of apiFootballQuotaStatus() itself is already
// covered at the unit level in tests/operations/readiness-api-football-quota-status.test.js; this
// file only proves the wiring into the already-existing zero-cost public status endpoint.
