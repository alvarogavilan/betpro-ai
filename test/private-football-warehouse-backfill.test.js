import test from 'node:test';
import assert from 'node:assert/strict';
import { runPrivateWarehouseBackfillStep, getPrivateWarehouseBackfillState } from '../src/intelligence/private-football-warehouse-backfill.js';
import { readInternalMatchContext, readInternalTeamContext } from '../src/intelligence/private-football-warehouse.js';

function kv(){const data=new Map();return{data,async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);}};}
const fixture=(id,season)=>({fixture:{id,date:`${season}-01-01T20:00:00Z`,status:{short:'FT'},venue:{id:9,name:'Stadium',city:'Madrid'},referee:'Ref'},league:{id:140,name:'League',country:'Spain',season,round:'1'},teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},goals:{home:1,away:0},score:{fulltime:{home:1,away:0}}});
const richFixture=(id,season)=>({...fixture(id,season),events:[{time:{elapsed:12},team:{id:1},player:{id:10,name:'Player One'},type:'Goal',detail:'Normal Goal'}],lineups:[{team:{id:1,name:'Alpha'},formation:'4-3-3',startXI:[{player:{id:10,name:'Player One'}}]}],statistics:[{team:{id:1,name:'Alpha'},statistics:[{type:'Total Shots',value:14},{type:'Fouls',value:11},{type:'Corner Kicks',value:7}]}],players:[{team:{id:1,name:'Alpha'},players:[{player:{id:10,name:'Player One'},statistics:[{games:{minutes:90,rating:'7.4'},shots:{total:4,on:3},passes:{total:35,key:2},tackles:{total:2}}]}]}]});

test('progressive backfill stores seasons, rich match data, players and current squads privately',async()=>{
  const LIVE_KV=kv();
  const env={LIVE_KV,BETPRO_API_FOOTBALL_KEY:'secret',BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED:'true',BETPRO_PRIVATE_WAREHOUSE_BACKFILL_MAX_REQUESTS_PER_CYCLE:'4'};
  const calls=[];
  const requestRows=async({url,returnPayload=false})=>{
    calls.push(url);
    const parsed=new URL(url),path=parsed.pathname;
    if(path.endsWith('/leagues'))return[{league:{id:140,name:'League',type:'League'},country:{name:'Spain',code:'ES'},seasons:[{year:2025,current:true,coverage:{fixtures:{events:true,lineups:true,statistics_fixtures:true,statistics_players:true},players:true,injuries:true,standings:true,odds:true}},{year:2024,current:false,coverage:{fixtures:{events:true,lineups:true,statistics_fixtures:true}}}]}];
    if(path.endsWith('/players/squads'))return[{team:{id:1,name:'Alpha'},players:[{id:10,name:'Player One',age:24,number:9,position:'Attacker',photo:'https://example.test/p10.png'}]}];
    if(path.endsWith('/transfers'))return[{player:{id:10,name:'Player One'},transfers:[{date:'2025-07-01',type:'Transfer',teams:{out:{id:3,name:'Old Club'},in:{id:1,name:'Alpha'}}}]}];
    if(path.endsWith('/players')){
      const payload={response:[{player:{id:10,name:'Player One',nationality:'Spain',age:24},statistics:[{team:{id:1,name:'Alpha'},league:{id:140,name:'League',season:2025},games:{appearences:30,minutes:2500},shots:{total:70,on:39},goals:{total:18,assists:7},passes:{total:900,key:45},tackles:{total:21}}]}],paging:{current:1,total:1}};
      return returnPayload?payload:payload.response;
    }
    if(path.endsWith('/fixtures')&&parsed.searchParams.has('ids')){
      const season=parsed.searchParams.get('ids')?.includes('2125')?2025:2024;
      return[richFixture(100+season,season)];
    }
    const season=Number(parsed.searchParams.get('season'));
    return[fixture(100+season,season)];
  };

  const first=await runPrivateWarehouseBackfillStep(env,{nowMs:Date.parse('2026-08-30T09:00:00Z'),requestRows});
  assert.equal(first.ok,true);
  assert.equal(first.requests,4);
  assert.equal(first.progress.completedTargets,1);
  assert.deepEqual(first.progress.completed,{season:1,detail:1,player:1,team:0});
  assert.match(calls[0],/\/leagues/);
  assert.match(calls[1],/season=2025/);
  assert.match(calls[2],/ids=/);
  assert.match(calls[3],/\/players\?/);

  const afterFirst=await readInternalMatchContext(env,{fixtureId:2125,homeTeamId:1,awayTeamId:2,season:2025});
  assert.equal(afterFirst.private,true);
  assert.equal(afterFirst.home.history.count,1);
  assert.equal(afterFirst.home.roster.items[0].statistics[0].shots.on,39);
  assert.equal(afterFirst.fixture.statistics[0].statistics[0].value,14);
  assert.equal(afterFirst.fixture.events[0].type,'Goal');
  assert.equal(afterFirst.fixture.players[0].players[0].statistics[0].shots.on,3);

  const second=await runPrivateWarehouseBackfillStep(env,{nowMs:Date.parse('2026-08-30T09:15:00Z'),requestRows});
  assert.equal(second.ok,true);
  assert.equal(second.requests,4);
  assert.equal(second.progress.completedTargets,2);
  assert.equal(second.progress.remainingTargets,0);
  assert.equal(second.progress.completed.team,2);

  const currentTeam=await readInternalTeamContext(env,1,{season:'current'});
  assert.equal(currentTeam.roster.items[0].name,'Player One');
  assert.equal(currentTeam.transfers.items[0].toTeam,'Alpha');
  const state=await getPrivateWarehouseBackfillState(env);
  assert.equal(state.remainingTargets,0);
  assert.ok(state.pending.team>=2);
});
