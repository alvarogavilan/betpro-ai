const test=require('node:test');
const assert=require('node:assert/strict');
const {fetchApiFootballThirdBookmaker}=require('../../src/ingestion/api-football-third-bookmaker');

function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function event(){return{id:'e1',startsAt:'2026-08-09T11:30:00.000Z',homeTeam:'Energie Cottbus',awayTeam:'Hannover 96',odds:[]};}
function fixture(){return{fixture:{id:1576135,date:'2026-08-09T11:30:00.000Z'},league:{id:1,name:'2. Bundesliga'},teams:{home:{name:'Energie Cottbus'},away:{name:'Hannover 96'}}};}
function unrelatedFixture(){return{fixture:{id:1576000,date:'2026-08-09T12:00:00.000Z'},league:{id:2,name:'Other League'},teams:{home:{name:'Other Home'},away:{name:'Other Away'}}};}
function odds(){return{league:{id:1,name:'2. Bundesliga'},fixture:{id:1576135},update:'2026-08-09T10:54:00.000Z',bookmakers:[{name:'Pinnacle',bets:[{name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]}]};}

test('reuses a real multi-fixture API-Football day catalogue inside one governed cycle',async()=>{
  const now=Date.parse('2026-08-09T10:55:00.000Z');
  let fixtureCalls=0,oddsCalls=0;
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures'){fixtureCalls++;return response({response:[fixture(),unrelatedFixture()]});}
    if(parsed.pathname==='/odds'){oddsCalls++;return response({response:[odds()]});}
    throw new Error(`unexpected_url:${url}`);
  };
  const env={BETPRO_API_FOOTBALL_KEY:'key'};
  const first=await fetchApiFootballThirdBookmaker(env,fetchImpl,now,event(),['Bet365','Winamax FR']);
  const second=await fetchApiFootballThirdBookmaker(env,fetchImpl,now,event(),['Bet365','Winamax FR']);
  assert.equal(first.diagnostics.fixturesSource,'remote');
  assert.equal(second.diagnostics.fixturesSource,'cycle_cache');
  assert.equal(first.diagnostics.fixturesReceived,2);
  assert.equal(second.diagnostics.fixturesReceived,2);
  assert.equal(fixtureCalls,1);
  assert.equal(oddsCalls,2);
  assert.equal(first.diagnostics.bookmaker,'Pinnacle');
  assert.equal(second.diagnostics.bookmaker,'Pinnacle');
});
