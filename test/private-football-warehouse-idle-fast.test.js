import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FAST_LIVE_CRON,
  fastCycleHasNoLive,
  fastCycleWarehouseBudget,
  scheduleIdleWarehouseAfterFast
} from '../src/runtime/live-prematch-entrypoint-v52.js';

test('idle warehouse lane starts only after a successful empty FAST LIVE cycle',async()=>{
  let waited=null,calls=0,receivedOptions=null;
  const cycle=Promise.resolve({
    ok:true,
    universe:{count:0},
    scan:{liveFixturesReceived:0}
  });
  const scheduled=scheduleIdleWarehouseAfterFast({
    cycle,
    controller:{cron:FAST_LIVE_CRON,scheduledTime:1234},
    env:{
      BETPRO_PRIVATE_WAREHOUSE_IDLE_FAST_ENABLED:'true',
      BETPRO_PRIVATE_WAREHOUSE_IDLE_FAST_MAX_REQUESTS:'8'
    },
    ctx:{waitUntil(promise){waited=promise;}},
    backfill:async(_env,options)=>{calls+=1;receivedOptions=options;return{ok:true};}
  });
  assert.equal(scheduled,true);
  assert.equal(calls,0);
  await waited;
  assert.equal(calls,1);
  assert.equal(receivedOptions.nowMs,1234);
  assert.equal(receivedOptions.maxRequests,8);
  assert.equal(receivedOptions.coverageAuditBatch,50);
});

test('quote-less LIVE uses only a bounded post-scan warehouse budget',async()=>{
  const result={ok:true,universe:{count:2},scan:{liveFixturesReceived:2,actionableEvents:0,bet365PayloadFixtures:0}};
  assert.equal(fastCycleHasNoLive(result),false);
  assert.equal(fastCycleWarehouseBudget(result,{BETPRO_PRIVATE_WAREHOUSE_QUOTELESS_FAST_MAX_REQUESTS:'2'}),2);
  let waited=null,receivedOptions=null;
  scheduleIdleWarehouseAfterFast({cycle:Promise.resolve(result),controller:{cron:FAST_LIVE_CRON,scheduledTime:5678},env:{BETPRO_PRIVATE_WAREHOUSE_IDLE_FAST_ENABLED:'true',BETPRO_PRIVATE_WAREHOUSE_QUOTELESS_FAST_MAX_REQUESTS:'2'},ctx:{waitUntil(promise){waited=promise;}},backfill:async(_env,options)=>{receivedOptions=options;return{ok:true};}});
  await waited;
  assert.equal(receivedOptions.maxRequests,2);
  assert.equal(receivedOptions.nowMs,5678);
});

test('warehouse lane preserves all capacity when LIVE has actionable Bet365 data or FAST was skipped',async()=>{
  assert.equal(fastCycleHasNoLive({ok:true,universe:{count:1},scan:{liveFixturesReceived:1}}),false);
  assert.equal(fastCycleHasNoLive({ok:true,skipped:true,universe:{count:0},scan:{liveFixturesReceived:0}}),false);
  let waited=null,calls=0;
  scheduleIdleWarehouseAfterFast({
    cycle:Promise.resolve({ok:true,universe:{count:1},scan:{liveFixturesReceived:1,actionableEvents:1,bet365PayloadFixtures:1}}),
    controller:{cron:FAST_LIVE_CRON,scheduledTime:1234},
    env:{BETPRO_PRIVATE_WAREHOUSE_IDLE_FAST_ENABLED:'true'},
    ctx:{waitUntil(promise){waited=promise;}},
    backfill:async()=>{calls+=1;}
  });
  await waited;
  assert.equal(calls,0);
});
