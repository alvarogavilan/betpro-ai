import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleWarehouseAfterLive } from '../src/runtime/live-prematch-entrypoint-v51.js';
import { LIVE_CRON } from '../src/runtime/live-prematch-schedule-v50.js';

test('private backfill cannot start before LIVE cycle settles',async()=>{
  const order=[];let release;
  const cycle=new Promise(resolve=>{release=()=>{order.push('live-finished');resolve('done');};});
  let waited=null;
  const scheduled=scheduleWarehouseAfterLive({cycle,controller:{cron:LIVE_CRON,scheduledTime:1234},env:{BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED:'true'},ctx:{waitUntil(promise){waited=promise;}},backfill:async(_env,{nowMs})=>{order.push(`backfill-${nowMs}`);return{ok:true};}});
  assert.equal(scheduled,true);
  await Promise.resolve();
  assert.deepEqual(order,[]);
  release();
  await waited;
  assert.deepEqual(order,['live-finished','backfill-1234']);
});

test('private backfill does not attach to non-LIVE cron',()=>{
  let called=false;
  const scheduled=scheduleWarehouseAfterLive({cycle:Promise.resolve(),controller:{cron:'other'},env:{BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED:'true'},ctx:{waitUntil(){called=true;}}});
  assert.equal(scheduled,false);
  assert.equal(called,false);
});