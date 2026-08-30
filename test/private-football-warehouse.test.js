import test from 'node:test';
import assert from 'node:assert/strict';
import {
  archiveTargetedTeamHistory,
  ingestSeasonFixtures,
  ingestRoster,
  ingestTransfers,
  ingestFixtureStatistics,
  ingestFixtureWeather,
  readInternalMatchContext
} from '../src/intelligence/private-football-warehouse.js';

function kv(){
  const data=new Map();
  return{
    data,
    async get(key){return data.get(key)??null;},
    async put(key,value){data.set(key,value);}
  };
}

test('private warehouse keeps historical match, roster, transfers, stats and weather internally',async()=>{
  const LIVE_KV=kv(),env={LIVE_KV};
  const fixture={
    fixture:{id:100,date:'2025-02-01T20:00:00Z',timestamp:1738440000,timezone:'UTC',referee:'Jane Ref',venue:{id:9,name:'Test Stadium',city:'Madrid'},status:{short:'FT',elapsed:90}},
    league:{id:140,name:'La Liga',country:'Spain',season:2024,round:'Regular Season - 20'},
    teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},
    goals:{home:2,away:1},score:{halftime:{home:1,away:0},fulltime:{home:2,away:1}}
  };
  const season=await ingestSeasonFixtures(env,[fixture],{leagueId:140,season:2024});
  assert.equal(season.count,1);
  await ingestRoster(env,{teamId:1,season:2024,players:[{player:{id:10,name:'Player One',nationality:'Spain'},statistics:[{games:{appearences:20},shots:{total:40,on:22}}]}]});
  await ingestTransfers(env,1,[{player:{id:10,name:'Player One'},transfers:[{date:'2025-01-01',type:'Transfer',teams:{out:{id:3,name:'Old'},in:{id:1,name:'Alpha'}}}]}]);
  await ingestFixtureStatistics(env,100,[{team:{id:1,name:'Alpha'},statistics:[{type:'Total Shots',value:14},{type:'Fouls',value:11}]}]);
  await ingestFixtureWeather(env,100,{temperatureC:9.2,windKph:12,precipitationMm:0});
  const context=await readInternalMatchContext(env,{fixtureId:100,homeTeamId:1,awayTeamId:2,season:2024});
  assert.equal(context.private,true);
  assert.equal(context.home.history.items[0].referee,'Jane Ref');
  assert.equal(context.home.history.items[0].venueName,'Test Stadium');
  assert.equal(context.home.roster.items[0].statistics[0].shots.on,22);
  assert.equal(context.home.transfers.items[0].toTeam,'Alpha');
  assert.equal(context.fixture.statistics[0].statistics[0].value,14);
  assert.equal(context.fixture.weather.temperatureC,9.2);
});

test('targeted compact history can be archived without provider calls',async()=>{
  const LIVE_KV=kv(),env={LIVE_KV};
  const result=await archiveTargetedTeamHistory(env,'1',[{
    canonicalId:'api-football:fixture:500',externalId:'500',observedAt:'2024-03-10T15:00:00Z',season:'2023',competitionId:'api-football:league:140',provider:'api-football',
    data:{status:'FT',round:'Regular Season - 28',homeTeamId:'api-football:team:1',homeTeam:'Alpha',awayTeamId:'api-football:team:2',awayTeam:'Beta',goalsHome:1,goalsAway:0,score:{fulltime:{home:1,away:0}},refereeName:'Jane Ref',venueId:'api-football:venue:9',venueName:'Test Stadium',venueCity:'Madrid'}
  }]);
  assert.equal(result.ok,true);
  const context=await readInternalMatchContext(env,{homeTeamId:'api-football:team:1',awayTeamId:'api-football:team:2'});
  assert.equal(context.home.history.count,1);
  assert.equal(context.home.history.items[0].goals.home,1);
});
