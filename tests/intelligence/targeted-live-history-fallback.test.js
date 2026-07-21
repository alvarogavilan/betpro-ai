import assert from 'node:assert/strict';
import test from 'node:test';
import { getMatchHistoricalProfile,upsertLibraryEntity } from '../../src/intelligence/football-library.js';
import { fetchTeamHistory } from '../../src/intelligence/targeted-live-history.js';

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
function env(){return{LIVE_KV:new MemoryKV(),BETPRO_API_FOOTBALL_KEY:'test-key'};}
function persistedFixture(id,season,homeId,awayId){return{
  type:'fixture',provider:'api-football',externalId:String(id),canonicalId:`api-football:fixture:${id}`,
  competitionId:'api-football:league:99',season:String(season),name:`Team ${homeId} vs Team ${awayId}`,
  observedAt:`${season}-05-01T12:00:00.000Z`,
  data:{season:String(season),teamIds:[`api-football:team:${homeId}`,`api-football:team:${awayId}`],homeTeamId:`api-football:team:${homeId}`,awayTeamId:`api-football:team:${awayId}`,status:'FT'}
};}
function providerRow(id,season,homeId,awayId){return{
  fixture:{id,date:`${season}-05-01T12:00:00.000Z`,status:{short:'FT'}},
  league:{id:99,season:Number(season)},
  teams:{home:{id:Number(homeId),name:`Team ${homeId}`},away:{id:Number(awayId),name:`Team ${awayId}`}}
};}
function providerResponse(rows){return{ok:true,status:200,json:async()=>({response:rows,errors:{}})};}

test('reads existing canonical fixture indexes when LIVE supplies numeric team ids',async()=>{
  const runtime=env();
  await upsertLibraryEntity(runtime,persistedFixture(1,2024,10,20));
  await upsertLibraryEntity(runtime,persistedFixture(2,2025,10,20));
  const result=await getMatchHistoricalProfile(runtime,{homeTeamId:'10',awayTeamId:'20',limit:100,fetchImpl:async()=>{throw new Error('provider must not be called');}});
  assert.equal(result.blockers.length,0);
  assert.equal(result.homeFixtures.length,2);
  assert.equal(result.awayFixtures.length,2);
  assert.deepEqual([...new Set(result.homeFixtures.map(item=>item.season))].sort(),['2024','2025']);
  assert.equal(result.targetedFallback.attempted,false);
});

test('fetches two bounded team histories only when library is missing and persists them for later cycles',async()=>{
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
  assert.equal(first.targetedFallback.persistedFixtures,4);
  assert.equal(calls,2);

  const second=await getMatchHistoricalProfile(runtime,{homeTeamId:'10',awayTeamId:'20',limit:100,fetchImpl:async()=>{throw new Error('persisted library must be reused');}});
  assert.equal(second.blockers.length,0);
  assert.equal(second.targetedFallback.attempted,false);
  assert.equal(second.homeFixtures.length,2);
  assert.equal(second.awayFixtures.length,2);
});

test('caches an incomplete one-season baseline and remains fail-closed without repeated provider calls',async()=>{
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

test('classifies API-Football minute limits instead of treating them as empty history',async()=>{
  const runtime=env();
  await assert.rejects(
    fetchTeamHistory(runtime,'10',{fetchImpl:async()=>({ok:true,status:200,json:async()=>({response:[],errors:{rateLimit:'Too many requests per minute'}})})}),
    error=>error?.rateLimited===true&&/api_football_history/i.test(error.message)
  );
});
