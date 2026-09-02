const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/operations/live-radar-verified-scan.js?historicalBridge=${sequence}`); }

function event({ fixtureId=101,completeForPick=true,minute=62,competition='Deep League' }={}){
  return {
    fixtureId,
    competitionId:55,
    competition,
    homeTeamId:10+fixtureId,
    awayTeamId:20+fixtureId,
    homeTeam:`Home ${fixtureId}`,
    awayTeam:`Away ${fixtureId}`,
    minute,
    radar:{
      allowed:true,
      signalCount:4,
      momentumScore:70,
      recommendedMarkets:[{ market:'next_goal',selection:'home' }],
      marketCoverage:{ completeForPick }
    }
  };
}

test('attaches deep historical context only to a Bet365-market-ready LIVE candidate without changing its radar gate',async()=>{
  const { attachLiveHistoricalContext }=await loadModule();
  const calls=[];
  const historicalLoader=async(_env,input,options)=>{
    calls.push({ input,options });
    return {
      model:'live-historical-context-v2',
      available:true,
      blockers:[],
      cacheHit:true,
      privateWarehouse:true,
      homeFixtures:[{ canonicalId:'h1',season:'2025' },{ canonicalId:'h2',season:'2026' }],
      awayFixtures:[{ canonicalId:'a1',season:'2025' },{ canonicalId:'a2',season:'2026' }],
      headToHead:[],
      summaries:{ home:{ matches:18 },away:{ matches:17 },headToHead:{ matches:0 } },
      warehouse:{ source:'betpro-private-football-warehouse',hotPathProviderCalls:0,identityJoin:{ exact:true,rejectedRows:0 } }
    };
  };
  const source=event({ competition:'5. deild' });
  const result=await attachLiveHistoricalContext([source],{}, { historicalLoader,nowMs:1_789_000_000_000,historicalContextLimit:2 });
  assert.equal(calls.length,1);
  assert.equal(calls[0].input.fixtureId,101);
  assert.equal(calls[0].input.competition,'5. deild');
  assert.equal(calls[0].input.homeTeamId,111);
  assert.equal(calls[0].input.awayTeamId,121);
  assert.equal(result.events[0].liveHistoricalContext.available,true);
  assert.equal(result.events[0].radar.marketCoverage.completeForPick,true);
  assert.equal(result.metrics.eligibleCandidates,1);
  assert.equal(result.metrics.available,1);
  assert.equal(result.metrics.cacheHits,1);
  assert.equal(result.metrics.privateWarehouseHits,1);
  assert.equal(result.metrics.exactIdentityHits,1);
  assert.equal(result.metrics.canonicalPickEvidenceReady,1);
  assert.equal(result.metrics.identityRejectedRows,0);
  assert.equal(result.metrics.hotPathProviderCalls,0);
});

test('keeps the historical lane bounded and never queries candidates that have not completed LIVE market verification',async()=>{
  const { attachLiveHistoricalContext }=await loadModule();
  const calls=[];
  const historicalLoader=async(_env,input)=>{
    calls.push(input.fixtureId);
    return { model:'live-historical-context-v2',available:true,blockers:[],cacheHit:false,homeFixtures:[],awayFixtures:[],headToHead:[],warehouse:{ source:'betpro-local-football-library',hotPathProviderCalls:1 } };
  };
  const verifiedA=event({ fixtureId:201,completeForPick:true,minute:70 });
  const verifiedB=event({ fixtureId:202,completeForPick:true,minute:35 });
  const unverified=event({ fixtureId:203,completeForPick:false,minute:44 });
  const result=await attachLiveHistoricalContext([unverified,verifiedB,verifiedA],{}, { historicalLoader,historicalContextLimit:1 });
  assert.equal(calls.length,1);
  assert.equal(result.metrics.eligibleCandidates,2);
  assert.equal(result.metrics.targetLimit,1);
  assert.equal(result.metrics.attached,1);
  assert.equal(result.metrics.hotPathProviderCalls,1);
  assert.equal(result.events.find(item=>item.fixtureId===203).liveHistoricalContext,undefined);
  assert.equal(result.events.filter(item=>item.liveHistoricalContext).length,1);
});

test('fails closed in evidence metadata when historical loading throws while preserving the verified-market state',async()=>{
  const { attachLiveHistoricalContext }=await loadModule();
  const source=event({ fixtureId:301,completeForPick:true });
  const result=await attachLiveHistoricalContext([source],{}, { historicalLoader:async()=>{ throw new Error('provider token 0123456789abcdef0123456789abcdef'); } });
  const enriched=result.events[0];
  assert.equal(enriched.liveHistoricalContext.available,false);
  assert.deepEqual(enriched.liveHistoricalContext.blockers,['LIVE_HISTORICAL_CONTEXT_FAILED']);
  assert.equal(enriched.radar.marketCoverage.completeForPick,true);
  assert.equal(result.metrics.unavailable,1);
  assert.deepEqual(result.metrics.blockers,['LIVE_HISTORICAL_CONTEXT_FAILED']);
  assert.equal(result.metrics.errors.length,1);
  assert.equal(result.metrics.errors[0].error.includes('0123456789abcdef'),false);
});