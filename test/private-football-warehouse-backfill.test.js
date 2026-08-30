import test from 'node:test';
import assert from 'node:assert/strict';
import { runPrivateWarehouseBackfillStep, getPrivateWarehouseBackfillState } from '../src/intelligence/private-football-warehouse-backfill.js';
import { readInternalTeamContext } from '../src/intelligence/private-football-warehouse.js';

function kv(){const data=new Map();return{data,async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);}};}
const fixture=(id,season)=>({fixture:{id,date:`${season}-01-01T20:00:00Z`,status:{short:'FT'},venue:{id:9,name:'Stadium',city:'Madrid'},referee:'Ref'},league:{id:140,name:'League',country:'Spain',season,round:'1'},teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},goals:{home:1,away:0},score:{fulltime:{home:1,away:0}}});

test('progressive backfill catalogs provider seasons and persists complete season fixtures privately',async()=>{
  const LIVE_KV=kv();
  const env={LIVE_KV,BETPRO_API_FOOTBALL_KEY:'secret',BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED:'true',BETPRO_PRIVATE_WAREHOUSE_BACKFILL_MAX_REQUESTS_PER_CYCLE:'2'};
  const calls=[];
  const requestRows=async({url})=>{
    calls.push(url);
    const parsed=new URL(url);
    if(parsed.pathname.endsWith('/leagues'))return[{league:{id:140,name:'League',type:'League'},country:{name:'Spain',code:'ES'},seasons:[{year:2025,current:true,coverage:{fixtures:{events:true,lineups:true,statistics_fixtures:true,statistics_players:true},players:true,injuries:true,standings:true,odds:true}},{year:2024,current:false,coverage:{fixtures:{events:true,lineups:true,statistics_fixtures:true}}}]}];
    const season=Number(parsed.searchParams.get('season'));
    return[fixture(100+season,season)];
  };
  const first=await runPrivateWarehouseBackfillStep(env,{nowMs:Date.parse('2026-08-30T09:00:00Z'),requestRows});
  assert.equal(first.ok,true);
  assert.equal(first.requests,2);
  assert.equal(first.progress.completedTargets,1);
  assert.match(calls[0],/\/leagues/);
  assert.match(calls[1],/season=2025/);
  const internal=await readInternalTeamContext(env,1);
  assert.equal(internal.history.count,1);
  const second=await runPrivateWarehouseBackfillStep(env,{nowMs:Date.parse('2026-08-30T09:15:00Z'),requestRows});
  assert.equal(second.requests,1);
  assert.equal(second.progress.completedTargets,2);
  const state=await getPrivateWarehouseBackfillState(env);
  assert.equal(state.remainingTargets,0);
});
