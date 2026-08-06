const test = require('node:test');
const assert = require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/operations/live-radar-verified-scan.js?test=${sequence}`); }
function response(data){ return new Response(JSON.stringify({ response:data,errors:{} }),{ status:200,headers:{ 'content-type':'application/json' } }); }
function rateLimitedResponse(retryAfter='60'){ return new Response(JSON.stringify({ response:[],errors:{ rateLimit:'Too many requests.' } }),{ status:200,headers:{ 'content-type':'application/json','retry-after':retryAfter } }); }
async function directRequestRows({url,headers,fetchImpl,onResponse}){
  const providerResponse=await fetchImpl(url,{headers});
  if(typeof onResponse==='function') onResponse(providerResponse);
  const payload=await providerResponse.json();
  if(!providerResponse.ok || (payload?.errors && Object.keys(payload.errors).length)){
    const detail=JSON.stringify(payload?.errors||{});
    const error=new Error(`api_football_error_${detail}`);
    error.rateLimited=providerResponse.status===429 || /too many requests|rate.?limit|requests per minute/i.test(detail);
    throw error;
  }
  return Array.isArray(payload?.response)?payload.response:[];
}
function fixture(id=777,home='Alpha',away='Beta'){ return { fixture:{ id,status:{ short:'2H',elapsed:64 } },league:{ name:'Test League' },teams:{ home:{ id:1,name:home },away:{ id:2,name:away } },goals:{ home:0,away:0 } }; }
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
  const result=await runVerifiedLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'verified-scan-test-key-777' },{ fetchImpl,requestRows:directRequestRows,limit:1,bet365Payloads:{} });
  assert.equal(result.ok,true);
  assert.equal(result.mode,'api-football-live-radar-bet365-verified-v7');
  assert.deepEqual(result.apiFootballRetry,{ attempted:false,delayMs:0,recovered:false,deferredToNextCron:false,reason:null });
  assert.equal(result.bet365Verification.source,'request_payloads');
  assert.equal(result.bet365Verification.automaticFeed.attempted,false);
  assert.equal(result.picksReady,0);
  assert.equal(result.marketCoverage.blocker,'LIVE_MARKET_QUOTES_REQUIRED');
  assert.equal(result.verifiedCandidates.length,0);
  assert.equal(result.libraryCoverage.requested,true);
  assert.equal(result.libraryCoverage.failClosed,true);
  assert.equal(result.matchedStatisticsRecovery.sharedBackpressure,true);
  assert.equal(result.safety.externalEffectsExecuted,false);
  assert.equal(result.safety.humanReviewRequired,true);
});

test('verified live scan defers a provider minute limit to the next cron without a second fixtures request',async()=>{
  const { runVerifiedLiveRadarScan }=await loadModule();
  let fixtureCalls=0;
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) { fixtureCalls+=1; return rateLimitedResponse(); }
    throw new Error(`unexpected_${url}`);
  };
  const result=await runVerifiedLiveRadarScan(
    { BETPRO_API_FOOTBALL_KEY:'verified-scan-retry-key-777' },
    { fetchImpl,requestRows:directRequestRows,limit:1,bet365Payloads:{} }
  );
  assert.equal(result.ok,true);
  assert.equal(fixtureCalls,1);
  assert.deepEqual(result.apiFootballRetry,{ attempted:false,delayMs:0,recovered:false,deferredToNextCron:true,reason:'RATE_LIMIT_RETRY_DEFERRED_TO_NEXT_CRON' });
  assert.equal(result.liveFixturesReceived,0);
  assert.equal(result.eventsAnalyzed,0);
  assert.equal(result.actionableEvents,0);
  assert.equal(result.picksReady,0);
  assert.equal(result.safety.externalEffectsExecuted,false);
  assert.equal(result.safety.humanReviewRequired,true);
});

// Diagnosis: production LIVE payloads report bet365QueryTargets:4, bet365MatchedFixtures:0
// (nearestBlocker BET365_LIVE_EVENT_NOT_FOUND) but expose only fixture IDs for the query
// targets actually compared against the Bet365/odds-api-io catalog, with no team identity to
// inspect why the match failed. queryTargetDetails carries the same identity fields
// (home/away team names, competition) the matching logic itself used.
// 2026-08-06 (issue #837): the PREMATCH quiet-window reservation used to gate only LIVE's
// API-Football calls (live-radar-admin.js); this automatic odds-api.io Bet365 payload fetch ran
// unconditionally, so LIVE kept consuming the same shared odds-api.io per-minute budget during a
// reserved PREMATCH critical window -- confirmed by three consecutive real production scans
// failing with RATE_LIMITED even after reserving. This proves LIVE now defers instead of calling
// odds-api.io while the reservation is active.
test('defers the automatic odds-api.io Bet365 fetch while a PREMATCH critical window is reserved',async()=>{
  const { runVerifiedLiveRadarScan }=await loadModule();
  const { reserveCriticalWindow }=require('../src/intelligence/api-football-priority-reservation');
  class MemoryKV { constructor(){ this.map=new Map(); } async get(key,options){ const raw=this.map.get(key); return options?.type==='json'&&raw?JSON.parse(raw):(raw??null); } async put(key,value,options){ this.map.set(key,value); } }
  const kv=new MemoryKV();
  const now=Date.now();
  await reserveCriticalWindow({ LIVE_KV:kv },now,60_000);
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return response([fixture(555,'River Plate','Boca Juniors')]);
    throw new Error(`unexpected_odds_api_io_call_during_reserved_window_${url}`);
  };
  const result=await runVerifiedLiveRadarScan(
    { BETPRO_API_FOOTBALL_KEY:'verified-scan-defer-key-555',BETPRO_ODDS_API_IO_KEY:'odds-api-io-defer-key',LIVE_KV:kv },
    { fetchImpl,requestRows:directRequestRows,limit:1,nowMs:now }
  );
  assert.equal(result.ok,true);
  assert.equal(result.bet365Verification.automaticFeed.attempted,false);
  assert.equal(result.bet365Verification.automaticFeed.deferredForPriority,true);
  assert.equal(result.bet365Verification.automaticFeed.diagnostics,null);
});

test('makes the automatic odds-api.io Bet365 fetch once the reserved critical window expires',async()=>{
  const { runVerifiedLiveRadarScan }=await loadModule();
  const { reserveCriticalWindow }=require('../src/intelligence/api-football-priority-reservation');
  class MemoryKV { constructor(){ this.map=new Map(); } async get(key,options){ const raw=this.map.get(key); return options?.type==='json'&&raw?JSON.parse(raw):(raw??null); } async put(key,value,options){ this.map.set(key,value); } }
  const kv=new MemoryKV();
  const now=Date.now();
  await reserveCriticalWindow({ LIVE_KV:kv },now,1_000);
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return response([fixture(555,'River Plate','Boca Juniors')]);
    if(url.startsWith('https://api.odds-api.io/')) return new Response(JSON.stringify([]),{ status:200,headers:{ 'content-type':'application/json' } });
    throw new Error(`unexpected_${url}`);
  };
  const result=await runVerifiedLiveRadarScan(
    { BETPRO_API_FOOTBALL_KEY:'verified-scan-expired-key-555',BETPRO_ODDS_API_IO_KEY:'odds-api-io-expired-key',LIVE_KV:kv },
    { fetchImpl,requestRows:directRequestRows,limit:1,nowMs:now+5_000 }
  );
  assert.equal(result.ok,true);
  assert.equal(result.bet365Verification.automaticFeed.attempted,true);
  assert.equal(result.bet365Verification.automaticFeed.deferredForPriority,false);
});

test('reports the team identity of every automatic Bet365 query target, not just fixture ids',async()=>{
  const { runVerifiedLiveRadarScan }=await loadModule();
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return response([fixture(555,'River Plate','Boca Juniors')]);
    if(url.startsWith('https://api.odds-api.io/')) return new Response(JSON.stringify([]),{ status:200,headers:{ 'content-type':'application/json' } });
    throw new Error(`unexpected_${url}`);
  };
  const result=await runVerifiedLiveRadarScan(
    { BETPRO_API_FOOTBALL_KEY:'verified-scan-test-key-555',BETPRO_ODDS_API_IO_KEY:'odds-api-io-test-key' },
    { fetchImpl,requestRows:directRequestRows,limit:1 }
  );
  assert.equal(result.ok,true);
  assert.equal(result.bet365Verification.automaticFeed.attempted,true);
  const diagnostics=result.bet365Verification.automaticFeed.diagnostics;
  assert.deepEqual(diagnostics.queryTargets,[555]);
  assert.equal(diagnostics.queryTargetDetails.length,1);
  assert.deepEqual(diagnostics.queryTargetDetails[0],{ fixtureId:555,homeTeam:'River Plate',awayTeam:'Boca Juniors',competition:'Test League' });
  assert.equal(diagnostics.matches[0].matched,false);
  assert.equal(diagnostics.matches[0].reason,'BET365_LIVE_EVENT_NOT_FOUND');
});

// Instrumentation: production reports fixturesReceived:8 / eventsAnalyzed:8 but
// bet365QueryTargets:4 -- half of the live fixtures API-Football returns never even reach the
// Bet365 matching step, dropped purely by the configured query budget (bet365QueryLimit), a
// stage the previous diagnostics never distinguished from a genuine matching failure. This test
// reproduces that exact 8-received/4-queried shape with a real bounded query limit (no catalog
// coverage at all) and proves bet365PipelineTrace correctly separates the two distinct loss
// points instead of reporting one aggregate "not matched" bucket.
test('pinpoints the exact pipeline stage where each live fixture is lost, distinguishing the query budget from a real matching failure',async()=>{
  const { runVerifiedLiveRadarScan }=await loadModule();
  const liveFixtures=Array.from({ length:8 },(_,index)=>fixture(700+index,`Home ${index}`,`Away ${index}`));
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return response(liveFixtures);
    if(url.startsWith('https://api.odds-api.io/')) return new Response(JSON.stringify([]),{ status:200,headers:{ 'content-type':'application/json' } });
    throw new Error(`unexpected_${url}`);
  };
  const result=await runVerifiedLiveRadarScan(
    { BETPRO_API_FOOTBALL_KEY:'verified-scan-trace-key-700',BETPRO_ODDS_API_IO_KEY:'odds-api-io-trace-key' },
    { fetchImpl,requestRows:directRequestRows,bet365QueryLimit:4 }
  );
  assert.equal(result.ok,true);
  assert.equal(result.coverageBudget.fixturesAcquired,8);
  assert.equal(result.coverageBudget.bet365QueryLimit,4);
  assert.equal(result.coverageBudget.bet365QueryTargets,4);
  assert.equal(result.bet365PipelineTrace.length,8);
  const byStage=result.bet365PipelineTrace.reduce((acc,entry)=>{ acc[entry.lostAt]=(acc[entry.lostAt]||0)+1; return acc; },{});
  assert.deepEqual(byStage,{ query_target_selection:4,matching:4 });
  assert.deepEqual(result.bet365PipelineTraceSummary,{ total:8,fullyMatched:0,lostAt:{ query_target_selection:4,matching:4 } });
  const budgetExcluded=result.bet365PipelineTrace.filter(entry=>entry.lostAt==='query_target_selection');
  assert.ok(budgetExcluded.every(entry=>entry.reason==='BET365_QUERY_TARGET_LIMIT_EXCLUDED'));
  const unmatched=result.bet365PipelineTrace.filter(entry=>entry.lostAt==='matching');
  assert.ok(unmatched.every(entry=>entry.reason==='BET365_LIVE_EVENT_NOT_FOUND'));
});

// 2026-08-04 (issue #837 follow-through): the diagnostics-admin endpoint used to trigger its own
// real scan on every GET; it now must serve the last real, successful scan from a persisted
// snapshot instead. This proves the real (governed-cycle) entrypoint actually writes that
// snapshot, and that a failed base scan (no api key) never overwrites a prior real snapshot with
// an empty/degraded one.
test('persists a real successful scan to the verified-scan snapshot for the read-only diagnostics endpoint',async()=>{
  const { runVerifiedLiveRadarScan,readVerifiedScanSnapshot }=await loadModule();
  class MemoryKV { constructor(){ this.map=new Map(); } async get(key,options){ const raw=this.map.get(key); return options?.type==='json'&&raw?JSON.parse(raw):(raw??null); } async put(key,value){ this.map.set(key,value); } }
  const kv=new MemoryKV();
  const fetchImpl=async url=>{
    if(url.endsWith('/fixtures?live=all')) return response([fixture(555,'River Plate','Boca Juniors')]);
    if(url.startsWith('https://api.odds-api.io/')) return new Response(JSON.stringify([]),{ status:200,headers:{ 'content-type':'application/json' } });
    throw new Error(`unexpected_${url}`);
  };
  const env={ BETPRO_API_FOOTBALL_KEY:'verified-scan-snapshot-key-555',BETPRO_ODDS_API_IO_KEY:'odds-api-io-test-key',LIVE_KV:kv };
  const result=await runVerifiedLiveRadarScan(env,{ fetchImpl,requestRows:directRequestRows,limit:1 });
  assert.equal(result.ok,true);
  const snapshot=await readVerifiedScanSnapshot(env);
  assert.ok(snapshot,'a real successful scan must persist a snapshot');
  assert.equal(snapshot.result.bet365Verification.automaticFeed.diagnostics.queryTargetDetails[0].homeTeam,'River Plate');
});

test('a failed base scan (no api key) never persists a snapshot',async()=>{
  const { runVerifiedLiveRadarScan,readVerifiedScanSnapshot }=await loadModule();
  class MemoryKV { constructor(){ this.map=new Map(); } async get(key,options){ const raw=this.map.get(key); return options?.type==='json'&&raw?JSON.parse(raw):(raw??null); } async put(key,value){ this.map.set(key,value); } }
  const kv=new MemoryKV();
  const env={ LIVE_KV:kv };
  const result=await runVerifiedLiveRadarScan(env,{ limit:1 });
  assert.equal(result.ok,false);
  assert.equal(await readVerifiedScanSnapshot(env),null);
});

test('bet365PipelineTrace covers the payload-fetch and markets-received stages directly',async()=>{
  const { bet365PipelineTrace,bet365PipelineTraceSummary }=await loadModule();
  const baseEvents=[
    { fixtureId:1,homeTeam:'Alpha',awayTeam:'Beta' },
    { fixtureId:2,homeTeam:'Gamma',awayTeam:'Delta' },
    { fixtureId:3,homeTeam:'Epsilon',awayTeam:'Zeta' }
  ];
  const queryTargets=[baseEvents[0],baseEvents[1],baseEvents[2]];
  const matches=[
    { fixtureId:1,matched:true,eventId:'evt-1',bet365Payload:false,reason:'odds_api_io_http_500' },
    { fixtureId:2,matched:true,eventId:'evt-2',bet365Payload:true },
    { fixtureId:3,matched:true,eventId:'evt-3',bet365Payload:true }
  ];
  const finalEvents=[
    { fixtureId:2,radar:{ marketCoverage:{ quoted:[],blocker:'LIVE_MARKET_QUOTES_REQUIRED' } } },
    { fixtureId:3,radar:{ marketCoverage:{ quoted:['match_winner:home:none'] } } }
  ];
  const trace=bet365PipelineTrace(baseEvents,queryTargets,matches,finalEvents);
  assert.deepEqual(trace[0],{ fixtureId:1,homeTeam:'Alpha',awayTeam:'Beta',lostAt:'bet365_payload',reason:'odds_api_io_http_500',eventId:'evt-1' });
  assert.deepEqual(trace[1],{ fixtureId:2,homeTeam:'Gamma',awayTeam:'Delta',lostAt:'markets_received',reason:'LIVE_MARKET_QUOTES_REQUIRED',eventId:'evt-2' });
  assert.deepEqual(trace[2],{ fixtureId:3,homeTeam:'Epsilon',awayTeam:'Zeta',lostAt:null,eventId:'evt-3',quotedMarkets:1 });
  assert.deepEqual(bet365PipelineTraceSummary(trace),{ total:3,fullyMatched:1,lostAt:{ bet365_payload:1,markets_received:1 } });
});

test('recovers missing live statistics through the shared request contract',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[{ fixtureId:777,homeTeamId:1,homeTeam:'Alpha',awayTeamId:2,awayTeam:'Beta',scoreline:'0-0',status:'2H',minute:64,statisticsError:'API_FOOTBALL_RATE_LIMITED',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }] };
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.includes('/fixtures/statistics?fixture=777')) return response(stats());
    throw new Error(`unexpected_${url}`);
  };
  const routed=[];
  const requestRows=async args=>{ routed.push(args.url); return directRequestRows(args); };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'recovery-key-777' },base,{},
    { fetchImpl,requestRows,statisticsRecoveryLimit:5 }
  );
  assert.equal(result.diagnostics.attempted,true);
  assert.equal(result.diagnostics.eligibleFixtures,1);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[777]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[777]);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries,[]);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,false);
  assert.equal(result.diagnostics.sharedBackpressure,true);
  assert.equal(result.events[0].statisticsError,null);
  assert.equal(result.events[0].radar.blockers.includes('LIVE_STATS_MISSING'),false);
  assert.deepEqual(routed,['https://v3.football.api-sports.io/fixtures/statistics?fixture=777']);
  assert.equal(calls.length,1);
});

test('keeps a Bet365-matched fixture blocked when its single live statistics request is empty',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[{ fixtureId:111,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'2H',minute:64,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }] };
  const payloads={ 111:{ eventId:'a' } };
  let statisticsCalls=0;
  const fetchImpl=async url=>{ if(url.includes('/fixtures/statistics?fixture=111')) { statisticsCalls+=1; return response([]); } throw new Error(`unexpected_${url}`); };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'empty-retry-key-111' },base,payloads,
    { fetchImpl,requestRows:directRequestRows,statisticsRecoveryLimit:1 }
  );
  assert.equal(statisticsCalls,1);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries,[]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[]);
  assert.deepEqual(result.diagnostics.failed,[{ fixtureId:111,stage:'statistics',attempt:1,error:'LIVE_STATS_EMPTY' }]);
  assert.equal(result.events[0].statisticsError,'LIVE_STATS_EMPTY');
});

test('target limit bounds attempted Bet365 fixtures even when the first statistics response stays empty',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[
    { fixtureId:111,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Empty',scoreline:'0-0',status:'2H',minute:60,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } },
    { fixtureId:222,homeTeamId:1,homeTeam:'Second',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'2H',minute:40,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }
  ] };
  const payloads={ 111:{ eventId:'a' },222:{ eventId:'b' } };
  const calls=[];
  const fetchImpl=async url=>{ calls.push(url); if(url.includes('/fixtures/statistics?fixture=111')) return response([]); throw new Error(`unexpected_${url}`); };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'bounded-key-111' },base,payloads,
    { fetchImpl,requestRows:directRequestRows,statisticsRecoveryLimit:1 }
  );
  assert.equal(result.diagnostics.targetLimit,1);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[111]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[]);
  assert.equal(calls.some(url=>url.includes('fixture=222') || url.includes('id=222')),false);
  assert.equal(calls.length,1);
});

test('tries the next prioritized Bet365 fixture when the configured attempt limit allows it',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[
    { fixtureId:111,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Empty',scoreline:'0-0',status:'2H',minute:60,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } },
    { fixtureId:222,homeTeamId:1,homeTeam:'Second',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'2H',minute:40,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }
  ] };
  const payloads={ 111:{ eventId:'a' },222:{ eventId:'b' } };
  const calls=[];
  const fetchImpl=async url=>{ calls.push(url); if(url.includes('/fixtures/statistics?fixture=111')) return response([]); if(url.includes('/fixtures/statistics?fixture=222')) return response(stats()); throw new Error(`unexpected_${url}`); };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'fallback-key-222' },base,payloads,
    { fetchImpl,requestRows:directRequestRows,statisticsRecoveryLimit:2 }
  );
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[111,222]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[222]);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries,[]);
  assert.deepEqual(result.diagnostics.failed[0],{ fixtureId:111,stage:'statistics',attempt:1,error:'LIVE_STATS_EMPTY' });
  assert.equal(result.events[1].statisticsError,null);
  assert.equal(calls.length,2);
});

test('stops immediately after a final shared-queue rate limit',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[{ fixtureId:333,homeTeamId:1,homeTeam:'Alpha',awayTeamId:2,awayTeam:'Beta',scoreline:'0-0',status:'2H',minute:64,statisticsError:'API_FOOTBALL_RATE_LIMITED',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }] };
  const payloads={ 333:{ eventId:'c' } };
  let statisticsCalls=0;
  const fetchImpl=async url=>{ if(url.includes('/fixtures/statistics?fixture=333')) { statisticsCalls+=1; return rateLimitedResponse(); } throw new Error(`unexpected_${url}`); };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'rate-limit-key-333' },base,payloads,
    { fetchImpl,requestRows:directRequestRows,statisticsRecoveryLimit:1 }
  );
  assert.equal(statisticsCalls,1);
  assert.deepEqual(result.diagnostics.rateLimitRetries,[]);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries,[]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[]);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
});

// Production evidence: bet365MatchedFixtures:2, bet365PayloadFixtures:2 (two real Bet365
// payloads received via odds-api-io), yet matchedStatisticsRecovery reported
// attempted:false, eligibleFixtures:0 -- meaning the two matched, payload-bearing fixtures
// never even entered the statistics-recovery eligibility list. providerErrors was empty
// (no rate limit), ruling out an operational cause. Traced to recoverMatchedFixtureStatistics's
// eligibility filter: Object.keys(payloadForFixture(payloads,event.fixtureId)).length > 0
// requires the STORED payload object itself to have at least one own enumerable key, not
// merely that a payload entry was received for that fixture. A structurally minimal payload
// object for a matched fixture (e.g. {}) is a real, received Bet365/consensus payload -- it
// should still count as "we have a payload for this fixture" for recovery-eligibility
// purposes, independent of its internal shape.
test('marks a Bet365-matched fixture eligible for statistics recovery even when its payload object has no own keys',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[{ fixtureId:1001,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'1H',minute:30,statisticsError:'LIVE_STATS_DEFERRED',radar:{ blockers:[],recommendedMarkets:[] } }] };
  const payloads={ '1001':{} };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'payload-presence-key-1001' },base,payloads,
    { fetchImpl:async url=>{ if(url.includes('/fixtures/statistics?fixture=1001')) return response(stats()); throw new Error(`unexpected_${url}`); },requestRows:directRequestRows,requireBet365Match:true,statisticsRecoveryLimit:2 }
  );
  assert.equal(result.diagnostics.attempted,true);
  assert.equal(result.diagnostics.eligibleFixtures,1);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[1001]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[1001]);
  assert.equal(result.events[0].statisticsError,null);
});

test('stops the recovery batch after the first final provider rate limit',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[
    { fixtureId:111,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Blocked',scoreline:'0-0',status:'2H',minute:70,statisticsError:'API_FOOTBALL_RATE_LIMITED',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } },
    { fixtureId:222,homeTeamId:1,homeTeam:'Second',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'2H',minute:50,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }
  ] };
  const payloads={ 111:{ eventId:'a' },222:{ eventId:'b' } };
  const calls=[];
  const fetchImpl=async url=>{ calls.push(url); if(url.includes('/fixtures/statistics?fixture=111')) return rateLimitedResponse(); throw new Error(`unexpected_${url}`); };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'stop-rate-limit-key-111' },base,payloads,
    { fetchImpl,requestRows:directRequestRows,statisticsRecoveryLimit:2 }
  );
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[111]);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
  assert.equal(calls.length,1);
  assert.equal(calls.some(url=>url.includes('id=222') || url.includes('fixture=222')),false);
});