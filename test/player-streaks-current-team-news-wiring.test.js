import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichPickWithApiFootballCurrentTeamNews } from '../src/intelligence/api-football-current-team-news.js';
import { ingestSeasonFixtures, ingestRoster, ingestFixturePlayers } from '../src/intelligence/private-football-warehouse.js';

const NOW='2026-07-27T12:00:00.000Z';
const FIXTURE_ID='990001';

function kv(){const data=new Map();return{data,async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);}};}
function lineup(teamId,name,coachName){
  return{
    team:{id:teamId,name},formation:'4-3-3',coach:{id:teamId+100,name:coachName},
    startXI:Array.from({length:11},(_,index)=>({player:{id:teamId*100+index,name:`${name} Starter ${index+1}`,number:index+1,pos:'M'}})),
    substitutes:[]
  };
}
function bestPick(){
  return{
    id:'pick-1',eventId:FIXTURE_ID,generatedAt:NOW,competition:'La Liga',
    fixture:{home:'Real Sociedad',away:'Villarreal',kickoff:'2026-07-27T20:00:00.000Z',status:'PRE_MATCH'},
    market:{name:'match_winner',selection:'home'},
    intelligence:{modelProbability:0.48,edge:0.0718},
    dossier:{eventId:FIXTURE_ID},
    source:{opportunity:{eventId:FIXTURE_ID}}
  };
}
function response(payload){return{ok:true,status:200,json:async()=>payload};}
async function directRequestRows({url,headers,fetchImpl}){
  const providerResponse=await fetchImpl(url,{headers});
  const payload=await providerResponse.json();
  if(!providerResponse.ok||(payload?.errors&&(Array.isArray(payload.errors)?payload.errors.length:Object.keys(payload.errors).length)))throw new Error('api_football_error');
  return Array.isArray(payload?.response)?payload.response:[];
}
async function successfulFetch(url){
  const parsed=new URL(String(url));
  if(parsed.pathname==='/fixtures/lineups')return response({errors:[],response:[lineup(1,'Real Sociedad','Imanol'),lineup(2,'Villarreal','Marcelino')]});
  if(parsed.pathname==='/injuries')return response({errors:[],response:[]});
  throw new Error(`unexpected ${url}`);
}

test('real starter identity from official lineups is used to attach real, zero-extra-API-cost player streak evidence',async()=>{
  const env={BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kv()};
  // Player 100 (Real Sociedad's first starter) has a real ingested recent match; every other
  // starter has none yet -- both outcomes must be reported honestly, never a fabricated average.
  await ingestRoster(env,{teamId:1,season:'current',team:{id:1,name:'Real Sociedad'},players:[{player:{id:100,name:'Real Sociedad Starter 1'}}]});
  await ingestSeasonFixtures(env,[{
    fixture:{id:500,date:'2026-07-20T20:00:00Z',status:{short:'FT'}},
    league:{id:1,name:'La Liga',country:'Spain',season:2026},
    teams:{home:{id:1,name:'Real Sociedad'},away:{id:3,name:'Getafe'}},
    goals:{home:2,away:0},score:{fulltime:{home:2,away:0}}
  }],{leagueId:1,season:2026});
  await ingestFixturePlayers(env,500,[{team:{id:1,name:'Real Sociedad'},players:[{player:{id:100,name:'Real Sociedad Starter 1'},statistics:[{games:{minutes:90,rating:'7.6'},shots:{total:3,on:2},goals:{total:1,assists:0},cards:{yellow:0,red:0}}]}]}],{source:'test'});

  const enriched=await enrichPickWithApiFootballCurrentTeamNews(env,bestPick(),{fetchImpl:successfulFetch,now:NOW,requestRows:directRequestRows});
  assert.equal(enriched.ok,true);
  assert.equal(enriched.evidence.playerStreaks.status,'VERIFIED');
  const teams=enriched.evidence.playerStreaks.teams;
  assert.equal(teams.length,2);
  const realSociedad=teams.find(row=>row.team.name==='Real Sociedad');
  const starter1=realSociedad.starters.find(player=>player.playerId===100);
  assert.equal(starter1.streak.available,true);
  assert.equal(starter1.streak.matchesFound,1);
  assert.equal(starter1.streak.totals.goals,1);
  assert.equal(starter1.streak.source,'real ingested api-football fixture player statistics');
  const starter2=realSociedad.starters.find(player=>player.playerId===101);
  assert.equal(starter2.streak.available,false);
  assert.equal(starter2.streak.reason,'PLAYER_NOT_YET_INDEXED');
});

test('playerStreaks is explicitly NOT_APPLICABLE (never fabricated) when official lineups are not yet published',async()=>{
  const env={BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kv()};
  const fetchImpl=async url=>{
    const parsed=new URL(String(url));
    if(parsed.pathname==='/fixtures/lineups')return response({errors:[],response:[lineup(1,'Real Sociedad','Imanol')]}); // only one team -> incomplete
    if(parsed.pathname==='/injuries')return response({errors:[],response:[]});
    throw new Error(`unexpected ${url}`);
  };
  const enriched=await enrichPickWithApiFootballCurrentTeamNews(env,bestPick(),{fetchImpl,now:NOW,requestRows:directRequestRows});
  assert.equal(enriched.evidence.playerStreaks.status,'NOT_APPLICABLE');
  assert.deepEqual(enriched.evidence.playerStreaks.teams,[]);
});
