const test = require('node:test');
const assert = require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/operations/live-radar-verified-scan.js?test=${sequence}`); }
function response(data){ return new Response(JSON.stringify({ response:data,errors:{} }),{ status:200,headers:{ 'content-type':'application/json' } }); }
function rateLimitedResponse(retryAfter='60'){ return new Response(JSON.stringify({ response:[],errors:{ rateLimit:'Too many requests.' } }),{ status:200,headers:{ 'content-type':'application/json','retry-after':retryAfter } }); }
function fixture(){ return { fixture:{ id:777,status:{ short:'2H',elapsed:64 } },league:{ name:'Test League' },teams:{ home:{ id:1,name:'Alpha' },away:{ id:2,name:'Beta' } },goals:{ home:0,away:0 } }; }
function stats(){ return [
  { team:{ id:1,name:'Alpha' },statistics:[{ type:'Shots on Goal',value:7 },{ type:'Total Shots',value:15 },{ type:'Corner Kicks',value:8 },{ type:'Ball Possession',value:'62%' },{ type:'expected_goals',value:'1.84' }] },
  { team:{ id:2,name:'Beta' },statistics:[{ type:'Shots on Goal',value:2 },{ type:'Total Shots',value:6 },{ type:'Corner Kicks',value:2 },{ type:'Ball Possession',value:'38%' },{ type:'expected_goals',value:'0.37' }] }
]; }

test('verified live scan remains blocked with explicit empty Bet365 payloads',async()=>{
  const { runVerifiedLiveRadarScan }=await loadModule();
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return response([fixture()]);
    if(url.includes('/fixtures/statistics?fixture=777')) return response(stats());
    throw new Error(`unexpected_${url}`);
  };
  const result=await runVerifiedLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'verified-scan-test-key-777' },{ fetchImpl,limit:1,bet365Payloads:{} });
  assert.equal(result.ok,true);
  assert.equal(result.mode,'api-football-live-radar-bet365-verified-v4');
  assert.deepEqual(result.apiFootballRetry,{ attempted:false,delayMs:0,recovered:false });
  assert.equal(result.bet365Verification.source,'request_payloads');
  assert.equal(result.bet365Verification.automaticFeed.attempted,false);
  assert.equal(result.picksReady,0);
  assert.equal(result.marketCoverage.blocker,'LIVE_MARKET_QUOTES_REQUIRED');
  assert.equal(result.verifiedCandidates.length,0);
  assert.equal(result.libraryCoverage.requested,true);
  assert.equal(result.libraryCoverage.failClosed,true);
  assert.equal(result.safety.externalEffectsExecuted,false);
  assert.equal(result.safety.humanReviewRequired,true);
});

test('verified live scan waits for the bounded minute window and recovers safely',async()=>{
  const { runVerifiedLiveRadarScan }=await loadModule();
  let fixtureCalls=0;
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) {
      fixtureCalls+=1;
      return fixtureCalls===1 ? rateLimitedResponse() : response([fixture()]);
    }
    if(url.includes('/fixtures/statistics?fixture=777')) return response(stats());
    throw new Error(`unexpected_${url}`);
  };
  const result=await runVerifiedLiveRadarScan(
    { BETPRO_API_FOOTBALL_KEY:'verified-scan-retry-key-777' },
    { fetchImpl,limit:1,bet365Payloads:{},rateLimitRetryDelayMs:0 }
  );
  assert.equal(result.ok,true);
  assert.equal(fixtureCalls,2);
  assert.deepEqual(result.apiFootballRetry,{ attempted:true,delayMs:0,recovered:true });
  assert.equal(result.liveFixturesReceived,1);
  assert.equal(result.eventsAnalyzed,1);
  assert.equal(result.actionableEvents,1);
  assert.equal(result.picksReady,0);
  assert.equal(result.safety.externalEffectsExecuted,false);
  assert.equal(result.safety.humanReviewRequired,true);
});

test('recovers missing live statistics without requiring a Bet365 payload first',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[{ fixtureId:777,statisticsError:'API_FOOTBALL_RATE_LIMITED',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }] };
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.includes('/fixtures?id=777')) return response([fixture()]);
    if(url.includes('/fixtures/statistics?fixture=777')) return response(stats());
    throw new Error(`unexpected_${url}`);
  };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'recovery-key-777' },
    base,
    {},
    { fetchImpl,matchedStatisticsRetryDelayMs:0,statisticsRecoveryLimit:5 }
  );
  assert.equal(result.diagnostics.attempted,true);
  assert.equal(result.diagnostics.eligibleFixtures,1);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[777]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[777]);
  assert.equal(result.events[0].statisticsError,null);
  assert.equal(result.events[0].radar.blockers.includes('LIVE_STATS_MISSING'),false);
  assert.equal(calls.length,2);
});
