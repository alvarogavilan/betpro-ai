import test from 'node:test';
import assert from 'node:assert/strict';
import { runPrivateFootballDailyRefresh } from '../src/intelligence/private-football-daily-refresh-v3.js';
import { CATALOG_KEY } from '../src/intelligence/private-football-warehouse-backfill.js';
import { readInternalMatchContext } from '../src/intelligence/private-football-warehouse.js';

function kv(seed={}){
  const data=new Map(Object.entries(seed));
  return{
    async get(key){return data.get(key)??null;},
    async put(key,value){data.set(key,value);}
  };
}

const fixtureRow={
  fixture:{id:9001,date:'2026-08-31T20:00:00Z',status:{short:'FT'},venue:{id:5,name:'Ground'}},
  league:{id:200,name:'League',country:'World',season:2026},
  teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},
  goals:{home:1,away:1},
  score:{fulltime:{home:1,away:1}}
};

function seededEnv(){
  return {
    LIVE_KV:kv({[CATALOG_KEY]:JSON.stringify({competitions:[{id:200,name:'League',country:'World',seasons:[{year:2026,current:true,coverage:{}}]}]})}),
    BETPRO_API_FOOTBALL_KEY:'secret'
  };
}
function mockRequestRows(calls){
  return async({url})=>{
    calls.push(url);
    const parsed=new URL(url);
    assert.equal(parsed.searchParams.has('ids'),false,`must never call the bulk ids= endpoint: ${url}`);
    if(parsed.pathname==='/fixtures')return[fixtureRow];
    if(parsed.pathname==='/fixtures/statistics')return[{team:{id:1,name:'Alpha'},statistics:[{type:'Total Shots',value:5}]}];
    if(parsed.pathname==='/fixtures/events')return[{type:'Goal'}];
    if(parsed.pathname==='/fixtures/lineups')return[{team:{id:1},formation:'4-4-2'}];
    if(parsed.pathname==='/fixtures/players')return[{team:{id:1},players:[]}];
    if(parsed.pathname==='/injuries')return[];
    return[];
  };
}

test('daily refresh calls real per-fixture detail endpoints (never the fake bulk ids= batch call) and ingests real data',async()=>{
  const env=seededEnv();
  env.BETPRO_PRIVATE_WAREHOUSE_DAILY_REFRESH_MAX_REQUESTS='6';
  const calls=[];
  // Budget 6 = 1 real /fixtures window call + all 5 real per-fixture detail calls for the one
  // completed fixture the window discovers.
  const result=await runPrivateFootballDailyRefresh(env,{nowMs:Date.parse('2026-09-01T00:00:00Z'),requestRows:mockRequestRows(calls)});
  assert.equal(result.ok,true);
  assert.equal(result.requests,6);
  assert.equal(result.pendingDetail,0);
  assert.ok(calls.some(url=>/\/fixtures\/statistics\?fixture=9001/.test(url)));
  assert.ok(calls.some(url=>/\/fixtures\/events\?fixture=9001/.test(url)));
  assert.ok(calls.some(url=>/\/fixtures\/lineups\?fixture=9001/.test(url)));
  assert.ok(calls.some(url=>/\/fixtures\/players\?fixture=9001/.test(url)));
  assert.ok(calls.some(url=>/\/injuries\?fixture=9001/.test(url)));

  const detail=await readInternalMatchContext(env,{fixtureId:9001,homeTeamId:1,awayTeamId:2,season:2026});
  assert.equal(detail.fixture.statistics[0].statistics[0].value,5);
  assert.equal(detail.fixture.events[0].type,'Goal');
  assert.equal(detail.fixture.lineups[0].formation,'4-4-2');
});

test('a bounded budget leaves the remaining real per-fixture detail calls queued for the next cycle',async()=>{
  const env=seededEnv();
  env.BETPRO_PRIVATE_WAREHOUSE_DAILY_REFRESH_MAX_REQUESTS='3';
  const calls=[];
  // Budget 3 = 1 window call + only 2 of the 5 real per-fixture detail calls.
  const result=await runPrivateFootballDailyRefresh(env,{nowMs:Date.parse('2026-09-01T00:00:00Z'),requestRows:mockRequestRows(calls)});
  assert.equal(result.ok,true);
  assert.equal(result.requests,3);
  assert.equal(result.pendingDetail,1);
  assert.equal(calls.filter(url=>new URL(url).pathname.startsWith('/fixtures/')||new URL(url).pathname==='/injuries').length,2);
});
