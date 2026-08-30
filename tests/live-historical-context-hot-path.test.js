const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/intelligence/live-historical-context.js?hotPath=${sequence}`); }

const input={ fixtureId:9001,homeTeamId:101,awayTeamId:202,season:2026,limit:100 };

test('LIVE historical context is local-only by default and executes zero provider fallback calls',async()=>{
  const { getLiveHistoricalContext }=await loadModule();
  let providerCalls=0;
  const result=await getLiveHistoricalContext({},input,{
    nowMs:1_789_000_000_000,
    internalContextReader:async()=>null,
    profileLoader:async()=>{ providerCalls+=1; throw new Error('provider fallback must not run'); }
  });

  assert.equal(providerCalls,0);
  assert.equal(result.available,false);
  assert.deepEqual(result.blockers,['LIVE_HISTORICAL_CONTEXT_LOCAL_MISS']);
  assert.equal(result.targetedFallback.attempted,false);
  assert.equal(result.targetedFallback.requests,0);
  assert.equal(result.warehouse.hotPathProviderCalls,0);
  assert.equal(result.warehouse.providerFallbackAllowed,false);
});

test('provider fallback remains available only when an off-hot-path caller explicitly opts in',async()=>{
  const { getLiveHistoricalContext }=await loadModule();
  let providerCalls=0;
  const result=await getLiveHistoricalContext({},input,{
    nowMs:1_789_000_000_000,
    allowProviderFallback:true,
    internalContextReader:async()=>null,
    profileLoader:async()=>{
      providerCalls+=1;
      return {
        model:'football-library-v2',available:false,blockers:['FOOTBALL_LIBRARY_HOME_HISTORY_REQUIRED'],
        homeFixtures:[],awayFixtures:[],headToHead:[],targetedFallback:{attempted:true,requests:1}
      };
    }
  });

  assert.equal(providerCalls,1);
  assert.equal(result.warehouse.providerFallbackAllowed,true);
  assert.equal(result.warehouse.hotPathProviderCalls,1);
});