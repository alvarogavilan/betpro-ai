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
  assert.equal(first.marketCoverage.signalFamiliesCatalogued,9);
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
  assert.equal(first.providerDiagnostics.sharedBackpressure,true);
  assert.equal(first.safety.externalEffectsExecuted,false);
  assert.equal(first.safety.humanReviewRequired,true);
});

test('live radar carries the real referee name and venue identity forward on every event, when the provider reports them',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const fixtureWithRefereeAndVenue={
    fixture:{ id:456,status:{ short:'1H',elapsed:20 },referee:'Anthony Taylor',venue:{ id:987,name:'Old Trafford',city:'Manchester' } },
    league:{ name:'Minor League' },
    teams:{ home:{ id:11,name:'Gamma FC' },away:{ id:21,name:'Delta United' } },
    goals:{ home:1,away:0 }
  };
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return jsonResponse([fixtureWithRefereeAndVenue]);
    if(url.includes('/fixtures/statistics?fixture=456')) return jsonResponse([]);
    throw new Error(`unexpected_url_${url}`);
  };
  const result=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kvMock() },{ fetchImpl,limit:1,deferStatistics:false });
  assert.equal(result.ok,true);
  assert.equal(result.events.length,1);
  const [event]=result.events;
  assert.equal(event.referee,'Anthony Taylor');
  assert.equal(event.venueId,987);
  assert.equal(event.venueName,'Old Trafford');
  assert.equal(event.venueCity,'Manchester');
});

test('live radar reports referee/venue fields as null instead of throwing when the provider omits them',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return jsonResponse([liveFixture()]);
    if(url.includes('/fixtures/statistics?fixture=123')) return jsonResponse(liveStatistics());
    throw new Error(`unexpected_url_${url}`);
  };
  const result=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kvMock() },{ fetchImpl,limit:1 });
  const [event]=result.events;
  assert.equal(event.referee,null);
  assert.equal(event.venueId,null);
  assert.equal(event.venueName,null);
  assert.equal(event.venueCity,null);
});

test('live radar routes both fixture and statistics acquisition through the shared request contract',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const routed=[];
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return jsonResponse([liveFixture()]);
    if(url.includes('/fixtures/statistics?fixture=123')) return jsonResponse(liveStatistics());
    throw new Error(`unexpected_url_${url}`);
  };
  const requestRows=async({url,headers,fetchImpl:onFetch,onResponse})=>{
    routed.push({url,headers});
    const response=await onFetch(url,{headers});
    onResponse(response);
    const payload=await response.json();
    return payload.response;
  };
  const result=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'shared-queue-test-key',LIVE_KV:kvMock() },{ fetchImpl,requestRows,limit:1 });
  assert.equal(result.ok,true);
  assert.equal(result.degraded,false);
  assert.equal(routed.length,2);
  assert.match(routed[0].url,/\/fixtures\?live=all$/);
  assert.match(routed[1].url,/\/fixtures\/statistics\?fixture=123$/);
  assert.equal(routed[0].headers['x-apisports-key'],'shared-queue-test-key');
  assert.equal(result.providerDiagnostics.sharedBackpressure,true);
  assert.equal(result.providerDiagnostics.quotaResponses.length,2);
});

test('live radar scan returns a safe partial result instead of aborting on fixture rate limit',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const requestRows=async({url,fetchImpl,onResponse,headers})=>{
    const response=await fetchImpl(url,{headers});
    const quota=onResponse(response);
    const payload=await response.json();
    const error=new Error('api_football_rate_limited');
    error.rateLimited=true;
    error.providerQuota=quota;
    if(payload.errors) throw error;
    return payload.response;
  };
  const result=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'rate-limit-test-key',LIVE_KV:kvMock() },{ fetchImpl:async()=>rateLimitedResponse(),requestRows,limit:2 });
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
  const requestRows=async({url,fetchImpl:onFetch,onResponse,headers})=>{
    const response=await onFetch(url,{headers});
    const quota=onResponse(response);
    const payload=await response.json();
    if(payload.errors?.rateLimit){ const error=new Error('api_football_rate_limited'); error.rateLimited=true; error.providerQuota=quota; throw error; }
    return payload.response;
  };
  const result=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'partial-rate-test-key',LIVE_KV:kvMock() },{ fetchImpl,requestRows,limit:2 });
  assert.equal(result.ok,true);
  assert.equal(result.degraded,true);
  assert.equal(result.eventsAnalyzed,2);
  assert.equal(result.actionableEvents,1);
  assert.equal(result.events[1].statisticsError,'API_FOOTBALL_RATE_LIMITED');
  assert.equal(result.providerErrors.length,1);
});

// 2026-08-04 (issue #837 follow-through): real production evidence showed the shared real per-
// minute API-Football budget essentially always near-saturated by concurrent LIVE lane traffic,
// starving the narrow, higher-value PREMATCH/third-bookmaker recovery path. This proves the LIVE
// lane genuinely defers to its own existing stale-snapshot fallback -- instead of making fresh
// real calls -- whenever that critical path holds an active reservation.
test('live radar scan defers to a stale snapshot instead of making fresh calls when a priority reservation is active',async()=>{
  // Each runLiveRadarScan invocation resolves its scan snapshot from an in-process memory cache
  // before ever consulting KV, so simulating "aged but not expired" staleness (as a real second,
  // independent Worker invocation minutes later would see) requires loading a genuinely separate
  // module instance for the second call -- its own memory cache starts empty and must read the
  // (deliberately aged) KV-persisted snapshot directly, exactly like a fresh invocation would.
  const { runLiveRadarScan:firstScan }=await loadModule();
  const { reserveCriticalWindow }=await import('../src/intelligence/api-football-priority-reservation.js');
  const store=new Map();
  const kv={
    async get(key,options){ const raw=store.get(key); return options?.type==='json'&&raw ? JSON.parse(raw) : raw ?? null; },
    async put(key,value){ store.set(key,value); }
  };
  const env={ BETPRO_API_FOOTBALL_KEY:'priority-test-key',LIVE_KV:kv };
  let fetchCalls=0;
  const fetchImpl=async url=>{
    fetchCalls+=1;
    if(url.endsWith('/fixtures?live=all')) return jsonResponse([liveFixture()]);
    if(url.includes('/fixtures/statistics?fixture=123')) return jsonResponse(liveStatistics());
    throw new Error(`unexpected_url_${url}`);
  };
  const first=await firstScan(env,{ fetchImpl,limit:4 });
  assert.equal(first.ok,true);
  const callsAfterFirstScan=fetchCalls;
  assert.ok(callsAfterFirstScan>0);

  // Age the KV-persisted scan snapshot past the 90s fresh-cache window (but still within the
  // stale fallback window) so the next, independent invocation would otherwise make fresh calls.
  const snapshotEntry=[...store.entries()].find(([key])=>key.includes('scan-snapshot'));
  assert.ok(snapshotEntry,'expected a scan snapshot to have been persisted');
  const [snapshotKey,snapshotRaw]=snapshotEntry;
  const snapshot=JSON.parse(snapshotRaw);
  snapshot.savedAt=Date.now()-100_000;
  store.set(snapshotKey,JSON.stringify(snapshot));

  await reserveCriticalWindow(env,Date.now(),60_000);
  const { runLiveRadarScan:secondScan }=await loadModule();
  const second=await secondScan(env,{ fetchImpl,limit:4 });
  assert.equal(fetchCalls,callsAfterFirstScan,'no fresh real requests should be made while the critical reservation is active');
  assert.equal(second.ok,true);
  assert.equal(second.scanCache.deferredForPriority,true);
  assert.equal(second.scanCache.stale,true);
  assert.equal(second.eventsAnalyzed,1);
});

// 2026-08-07 (issue #837 follow-through): real evidence (audit-only scan runs 31170928056 and
// 31171800249) showed the deferral above only helps once a stale snapshot exists. On a cold
// cache -- the exact state of a fresh Worker isolate, a freshly expired KV snapshot, or a scope
// fingerprint that changed after a deploy -- the previous code had nothing to fall back on and
// made real calls anyway, competing with the PREMATCH critical window it was supposed to respect.
test('live radar scan defers with zero real calls when a priority reservation is active and no snapshot exists to fall back on',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const { reserveCriticalWindow }=await import('../src/intelligence/api-football-priority-reservation.js');
  const env={ BETPRO_API_FOOTBALL_KEY:'cold-cache-priority-test-key',LIVE_KV:kvMock() };
  await reserveCriticalWindow(env,Date.now(),60_000);
  let fetchCalls=0;
  const fetchImpl=async url=>{ fetchCalls+=1; throw new Error(`must_not_call_${url}`); };
  const result=await runLiveRadarScan(env,{ fetchImpl,limit:4 });
  assert.equal(fetchCalls,0,'no real provider requests should be made while a priority reservation is active with no snapshot to reuse');
  assert.equal(result.ok,true);
  assert.equal(result.degraded,true);
  assert.equal(result.eventsAnalyzed,0);
  assert.equal(result.events.length,0);
  assert.equal(result.scanCache.deferredForPriority,true);
  assert.equal(result.scanCache.stale,false);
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