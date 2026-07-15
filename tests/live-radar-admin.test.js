const test = require('node:test');
const assert = require('node:assert/strict');

let moduleSequence=0;
async function loadModule(){ moduleSequence+=1; return import(`../src/operations/live-radar-admin.js?test=${moduleSequence}`); }

function jsonResponse(response,status=200){
  return new Response(JSON.stringify({ response,errors:{} }),{ status,headers:{ 'content-type':'application/json','x-ratelimit-requests-limit':'7500','x-ratelimit-requests-remaining':'7485','x-ratelimit-limit':'10','x-ratelimit-remaining':'8' } });
}

function rateLimitedResponse(){
  return new Response(JSON.stringify({ response:[],errors:{ rateLimit:'Too many requests.' } }),{ status:200,headers:{ 'content-type':'application/json','x-ratelimit-requests-limit':'7500','x-ratelimit-requests-remaining':'7485','x-ratelimit-limit':'10','x-ratelimit-remaining':'0','retry-after':'60' } });
}

function liveFixture(){
  return {
    fixture:{ id:123,status:{ short:'2H',elapsed:64 } },
    league:{ name:'Minor League' },
    teams:{ home:{ id:10,name:'Alpha FC' },away:{ id:20,name:'Beta United' } },
    goals:{ home:0,away:0 }
  };
}

function liveStatistics(){
  return [
    { team:{ id:10,name:'Alpha FC' },statistics:[
      { type:'Shots on Goal',value:7 },{ type:'Total Shots',value:15 },{ type:'Corner Kicks',value:8 },
      { type:'Ball Possession',value:'62%' },{ type:'expected_goals',value:'1.84' },
      { type:'Fouls',value:12 },{ type:'Yellow Cards',value:2 }
    ] },
    { team:{ id:20,name:'Beta United' },statistics:[
      { type:'Shots on Goal',value:2 },{ type:'Total Shots',value:6 },{ type:'Corner Kicks',value:2 },
      { type:'Ball Possession',value:'38%' },{ type:'expected_goals',value:'0.37' },
      { type:'Fouls',value:10 },{ type:'Yellow Cards',value:1 }
    ] }
  ];
}

function kvMock(){
  const values=new Map();
  return {
    async get(key,options){ const raw=values.get(key); return options?.type==='json'&&raw ? JSON.parse(raw) : raw ?? null; },
    async put(key,value){ values.set(key,value); }
  };
}

test('live radar scan caches provider responses and exposes the full period/line catalog',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.endsWith('/fixtures?live=all')) return jsonResponse([liveFixture()]);
    if(url.includes('/fixtures/statistics?fixture=123')) return jsonResponse(liveStatistics());
    throw new Error(`unexpected_url_${url}`);
  };
  const env={ BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kvMock() };
  const first=await runLiveRadarScan(env,{ fetchImpl,limit:4 });
  const second=await runLiveRadarScan(env,{ fetchImpl,limit:4 });
  assert.equal(first.ok,true);
  assert.equal(first.degraded,false);
  assert.equal(first.liveFixturesReceived,1);
  assert.equal(first.eventsAnalyzed,1);
  assert.equal(first.actionableEvents,1);
  assert.equal(first.candidates[0].radar.dominantSide,'home');
  assert.ok(first.candidates[0].radar.recommendedMarkets.some(item=>item.market==='next_goal'));
  assert.equal(first.marketCoverage.signalFamiliesCatalogued,8);
  assert.ok(first.marketCoverage.fullMarketCatalog.definitions>=30);
  assert.ok(first.marketCoverage.fullMarketCatalog.periods.includes('first_half'));
  assert.ok(first.marketCoverage.fullMarketCatalog.periods.includes('second_half'));
  assert.ok(first.marketCoverage.fullMarketCatalog.selections>=100);
  assert.equal(first.marketCoverage.quotedMarkets,0);
  assert.equal(first.marketCoverage.bet365VerifiedMarkets,0);
  assert.equal(first.marketCoverage.picksReady,0);
  assert.equal(first.marketCoverage.blocker,'LIVE_MARKET_QUOTES_REQUIRED');
  assert.equal(first.cache.upstreamRequests,2);
  assert.equal(second.scanCache.reused,true);
  assert.equal(second.scanCache.stale,false);
  assert.equal(calls.length,2);
  assert.equal(first.providerDiagnostics.credentialSource,'BETPRO_API_FOOTBALL_KEY');
  assert.match(first.providerDiagnostics.credentialFingerprint,/^fnv1a-[a-f0-9]{8}$/);
  assert.equal(first.providerDiagnostics.quotaResponses[0].requestLimit,'7500');
  assert.equal(first.providerDiagnostics.quotaResponses[0].minuteRemaining,'8');
  assert.equal(first.safety.externalEffectsExecuted,false);
  assert.equal(first.safety.humanReviewRequired,true);
});

test('live radar scan returns a safe partial result instead of aborting on fixture rate limit',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const result=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kvMock() },{ fetchImpl:async()=>rateLimitedResponse(),limit:2 });
  assert.equal(result.ok,true);
  assert.equal(result.degraded,true);
  assert.equal(result.partial,true);
  assert.equal(result.liveFixturesReceived,0);
  assert.equal(result.eventsAnalyzed,0);
  assert.equal(result.providerErrors[0].error,'API_FOOTBALL_RATE_LIMITED');
  assert.equal(result.providerErrors[0].quota.minuteRemaining,'0');
  assert.equal(result.providerErrors[0].quota.retryAfter,'60');
  assert.equal(result.providerDiagnostics.quotaResponses[0].requestLimit,'7500');
  assert.equal(result.cache.rateLimits,1);
  assert.equal(result.safety.externalEffectsExecuted,false);
});

test('live radar scan keeps other fixtures when one statistics request is rate limited',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const fixtureTwo={ ...liveFixture(),fixture:{ id:456,status:{ short:'2H',elapsed:61 } },teams:{ home:{ id:30,name:'Gamma' },away:{ id:40,name:'Delta' } } };
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return jsonResponse([liveFixture(),fixtureTwo]);
    if(url.includes('fixture=123')) return jsonResponse(liveStatistics());
    if(url.includes('fixture=456')) return rateLimitedResponse();
    throw new Error(`unexpected_url_${url}`);
  };
  const result=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kvMock() },{ fetchImpl,limit:2 });
  assert.equal(result.ok,true);
  assert.equal(result.degraded,true);
  assert.equal(result.eventsAnalyzed,2);
  assert.equal(result.actionableEvents,1);
  assert.equal(result.events[1].statisticsError,'API_FOOTBALL_RATE_LIMITED');
  assert.equal(result.providerErrors.length,1);
});

test('live radar admin scan fails closed without API-Football credentials',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const result=await runLiveRadarScan({}, { fetchImpl:async()=>{ throw new Error('must_not_call'); } });
  assert.equal(result.ok,false);
  assert.equal(result.error,'api_football_not_configured');
  assert.equal(result.events.length,0);
});

test('live radar admin handler requires the admin token',async()=>{
  const { handleLiveRadarAdmin }=await loadModule();
  const request=new Request('https://example.test/api/admin/live/radar/scan',{ method:'POST',body:'{}',headers:{ 'content-type':'application/json' } });
  const response=await handleLiveRadarAdmin(request,{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_API_FOOTBALL_KEY:'key' });
  assert.equal(response.status,401);
  const body=await response.json();
  assert.equal(body.error,'unauthorized');
  assert.equal(body.safety.externalEffectsExecuted,false);
});
