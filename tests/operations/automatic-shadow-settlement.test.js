import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveOfficialScoreOutcome, runAutomaticShadowSettlement, fixtureResult } from '../../src/operations/automatic-shadow-settlement.js';
import { createApiFootballBackpressure } from '../../src/intelligence/api-football-backpressure.js';

function record(overrides={}){
  return {market:'match winner',selection:'home',publication:{homeTeam:'Sevilla',awayTeam:'Betis',market:'match winner',selection:'home'},...overrides};
}

function fakeHeaders(values={}){const normalized=new Map(Object.entries(values).map(([key,value])=>[key.toLowerCase(),String(value)]));return{get(name){return normalized.get(String(name).toLowerCase())??null;}};}
function fakeResponse({remaining=9,limit=10,payload={errors:[],response:[]}}={}){return{ok:true,status:200,headers:fakeHeaders({'x-ratelimit-limit':limit,'x-ratelimit-remaining':remaining}),async json(){return payload;}};}
function fakeClock(){let current=1000;const waits=[];return{now:()=>current,waits,async sleep(ms){waits.push(ms);current+=ms;}};}
function finishedFixturePayload(home,away){return{errors:[],response:[{fixture:{status:{short:'FT'}},goals:{home,away}}]};}

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
  async list({prefix,limit}={}){
    const keys=[...this.map.keys()].filter(key=>key.startsWith(prefix)).slice(0,limit).map(name=>({name}));
    return {keys};
  }
}

// Diagnosis: automatic settlement's official-score lookup fired a direct, unqueued fetch to
// API-Football on every cron tick, running in parallel (Promise.allSettled) with the main LIVE
// scan's own fixtures/statistics calls -- both real API-Football consumers, invisible to each
// other, competing for the same per-minute budget. Flagged (not fixed) in PR #758 to keep that
// PR minimal; fixed here the same way as current-team-news: route through the shared queue.

test('fixtureResult routes the official-score lookup through the shared API-Football backpressure queue instead of an untracked direct fetch',async()=>{
  const clock=fakeClock();
  const limiter=createApiFootballBackpressure({now:clock.now,sleepImpl:clock.sleep});
  // Simulate another real, already-queued API-Football consumer (e.g. the LIVE scan's own
  // fixtures/statistics calls) having just observed a nearly-exhausted per-minute budget.
  await limiter.requestRows({url:'https://api.test/live-lane-consumer',fetchImpl:async()=>fakeResponse({remaining:1})});
  const waitsBefore=clock.waits.length;
  const fetchImpl=async()=>fakeResponse({remaining:5,payload:finishedFixturePayload(2,1)});
  const result=await fixtureResult({BETPRO_API_FOOTBALL_KEY:'test-key'},12345,{requestRows:limiter.requestRows,fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.home,2);
  assert.equal(result.away,1);
  assert.ok(clock.waits.length>waitsBefore,'the official-score lookup must wait on the same shared queue state a real LIVE-lane consumer already established, instead of firing as an untracked direct fetch invisible to it');
});

test('runAutomaticShadowSettlement threads the shared request queue into every fixture it settles',async()=>{
  const calls=[];
  const requestRows=async({url})=>{calls.push(url);return finishedFixturePayload(1,0).response;};
  const kv=new MemoryKV();
  const settleableRecord={
    recordId:'rec-1',
    fixtureId:555,
    state:'SHADOW_APPROVED',
    market:'match winner',
    selection:'home',
    publication:{homeTeam:'Sevilla',awayTeam:'Betis',market:'match winner',selection:'home',kickoff:new Date(Date.now()-3*60*60*1000).toISOString()}
  };
  await kv.put('betpro:shadow:picks:rec-1',JSON.stringify(settleableRecord));
  const result=await runAutomaticShadowSettlement(
    { BETPRO_AUTO_SETTLEMENT_ENABLED:'true',BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kv },
    { requestRows }
  );
  assert.equal(result.ok,true);
  assert.equal(result.settled,1);
  assert.equal(calls.length,1);
  assert.ok(calls[0].includes('/fixtures?id=555'));
});

test('settles a match winner from official score',()=>{
  const result=resolveOfficialScoreOutcome(record(),2,0);
  assert.equal(result.ok,true);
  assert.equal(result.outcome,'WON');
  assert.match(result.explanation,/2-0/);
});

test('settles BTTS without inventing context',()=>{
  const result=resolveOfficialScoreOutcome(record({market:'BTTS',selection:'Yes',publication:{homeTeam:'A',awayTeam:'B',market:'BTTS',selection:'Yes'}}),1,1);
  assert.equal(result.ok,true);
  assert.equal(result.outcome,'WON');
});

test('returns VOID for DNB draw',()=>{
  const result=resolveOfficialScoreOutcome(record({market:'Draw No Bet',selection:'Sevilla',publication:{homeTeam:'Sevilla',awayTeam:'Betis',market:'Draw No Bet',selection:'Sevilla'}}),1,1);
  assert.equal(result.ok,true);
  assert.equal(result.outcome,'VOID');
});

test('blocks unsupported markets instead of guessing',()=>{
  const result=resolveOfficialScoreOutcome(record({market:'player shots',selection:'Player over 2.5',publication:{homeTeam:'A',awayTeam:'B',market:'player shots',selection:'Player over 2.5'}}),2,1);
  assert.equal(result.ok,false);
  assert.equal(result.blocker,'UNSUPPORTED_AUTOMATIC_SETTLEMENT_MARKET');
});