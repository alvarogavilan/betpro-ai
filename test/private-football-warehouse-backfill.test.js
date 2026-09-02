import test from 'node:test';
import assert from 'node:assert/strict';
import { runPrivateWarehouseBackfillStep, getPrivateWarehouseBackfillState, DETAIL_FIELDS } from '../src/intelligence/private-football-warehouse-backfill.js';
import { readInternalMatchContext, readInternalTeamContext } from '../src/intelligence/private-football-warehouse.js';

function kv(){const data=new Map();return{data,async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);}};}
const fixture=(id,season)=>({fixture:{id,date:`${season}-01-01T20:00:00Z`,status:{short:'FT'},venue:{id:9,name:'Stadium',city:'Madrid'},referee:'Ref'},league:{id:140,name:'League',country:'Spain',season,round:'1'},teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},goals:{home:1,away:0},score:{fulltime:{home:1,away:0}}});

// Real API-Football v3 response shapes for the per-fixture detail endpoints (see the DETAIL_FIELDS
// comment in private-football-warehouse-backfill.js for exactly which of these are confirmed
// against this repo's own other correct call sites vs. taken from provider documentation).
const statisticsRows=[{team:{id:1,name:'Alpha'},statistics:[{type:'Total Shots',value:14},{type:'Fouls',value:11},{type:'Corner Kicks',value:7}]}];
const eventsRows=[{time:{elapsed:12,extra:null},team:{id:1,name:'Alpha'},player:{id:10,name:'Player One'},assist:{id:null,name:null},type:'Goal',detail:'Normal Goal',comments:null},{time:{elapsed:70,extra:null},team:{id:2,name:'Beta'},player:{id:20,name:'Player Two'},assist:{id:null,name:null},type:'Card',detail:'Yellow Card',comments:null}];
const lineupsRows=[{team:{id:1,name:'Alpha'},formation:'4-3-3',startXI:[{player:{id:10,name:'Player One'}}],substitutes:[],coach:{id:1,name:'Coach A'}}];
const playersRows=[{team:{id:1,name:'Alpha'},players:[{player:{id:10,name:'Player One'},statistics:[{games:{minutes:90,rating:'7.4'},shots:{total:4,on:3},passes:{total:35,key:2},tackles:{total:2}}]}]}];
const injuriesRows=[{player:{id:30,name:'Player Three',type:'Missing Fixture',reason:'Hamstring Injury'},team:{id:2,name:'Beta'},fixture:{id:2125},league:{id:140,season:2025}}];

test('progressive backfill stores seasons, real per-fixture detail data, players and current squads privately',async()=>{
  const LIVE_KV=kv();
  const env={LIVE_KV,BETPRO_API_FOOTBALL_KEY:'secret',BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED:'true',BETPRO_PRIVATE_WAREHOUSE_BACKFILL_MAX_REQUESTS_PER_CYCLE:'6'};
  const calls=[];
  const requestRows=async({url,returnPayload=false})=>{
    calls.push(url);
    const parsed=new URL(url),path=parsed.pathname;
    if(path.endsWith('/leagues'))return[{league:{id:140,name:'League',type:'League'},country:{name:'Spain',code:'ES'},seasons:[{year:2025,current:true,coverage:{fixtures:{events:true,lineups:true,statistics_fixtures:true,statistics_players:true},players:true,injuries:true,standings:true,odds:true}}]}];
    if(path.endsWith('/players/squads'))return[{team:{id:1,name:'Alpha'},players:[{id:10,name:'Player One',age:24,number:9,position:'Attacker',photo:'https://example.test/p10.png'}]}];
    if(path.endsWith('/transfers'))return[{player:{id:10,name:'Player One'},transfers:[{date:'2025-07-01',type:'Transfer',teams:{out:{id:3,name:'Old Club'},in:{id:1,name:'Alpha'}}}]}];
    // The fixed detail lane must call the FOUR fixture-scoped detail endpoints plus /injuries,
    // each with a singular fixture=<id> param -- never the old bulk /fixtures?ids= batch call.
    // NOTE: these fixture-scoped checks must come BEFORE the bare "/players" league-endpoint
    // check below, since "/fixtures/players".endsWith("/players") is also true.
    assert.equal(parsed.searchParams.has('ids'),false,`must never call the bulk ids= endpoint: ${url}`);
    if(path==='/fixtures/statistics'){assert.equal(parsed.searchParams.get('fixture'),'2125');return statisticsRows;}
    if(path==='/fixtures/events'){assert.equal(parsed.searchParams.get('fixture'),'2125');return eventsRows;}
    if(path==='/fixtures/lineups'){assert.equal(parsed.searchParams.get('fixture'),'2125');return lineupsRows;}
    if(path==='/fixtures/players'){assert.equal(parsed.searchParams.get('fixture'),'2125');return playersRows;}
    if(path==='/injuries'){assert.equal(parsed.searchParams.get('fixture'),'2125');return injuriesRows;}
    if(path.endsWith('/players')){
      const payload={response:[{player:{id:10,name:'Player One',nationality:'Spain',age:24},statistics:[{team:{id:1,name:'Alpha'},league:{id:140,name:'League',season:2025},games:{appearences:30,minutes:2500},shots:{total:70,on:39},goals:{total:18,assists:7},passes:{total:900,key:45},tackles:{total:21}}]}],paging:{current:1,total:1}};
      return returnPayload?payload:payload.response;
    }
    const season=Number(parsed.searchParams.get('season'));
    return[fixture(100+season,season)];
  };

  // Drive the backfill to completion across as many bounded cycles as it actually needs -- the
  // real production cron calls this once a minute with a small budget, never in one shot, so a
  // test that hard-codes exact per-cycle request counts would be testing lane-rotation fairness
  // arithmetic rather than the thing this PR actually fixes (real endpoints, real ingestion).
  let last=null,cycles=0;
  do{
    last=await runPrivateWarehouseBackfillStep(env,{nowMs:Date.parse('2026-08-30T09:00:00Z')+cycles*60000,requestRows});
    assert.equal(last.ok,true);
    cycles+=1;
  }while(!last.progress.complete&&cycles<50);
  assert.ok(last.progress.complete,'backfill did not converge to complete within 50 bounded cycles');

  assert.ok(!calls.some(url=>new URL(url).searchParams.has('ids')),'must never call the bulk /fixtures?ids= endpoint');
  assert.ok(calls.some(url=>/\/fixtures\/statistics\?fixture=2125/.test(url)));
  assert.ok(calls.some(url=>/\/fixtures\/events\?fixture=2125/.test(url)));
  assert.ok(calls.some(url=>/\/fixtures\/lineups\?fixture=2125/.test(url)));
  assert.ok(calls.some(url=>/\/fixtures\/players\?fixture=2125/.test(url)));
  assert.ok(calls.some(url=>/\/injuries\?fixture=2125/.test(url)));
  // Each detail field is fetched exactly once for this fixture -- no redundant re-fetch of a
  // field already successfully ingested.
  for(const field of DETAIL_FIELDS){
    const path=field==='injuries'?'/injuries':`/fixtures/${field}`;
    assert.equal(calls.filter(url=>new URL(url).pathname===path).length,1,`expected exactly one real call to ${path}`);
  }

  const afterAll=await readInternalMatchContext(env,{fixtureId:2125,homeTeamId:1,awayTeamId:2,season:2025});
  assert.equal(afterAll.private,true);
  assert.equal(afterAll.home.history.count,1);
  assert.equal(afterAll.home.roster.items[0].statistics[0].shots.on,39);
  assert.equal(afterAll.fixture.statistics[0].statistics[0].value,14);
  assert.equal(afterAll.fixture.events[0].type,'Goal');
  assert.equal(afterAll.fixture.events[1].detail,'Yellow Card');
  assert.equal(afterAll.fixture.lineups[0].formation,'4-3-3');
  assert.equal(afterAll.fixture.players[0].players[0].statistics[0].shots.on,3);
  assert.equal(afterAll.fixture.injuries[0].player.name,'Player Three');

  const currentTeam=await readInternalTeamContext(env,1,{season:'current'});
  assert.equal(currentTeam.roster.items[0].name,'Player One');
  assert.equal(currentTeam.transfers.items[0].toTeam,'Alpha');
  const state=await getPrivateWarehouseBackfillState(env);
  assert.equal(state.remainingTargets,0);
  assert.equal(state.detailQueue.length,0);
  assert.equal(state.completed.detail,1);
});

test('a bounded per-cycle budget spreads one fixture\'s five real detail calls across multiple cycles',async()=>{
  const LIVE_KV=kv();
  const env={LIVE_KV,BETPRO_API_FOOTBALL_KEY:'secret',BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED:'true',BETPRO_PRIVATE_WAREHOUSE_BACKFILL_MAX_REQUESTS_PER_CYCLE:'3'};
  const detailCalls=[];
  const requestRows=async({url})=>{
    const parsed=new URL(url),path=parsed.pathname;
    if(path.endsWith('/leagues'))return[{league:{id:140,name:'League',type:'League'},country:{name:'Spain'},seasons:[{year:2025,current:true,coverage:{fixtures:{events:true}}}]}];
    if(path.endsWith('/players/squads'))return[{team:{id:1,name:'Alpha'},players:[]}];
    if(path.endsWith('/transfers'))return[];
    if(path.startsWith('/fixtures/')||path==='/injuries'){detailCalls.push(path);return[];}
    return[fixture(2125,2025)];
  };
  // Cycle 1: catalog(1) + season(1) + first detail field(1) = 3 (budget exhausted)
  const first=await runPrivateWarehouseBackfillStep(env,{nowMs:1,requestRows});
  assert.equal(first.requests,3);
  assert.equal(detailCalls.length,1);
  const stateAfterFirst=await getPrivateWarehouseBackfillState(env);
  assert.equal(stateAfterFirst.detailQueue.length,1);
  assert.equal(stateAfterFirst.detailQueue[0].remaining.length,DETAIL_FIELDS.length-1);
  assert.equal(stateAfterFirst.completed.detail,0);

  // The remaining real detail calls trickle out (interleaved with the team lane's own queued
  // work, per the existing round-robin fairness policy) over the next cycles, never re-fetching
  // a field that already succeeded, until the fixture is fully detailed.
  let cycles=0;
  while((await getPrivateWarehouseBackfillState(env)).detailQueue.length>0&&cycles<20){
    await runPrivateWarehouseBackfillStep(env,{nowMs:2+cycles,requestRows,maxRequests:1});
    cycles+=1;
  }
  assert.equal(detailCalls.length,DETAIL_FIELDS.length);
  assert.equal(new Set(detailCalls).size,DETAIL_FIELDS.length); // every field fetched exactly once
  const finalState=await getPrivateWarehouseBackfillState(env);
  assert.equal(finalState.completed.detail,1);
});
