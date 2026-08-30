import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchTeamHistory, CACHE_PREFIX, ARCHIVE_PREFIX } from '../src/intelligence/targeted-live-history.js';

function kv(){
  const data=new Map();
  return{
    data,
    async get(key){return data.get(key)??null;},
    async put(key,value){data.set(key,value);},
    async delete(key){data.delete(key);}
  };
}

const row=(id,season,date)=>({
  fixture:{id,date,status:{short:'FT'},referee:'Jane Ref',venue:{id:9,name:'Test Stadium',city:'Madrid'}},
  league:{id:140,season,round:'Regular Season - 20'},
  teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},
  goals:{home:2,away:1},score:{halftime:{home:1,away:0},fulltime:{home:2,away:1}}
});

test('targeted history persists rich permanent archive and reuses it without another provider request',async()=>{
  const LIVE_KV=kv(),env={LIVE_KV,BETPRO_API_FOOTBALL_KEY:'secret'};
  let calls=0;
  const requestRows=async()=>{calls+=1;return[row(10,2024,'2025-02-01T20:00:00Z'),row(11,2023,'2024-02-01T20:00:00Z')];};
  const first=await fetchTeamHistory(env,1,{nowMs:Date.parse('2025-02-02T00:00:00Z'),requestRows});
  assert.equal(first.ready,true);
  assert.equal(first.fixtures[0].data.goalsHome,2);
  assert.equal(first.fixtures[0].data.refereeName,'Jane Ref');
  assert.equal(first.fixtures[0].data.venueName,'Test Stadium');
  assert.equal(calls,1);
  assert.ok(LIVE_KV.data.has(`${ARCHIVE_PREFIX}1`));
  LIVE_KV.data.delete(`${CACHE_PREFIX}1`);
  const second=await fetchTeamHistory(env,1,{nowMs:Date.parse('2025-02-10T00:00:00Z'),requestRows});
  assert.equal(second.archiveHit,true);
  assert.equal(second.cacheHit,true);
  assert.equal(calls,1);
});
