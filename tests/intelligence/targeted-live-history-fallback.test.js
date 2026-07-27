import assert from 'node:assert/strict';
import test from 'node:test';
import { getMatchHistoricalProfile } from '../../src/intelligence/football-library.js';
import { fetchTeamHistory } from '../../src/intelligence/targeted-live-history.js';
import { createApiFootballBackpressure } from '../../src/intelligence/api-football-backpressure.js';

function fakeClock(){let current=1000;const waits=[];return{now:()=>current,waits,sleep:async ms=>{waits.push(ms);current+=ms;}};}

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
function env(overrides={}){return{LIVE_KV:new MemoryKV(),BETPRO_API_FOOTBALL_KEY:'test-key',BETPRO_TARGETED_LIVE_HISTORY_ENABLED:'true',...overrides};}
function providerRow(id,season,homeId,awayId){return{
  fixture:{id,date:`${season}-05-01T12:00:00.000Z`,status:{short:'FT'}},
  league:{id:99,season:Number(season)},
  teams:{home:{id:Number(homeId),name:`Team ${homeId}`},away:{id:Number(awayId),name:`Team ${awayId}`}}
};}
function providerResponse(rows){return{ok:true,status:200,json:async()=>({response:rows,errors:{}})};}

test('does not call targeted history unless the production flag is explicit',async()=>{
  const runtime=env({BETPRO_TARGETED_LIVE_HISTORY_ENABLED:'false'});let calls=0;
  const result=await getMatchHistoricalProfile(runtime,{homeTeamId:'10',awayTeamId:'20',fetchImpl:async()=>{calls+=1;return providerResponse([]);}});
  assert.ok(result.blockers.includes('HISTORICAL_BASELINE_INCOMPLETE'));
  assert.equal(calls,0);
});

test('fetches two bounded team histories and reuses their cache on the next cycle',async()=>{
  const runtime=env();let calls=0;
  const fetchImpl=async url=>{
    calls+=1;
    const parsed=new URL(url),team=parsed.searchParams.get('team');
    assert.equal(parsed.searchParams.get('last'),'99');
    assert.equal(parsed.searchParams.get('status'),'FT-AET-PEN');
    if(team==='10')return providerResponse([providerRow(101,2024,10,30),providerRow(102,2025,10,31)]);
    if(team==='20')return providerResponse([providerRow(201,2024,20,40),providerRow(202,2025,20,41)]);
    throw new Error(`unexpected team ${team}`);
  };
  const first=await getMatchHistoricalProfile(runtime,{homeTeamId:'10',awayTeamId:'20',limit:100,fetchImpl,nowMs:Date.parse('2026-07-22T10:00:00.000Z')});
  assert.equal(first.blockers.length,0);
  assert.equal(first.targetedFallback.ready,true);
  assert.equal(first.targetedFallback.requests,2);
  assert.equal(first.homeFixtures.length,2);
  assert.equal(first.awayFixtures.length,2);
  assert.equal(calls,2);

  const second=await getMatchHistoricalProfile(runtime,{homeTeamId:'10',awayTeamId:'20',limit:100,fetchImpl:async()=>{throw new Error('cache must be reused');},nowMs:Date.parse('2026-07-22T11:00:00.000Z')});
  assert.equal(second.blockers.length,0);
  assert.equal(second.targetedFallback.ready,true);
  assert.equal(second.targetedFallback.requests,0);
  assert.equal(second.targetedFallback.cacheHits,2);
  assert.equal(second.homeFixtures.length,2);
  assert.equal(second.awayFixtures.length,2);
});

test('caches an incomplete one-season baseline and remains fail-closed',async()=>{
  const runtime=env();let calls=0;
  const fetchImpl=async url=>{calls+=1;const team=new URL(url).searchParams.get('team');return providerResponse([providerRow(Number(team)*10,2025,team,Number(team)+100)]);};
  const first=await getMatchHistoricalProfile(runtime,{homeTeamId:'10',awayTeamId:'20',fetchImpl,nowMs:Date.parse('2026-07-22T10:00:00.000Z')});
  assert.ok(first.blockers.includes('HISTORICAL_BASELINE_INCOMPLETE'));
  assert.equal(first.targetedFallback.ready,false);
  assert.equal(first.targetedFallback.requests,2);
  assert.equal(calls,2);

  const second=await getMatchHistoricalProfile(runtime,{homeTeamId:'10',awayTeamId:'20',fetchImpl,nowMs:Date.parse('2026-07-22T11:00:00.000Z')});
  assert.ok(second.blockers.includes('HISTORICAL_BASELINE_INCOMPLETE'));
  assert.equal(second.targetedFallback.requests,0);
  assert.equal(calls,2);
});

test('caps uncached targeted history to two requests in one fifteen-minute window',async()=>{
  const runtime=env(),nowMs=Date.parse('2026-07-22T10:00:00.000Z');let calls=0;
  const fetchImpl=async url=>{calls+=1;const team=new URL(url).searchParams.get('team');return providerResponse([providerRow(Number(team)*10,2024,team,Number(team)+100),providerRow(Number(team)*10+1,2025,team,Number(team)+101)]);};
  await fetchTeamHistory(runtime,'10',{fetchImpl,nowMs});
  await fetchTeamHistory(runtime,'20',{fetchImpl,nowMs});
  await assert.rejects(fetchTeamHistory(runtime,'30',{fetchImpl,nowMs}),error=>error?.budgetExhausted===true);
  assert.equal(calls,2);
});

// Diagnosis: this is the LIVE per-tick governed review cycle's own historical-baseline lookup
// (governed-pick-review-cycle.js's profilesForLiveEvent -> getMatchHistoricalProfile ->
// fetchTeamHistory, one call per team per live event), a real API-Football consumer that fired
// an untracked direct fetch invisible to the shared per-minute budget every other consumer
// (LIVE fixtures/statistics, current-team-news, automatic shadow settlement) already respects.
test('fetchTeamHistory routes the historical lookup through the shared API-Football backpressure queue instead of an untracked direct fetch',async()=>{
  const clock=fakeClock();
  const limiter=createApiFootballBackpressure({now:clock.now,sleepImpl:clock.sleep});
  // Simulate another real, already-queued API-Football consumer having just observed a
  // nearly-exhausted per-minute budget.
  await limiter.requestRows({url:'https://api.test/live-lane-consumer',fetchImpl:async()=>({ok:true,status:200,headers:{get:name=>({'x-ratelimit-limit':'10','x-ratelimit-remaining':'1'})[String(name).toLowerCase()]??null},json:async()=>({response:[],errors:{}})})});
  const waitsBefore=clock.waits.length;
  const runtime=env();
  const fetchImpl=async()=>providerResponse([providerRow(101,2024,10,30),providerRow(102,2025,10,31)]);
  const result=await fetchTeamHistory(runtime,'10',{requestRows:limiter.requestRows,fetchImpl,nowMs:Date.parse('2026-07-22T10:00:00.000Z')});
  assert.equal(result.ready,true);
  assert.ok(clock.waits.length>waitsBefore,'the historical lookup must wait on the same shared queue state a real LIVE-lane consumer already established, instead of firing as an untracked direct fetch invisible to it');
});

test('classifies API-Football minute limits instead of treating them as empty history',async()=>{
  const runtime=env();
  // Uses an isolated limiter instance (fake clock, no real setTimeout delay) instead of the
  // shared production singleton, so the retry this rate-limit response triggers stays fast and
  // doesn't leak state into any other test that happens to run in this same process.
  const clock=fakeClock();
  const limiter=createApiFootballBackpressure({now:clock.now,sleepImpl:clock.sleep});
  await assert.rejects(
    fetchTeamHistory(runtime,'10',{requestRows:limiter.requestRows,fetchImpl:async()=>({ok:true,status:200,json:async()=>({response:[],errors:{rateLimit:'Too many requests per minute'}})})}),
    error=>error?.rateLimited===true&&/api_football_rate_limited/i.test(error.message)
  );
});
