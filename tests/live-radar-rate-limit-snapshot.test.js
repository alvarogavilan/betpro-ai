const test = require('node:test');
const assert = require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/operations/live-radar-admin.js?rate-limit-snapshot=${sequence}`); }

function response(data){
  return new Response(JSON.stringify({ response:data,errors:{} }),{ status:200,headers:{ 'content-type':'application/json' } });
}

function rateLimitedResponse(){
  return new Response(JSON.stringify({ response:[],errors:{ rateLimit:'Too many requests.' } }),{ status:200,headers:{ 'content-type':'application/json' } });
}

function fixture(){
  return {
    fixture:{ id:777,status:{ short:'2H',elapsed:64 } },
    league:{ name:'Test League' },
    teams:{ home:{ id:1,name:'Alpha' },away:{ id:2,name:'Beta' } },
    goals:{ home:0,away:0 }
  };
}

test('fixtures-only scans reuse the previous bounded snapshot across one 15-minute watcher interval',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const originalNow=Date.now;
  let now=1_800_000_000_000;
  Date.now=()=>now;
  try{
    const env={ BETPRO_API_FOOTBALL_KEY:'snapshot-fallback-key' };
    const first=await runLiveRadarScan(env,{ deferStatistics:true,limit:1,fetchImpl:async()=>response([fixture()]) });
    assert.equal(first.eventsAnalyzed,1);
    assert.equal(first.scanCache.staleTtlSeconds,1200);

    now+=15*60*1000;
    const second=await runLiveRadarScan(env,{ deferStatistics:true,limit:1,fetchImpl:async()=>rateLimitedResponse() });
    assert.equal(second.ok,true);
    assert.equal(second.degraded,true);
    assert.equal(second.scanCache.reused,true);
    assert.equal(second.scanCache.stale,true);
    assert.equal(second.scanCache.ageSeconds,900);
    assert.equal(second.scanCache.staleTtlSeconds,1200);
    assert.equal(second.eventsAnalyzed,1);
    assert.equal(second.events[0].fixtureId,777);
    assert.equal(second.providerErrors[0].error,'API_FOOTBALL_RATE_LIMITED');
    assert.equal(second.safety.externalEffectsExecuted,false);
    assert.equal(second.safety.humanReviewRequired,true);
  }finally{
    Date.now=originalNow;
  }
});

test('full scans keep the shorter stale snapshot boundary',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const originalNow=Date.now;
  let now=1_900_000_000_000;
  Date.now=()=>now;
  try{
    const env={ BETPRO_API_FOOTBALL_KEY:'full-snapshot-key' };
    const fetchFresh=async url=>{
      if(url.endsWith('/fixtures?live=all')) return response([fixture()]);
      if(url.includes('/fixtures/statistics?fixture=777')) return response([]);
      throw new Error(`unexpected_${url}`);
    };
    const first=await runLiveRadarScan(env,{ limit:1,fetchImpl:fetchFresh });
    assert.equal(first.eventsAnalyzed,1);
    assert.equal(first.scanCache.staleTtlSeconds,300);

    now+=10*60*1000;
    const second=await runLiveRadarScan(env,{ limit:1,fetchImpl:async()=>rateLimitedResponse() });
    assert.equal(second.scanCache.reused,false);
    assert.equal(second.eventsAnalyzed,0);
    assert.equal(second.providerErrors[0].error,'API_FOOTBALL_RATE_LIMITED');
  }finally{
    Date.now=originalNow;
  }
});
