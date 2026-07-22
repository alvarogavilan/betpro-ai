const test=require('node:test');
const assert=require('node:assert/strict');
const scheduler=require('../../src/orchestration/cron-scheduler');

class StrictKv{
  constructor(){this.map=new Map();this.putOptions=[];}
  async get(key){return this.map.get(key)??null;}
  async put(key,value,options={}){
    if(options.expirationTtl!==undefined&&options.expirationTtl<60)throw new Error('expirationTtl must be at least 60');
    this.putOptions.push(options);
    this.map.set(key,value);
  }
  async delete(key){this.map.delete(key);}
}

function successfulPipeline(){
  return{
    ok:true,
    source:'remote',
    eventsReceived:4,
    opportunitiesAccepted:0,
    opportunitiesRejected:4,
    picks:[],
    bestPick:null,
    metrics:{providerError:null}
  };
}

test('completed scheduler runs release the Workers KV lock without an invalid one-second TTL',async()=>{
  const LIVE_KV=new StrictKv();
  const result=await scheduler.runCronScheduler({
    env:{LIVE_KV,BETPRO_CRON_ENABLED:'true',BETPRO_CRON_DRY_RUN:'true'},
    force:true,
    source:'remote',
    nowMs:Date.parse('2026-07-22T12:00:00.000Z'),
    pipelineRunner:async()=>successfulPipeline()
  });
  assert.equal(result.skipped,false);
  assert.equal(await LIVE_KV.get(scheduler.LOCK_KEY),null);
  assert.equal(LIVE_KV.putOptions.some(options=>Number(options.expirationTtl)<60),false);
});

test('pipeline exceptions release the lock so the next scan is not blocked by lock_active',async()=>{
  const LIVE_KV=new StrictKv();
  const env={LIVE_KV,BETPRO_CRON_ENABLED:'true',BETPRO_CRON_DRY_RUN:'true'};
  await assert.rejects(
    scheduler.runCronScheduler({env,force:true,source:'remote',nowMs:Date.parse('2026-07-22T12:00:00.000Z'),pipelineRunner:async()=>{throw new Error('provider exploded');}}),
    /provider exploded/
  );
  assert.equal(await LIVE_KV.get(scheduler.LOCK_KEY),null);
  const next=await scheduler.runCronScheduler({env,force:true,source:'remote',nowMs:Date.parse('2026-07-22T12:01:00.000Z'),pipelineRunner:async()=>successfulPipeline()});
  assert.equal(next.skipped,false);
  assert.notEqual(next.reason,'lock_active');
});

test('an older run cannot release a newer active lock owner',async()=>{
  const LIVE_KV=new StrictKv();
  const nowMs=Date.parse('2026-07-22T12:00:00.000Z');
  await LIVE_KV.put(scheduler.LOCK_KEY,JSON.stringify({runId:'new-owner',expiresAt:new Date(nowMs+300000).toISOString()}),{expirationTtl:600});
  const released=await scheduler.releaseLock({LIVE_KV},'old-owner',nowMs);
  assert.equal(released.released,false);
  assert.equal(released.reason,'owner_changed');
  assert.equal(JSON.parse(await LIVE_KV.get(scheduler.LOCK_KEY)).runId,'new-owner');
});
