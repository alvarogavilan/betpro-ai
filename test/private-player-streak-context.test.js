import test from 'node:test';
import assert from 'node:assert/strict';
import { getPlayerStreakContext, findPlayerEntryInFixtureDetail, statFromPlayerEntry } from '../src/intelligence/private-player-streak-context.js';
import { ingestSeasonFixtures, ingestRoster, ingestFixturePlayers } from '../src/intelligence/private-football-warehouse.js';

function kv(){const data=new Map();return{data,async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);}};}
const fixtureRow=(id,date)=>({
  fixture:{id,date,status:{short:'FT'}},
  league:{id:1,name:'League',country:'World',season:2026},
  teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},
  goals:{home:1,away:0},score:{fulltime:{home:1,away:0}}
});
const playersRow=(minutes,goals,shotsOn)=>[{team:{id:1,name:'Alpha'},players:[{player:{id:10,name:'Player One'},statistics:[{games:{minutes,rating:'7.1'},shots:{total:shotsOn+2,on:shotsOn},goals:{total:goals,assists:0},cards:{yellow:0,red:0}}]}]}];

test('statFromPlayerEntry / findPlayerEntryInFixtureDetail read the real per-fixture player shape',()=>{
  const detail={players:playersRow(90,2,3)};
  const entry=findPlayerEntryInFixtureDetail(detail,10);
  assert.ok(entry);
  assert.deepEqual(statFromPlayerEntry(entry),{minutes:90,rating:7.1,goals:2,assists:0,shotsTotal:5,shotsOn:3,tacklesTotal:null,tacklesBlocks:null,tacklesInterceptions:null,foulsCommitted:null,foulsDrawn:null,yellowCards:0,redCards:0});
  assert.equal(findPlayerEntryInFixtureDetail(detail,999),null);
});

test('a player never indexed (no roster/statistics ingested yet) is reported not-yet-indexed, never a guessed streak',async()=>{
  const env={LIVE_KV:kv()};
  const result=await getPlayerStreakContext(env,'999999');
  assert.equal(result.available,false);
  assert.equal(result.reason,'PLAYER_NOT_YET_INDEXED');
});

test('a real, multi-match streak is aggregated only from matches with real ingested player data',async()=>{
  const env={LIVE_KV:kv()};
  await ingestRoster(env,{teamId:1,season:'current',team:{id:1,name:'Alpha'},players:[{player:{id:10,name:'Player One'}}]});
  await ingestSeasonFixtures(env,[
    fixtureRow(100,'2026-01-01T00:00:00Z'),
    fixtureRow(101,'2026-01-08T00:00:00Z'),
    fixtureRow(102,'2026-01-15T00:00:00Z')
  ],{leagueId:1,season:2026});
  // Only fixtures 101 and 102 actually have real ingested player data -- 100 never got detailed
  // (e.g. the detail lane hasn't reached it yet), and must be silently skipped, not padded.
  await ingestFixturePlayers(env,101,playersRow(90,1,2),{source:'test'});
  await ingestFixturePlayers(env,102,playersRow(75,0,1),{source:'test'});

  const result=await getPlayerStreakContext(env,10,{matches:5});
  assert.equal(result.available,true);
  assert.equal(result.playerName,'Player One');
  assert.equal(result.matchesFound,2);
  assert.equal(result.fixturesScanned,3);
  assert.match(result.sampleWarning,/Only 2 of the requested 5/);
  assert.equal(result.totals.goals,1);
  assert.equal(result.averages.minutes,round2((90+75)/2));
  // Most-recent-first: fixture 102 (Jan 15) should be listed before 101 (Jan 8).
  assert.equal(result.matches[0].fixtureId,'api-football:fixture:102');
  function round2(v){return Math.round(v*100)/100;}
});

test('a requested window fully satisfied by real data reports no sample warning',async()=>{
  const env={LIVE_KV:kv()};
  await ingestRoster(env,{teamId:1,season:'current',team:{id:1,name:'Alpha'},players:[{player:{id:11,name:'Player Two'}}]});
  await ingestSeasonFixtures(env,[fixtureRow(200,'2026-02-01T00:00:00Z')],{leagueId:1,season:2026});
  await ingestFixturePlayers(env,200,[{team:{id:1,name:'Alpha'},players:[{player:{id:11,name:'Player Two'},statistics:[{games:{minutes:90,rating:'8.0'},shots:{total:3,on:2},goals:{total:1,assists:1},cards:{yellow:1,red:0}}]}]}],{source:'test'});
  const result=await getPlayerStreakContext(env,11,{matches:1});
  assert.equal(result.available,true);
  assert.equal(result.sampleWarning,null);
  assert.equal(result.matchesFound,1);
  assert.equal(result.totals.yellowCards,1);
});
