const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/live-prematch-entrypoint-v50.js?followup-order=${sequence}`);}

test('cached prematch follow-up runs only after the live worker finishes writing status',async()=>{
  const {runLiveScheduledCycle}=await loadModule();
  const order=[];
  let releaseLive;
  const liveGate=new Promise(resolve=>{releaseLive=resolve;});
  const cycle=runLiveScheduledCycle({
    controller:{cron:'*/15 * * * *',scheduledTime:Date.now()},
    env:{},
    ctx:{},
    scheduledWorker:async()=>{order.push('live-start');await liveGate;order.push('live-finish');return{ok:true};},
    followUp:async()=>{order.push('prematch-follow-up');return{ok:true,reviewRequested:true};},
    settle:async()=>{order.push('settlement');return{ok:true};}
  });
  await Promise.resolve();
  assert.equal(order.includes('prematch-follow-up'),false);
  releaseLive();
  const results=await cycle;
  assert.deepEqual(order.filter(item=>item!=='settlement'),['live-start','live-finish','prematch-follow-up']);
  assert.equal(results.length,3);
  assert.equal(results[1].status,'fulfilled');
  assert.equal(results[1].value.reviewRequested,true);
});
