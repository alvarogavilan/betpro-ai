import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchTeamHistory } from '../../src/intelligence/targeted-live-history.js';

class MemoryKV {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

function providerRow(id,season,homeId,awayId){
  return {
    fixture:{id,date:`${season}-05-01T12:00:00.000Z`,status:{short:'FT'}},
    league:{id:99,season:Number(season)},
    teams:{home:{id:Number(homeId),name:`Team ${homeId}`},away:{id:Number(awayId),name:`Team ${awayId}`}},
    goals:{home:1,away:0},
    score:{halftime:{home:1,away:0},fulltime:{home:1,away:0}}
  };
}

test('targeted LIVE history passes LIVE_KV into API-Football backpressure for cross-isolate coordination',async()=>{
  const kv=new MemoryKV();
  const runtime={LIVE_KV:kv,BETPRO_API_FOOTBALL_KEY:'test-key'};
  let observedStore=null;
  const rows=[providerRow(101,2024,10,30),providerRow(102,2025,10,31)];
  const requestRows=async options=>{
    observedStore=options.store;
    return rows;
  };
  const result=await fetchTeamHistory(runtime,'10',{requestRows,nowMs:Date.parse('2026-08-31T10:10:00.000Z')});
  assert.equal(result.ready,true);
  assert.equal(observedStore,kv,'historical API-Football requests must share the persisted cross-isolate rate state');
});
