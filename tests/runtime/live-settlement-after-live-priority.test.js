const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/live-prematch-entrypoint-v50.js?settlement-after-live=${sequence}`);}

test('automatic settlement cannot consume provider capacity until LIVE worker finishes',async()=>{
  const {runLiveScheduledCycle}=await loadModule();
  const order=[];
  let releaseLive;
  const liveGate=new Promise(resolve=>{releaseLive=resolve;});
  const cycle=runLiveScheduledCycle({
    controller:{cron:'*/15 * * * *',scheduledTime:Date.now()},
    env:{BETPRO_LIVE_SKIP_PREMATCH_FEED:'true'},
    ctx:{},
    scheduledWorker:async()=>{order.push('live-start');await liveGate;order.push('live-finish');return{ok:true};},
    followUp:async()=>{order.push('follow-up');return{ok:true};},
    settle:async()=>{order.push('settlement');return{ok:true};},
    sentinel:async()=>({ok:true,shouldTriggerPrematch:false})
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(order,['live-start'],'no post-LIVE API consumer may start while the authoritative LIVE worker is active');
  releaseLive();
  const results=await cycle;
  const finishIndex=order.indexOf('live-finish');
  assert.ok(finishIndex>=0);
  assert.ok(order.indexOf('follow-up')>finishIndex);
  assert.ok(order.indexOf('settlement')>finishIndex);
  assert.equal(results.length,3);
  assert.equal(results[0].status,'fulfilled');
  assert.equal(results[1].status,'fulfilled');
  assert.equal(results[2].status,'fulfilled');
});
