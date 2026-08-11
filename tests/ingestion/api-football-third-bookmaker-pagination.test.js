const assert = require('node:assert/strict');
const test = require('node:test');
const { MAX_TARGETED_ODDS_PAGES, fetchApiFootballThirdBookmaker } = require('../../src/ingestion/api-football-third-bookmaker');

function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}
function fixture(){return{fixture:{id:123,date:'2026-07-20T20:00:00.000Z',status:{short:'NS'}},league:{id:1,name:'Test League',season:2026},teams:{home:{id:10,name:'Real Betis Balompie'},away:{id:20,name:'Sevilla'}}};}
function bookmaker(name,id){return{id,name,bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]};}
function oddsRow(bookmakers){return{league:{id:1,name:'Test League'},fixture:{id:123},update:'2026-07-20T19:58:00.000Z',bookmakers};}

test('targeted third-bookmaker recovery checks later bounded odds pages before declaring insufficient bookmakers',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push({path:parsed.pathname,page:Number(parsed.searchParams.get('page')||0)});
    if(parsed.pathname==='/fixtures')return response({response:[fixture()]});
    if(parsed.pathname==='/odds'&&parsed.searchParams.get('page')==='1')return response({response:[oddsRow([bookmaker('Bet365',1),bookmaker('Winamax FR',2)])]});
    if(parsed.pathname==='/odds'&&parsed.searchParams.get('page')==='2')return response({response:[oddsRow([bookmaker('Pinnacle',3)])]});
    throw new Error(`unexpected_url:${url}`);
  };
  const result=await fetchApiFootballThirdBookmaker(
    {BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'},
    fetchImpl,
    Date.parse('2026-07-20T20:00:00.000Z'),
    {id:'event-1',startsAt:'2026-07-20T20:00:00.000Z',homeTeam:'Real Betis',awayTeam:'Sevilla FC',odds:[]},
    ['Bet365','Winamax FR']
  );
  assert.equal(MAX_TARGETED_ODDS_PAGES,3);
  assert.equal(result.diagnostics.oddsPagesRequested,2);
  assert.equal(result.diagnostics.bookmaker,'Pinnacle');
  assert.equal(result.odds.length,3);
  assert.deepEqual(calls.filter(call=>call.path==='/odds').map(call=>call.page),[1,2]);
});

test('targeted odds pagination remains hard-bounded when no additional bookmaker exists',async()=>{
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures')return response({response:[fixture()]});
    if(parsed.pathname==='/odds')return response({response:[oddsRow([bookmaker('Bet365',1),bookmaker('Winamax FR',2)])]});
    throw new Error(`unexpected_url:${url}`);
  };
  const result=await fetchApiFootballThirdBookmaker(
    {BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'},
    fetchImpl,
    Date.parse('2026-07-20T20:00:00.000Z'),
    {id:'event-2',startsAt:'2026-07-20T20:00:00.000Z',homeTeam:'Real Betis',awayTeam:'Sevilla FC',odds:[]},
    ['Bet365','Winamax FR']
  );
  assert.equal(result.diagnostics.oddsPagesRequested,MAX_TARGETED_ODDS_PAGES);
  assert.equal(result.event,null);
  assert.equal(result.diagnostics.failures.at(-1).reason,'API_FOOTBALL_COMPLETE_BOOKMAKERS_INSUFFICIENT');
});