const test = require('node:test');
const assert = require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/operations/live-radar-verified-scan.js?test=${sequence}`); }
function response(data){ return new Response(JSON.stringify({ response:data,errors:{} }),{ status:200,headers:{ 'content-type':'application/json' } }); }
function rateLimitedResponse(retryAfter='60'){ return new Response(JSON.stringify({ response:[],errors:{ rateLimit:'Too many requests.' } }),{ status:200,headers:{ 'content-type':'application/json','retry-after':retryAfter } }); }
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
  const base={ events:[{ fixtureId:777,homeTeamId:1,homeTeam:'Alpha',awayTeamId:2,awayTeam:'Beta',scoreline:'0-0',status:'2H',minute:64,statisticsError:'API_FOOTBALL_RATE_LIMITED',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }] };
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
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
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries,[]);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,false);
  assert.equal(result.events[0].statisticsError,null);
  assert.equal(result.events[0].radar.blockers.includes('LIVE_STATS_MISSING'),false);
  assert.equal(calls.length,1);
});

test('recovers a Bet365-matched fixture when live statistics appear on the bounded retry',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[{ fixtureId:111,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'2H',minute:64,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }] };
  const payloads={ 111:{ eventId:'a' } };
  let statisticsCalls=0;
  const fetchImpl=async url=>{
    if(url.includes('/fixtures/statistics?fixture=111')) {
      statisticsCalls+=1;
      return statisticsCalls===1 ? response([]) : response(stats());
    }
    throw new Error(`unexpected_${url}`);
  };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'empty-retry-key-111' },
    base,
    payloads,
    { fetchImpl,emptyStatisticsRetryDelayMs:0,matchedStatisticsRetryDelayMs:0,statisticsRecoveryLimit:1 }
  );
  assert.equal(statisticsCalls,2);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries,[{ fixtureId:111,attempt:1,delayMs:0 }]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[111]);
  assert.deepEqual(result.diagnostics.failed,[]);
  assert.equal(result.events[0].statisticsError,null);
});

test('target limit bounds attempted Bet365 fixtures even when the first statistics response stays empty',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[
    { fixtureId:111,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Empty',scoreline:'0-0',status:'2H',minute:60,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } },
    { fixtureId:222,homeTeamId:1,homeTeam:'Second',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'2H',minute:40,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }
  ] };
  const payloads={ 111:{ eventId:'a' },222:{ eventId:'b' } };
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.includes('/fixtures/statistics?fixture=111')) return response([]);
    throw new Error(`unexpected_${url}`);
  };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'bounded-key-111' },
    base,
    payloads,
    { fetchImpl,emptyStatisticsRetryDelayMs:0,matchedStatisticsRetryDelayMs:0,statisticsRecoveryLimit:1 }
  );
  assert.equal(result.diagnostics.targetLimit,1);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[111]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[]);
  assert.equal(calls.some(url=>url.includes('fixture=222') || url.includes('id=222')),false);
  assert.equal(calls.length,2);
});

test('tries the next prioritized Bet365 fixture when the configured attempt limit allows it',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[
    { fixtureId:111,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Empty',scoreline:'0-0',status:'2H',minute:60,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } },
    { fixtureId:222,homeTeamId:1,homeTeam:'Second',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'2H',minute:40,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }
  ] };
  const payloads={ 111:{ eventId:'a' },222:{ eventId:'b' } };
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.includes('/fixtures/statistics?fixture=111')) return response([]);
    if(url.includes('/fixtures/statistics?fixture=222')) return response(stats());
    throw new Error(`unexpected_${url}`);
  };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'fallback-key-222' },
    base,
    payloads,
    { fetchImpl,emptyStatisticsRetryDelayMs:0,matchedStatisticsRetryDelayMs:0,statisticsRecoveryLimit:2 }
  );
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[111,222]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[222]);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries,[{ fixtureId:111,attempt:1,delayMs:0 }]);
  assert.deepEqual(result.diagnostics.failed[0],{ fixtureId:111,stage:'statistics',attempt:2,error:'LIVE_STATS_EMPTY' });
  assert.equal(result.events[1].statisticsError,null);
  assert.equal(calls.length,3);
});

test('retries only the statistics endpoint after a rate limit',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[{ fixtureId:333,homeTeamId:1,homeTeam:'Alpha',awayTeamId:2,awayTeam:'Beta',scoreline:'0-0',status:'2H',minute:64,statisticsError:'API_FOOTBALL_RATE_LIMITED',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }] };
  const payloads={ 333:{ eventId:'c' } };
  let statisticsCalls=0;
  const fetchImpl=async url=>{
    if(url.includes('/fixtures/statistics?fixture=333')) { statisticsCalls+=1; return statisticsCalls===1 ? rateLimitedResponse() : response(stats()); }
    throw new Error(`unexpected_${url}`);
  };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'rate-limit-key-333' },
    base,
    payloads,
    { fetchImpl,matchedStatisticsRetryDelayMs:0,statisticsRecoveryLimit:1 }
  );
  assert.equal(statisticsCalls,2);
  assert.deepEqual(result.diagnostics.rateLimitRetries,[{ fixtureId:333,stage:'statistics',attempt:1,delayMs:0 }]);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries,[]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[333]);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,false);
});

test('stops the recovery batch after a rate limit remains after the bounded retry',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[
    { fixtureId:111,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Blocked',scoreline:'0-0',status:'2H',minute:70,statisticsError:'API_FOOTBALL_RATE_LIMITED',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } },
    { fixtureId:222,homeTeamId:1,homeTeam:'Second',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'2H',minute:50,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }
  ] };
  const payloads={ 111:{ eventId:'a' },222:{ eventId:'b' } };
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.includes('/fixtures/statistics?fixture=111')) return rateLimitedResponse();
    throw new Error(`unexpected_${url}`);
  };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'stop-rate-limit-key-111' },
    base,
    payloads,
    { fetchImpl,matchedStatisticsRetryDelayMs:0,statisticsRecoveryLimit:2 }
  );
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[111]);
  assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
  assert.equal(calls.length,2);
  assert.equal(calls.some(url=>url.includes('id=222') || url.includes('fixture=222')),false);
});
