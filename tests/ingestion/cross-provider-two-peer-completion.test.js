const assert = require('node:assert/strict');
const test = require('node:test');
const adapter = require('../../src/ingestion/odds-api-io-bet365-adapter');
const { fetchSelectedBookmakerConsensus } = require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function moneyline(updatedAt,home,draw,away){return[{name:'ML',updatedAt,odds:[{home,draw,away}]}];}

test('completes Bet365-only event with two fresh real API-Football bookmakers',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z');
  const fresh='2026-07-20T18:59:00.000Z';
  const kickoff='2026-07-20T20:00:00.000Z';
  const event={id:'event-1',startsAt:kickoff,homeTeam:'Real Betis',awayTeam:'Sevilla FC'};
  const calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url);
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers:parsed.searchParams.get('bookmakers'),method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response({updatedAt:fresh,bookmakers:{Bet365:moneyline(fresh,2.1,3.2,3.4)}});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[{fixture:{id:777,date:kickoff,status:{short:'NS'},referee:'Referee'},league:{id:1,name:'Test League',season:2026},teams:{home:{id:10,name:'Real Betis Balompie'},away:{id:20,name:'Sevilla'}}}]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[{league:{id:1,name:'Test League'},fixture:{id:777},update:fresh,bookmakers:[
      {id:2,name:'Pinnacle',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.12'},{value:'Draw',odd:'3.18'},{value:'Away',odd:'3.45'}]}]},
      {id:3,name:'10Bet',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.08'},{value:'Draw',odd:'3.25'},{value:'Away',odd:'3.50'}]}]}
    ]}]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'key-a',BETPRO_API_FOOTBALL_KEY:'key-b',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'},
    fetchImpl,
    now,
    [event],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.eventsAccepted,1);
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,1);
  assert.equal(result.discovery.apiFootballThirdBookmaker.requiredBookmakers,2);
  assert.equal(result.discovery.apiFootballThirdBookmaker.selectedBookmakers,2);
  assert.deepEqual(result.discovery.apiFootballThirdBookmaker.bookmakers,['10Bet','Pinnacle']);
  assert.equal(result.events[0].apiFootballFixture.fixture.id,777);
  assert.deepEqual([...new Set(result.events[0].odds.map(row=>row.bookmaker))].sort(),['10Bet','Bet365','Pinnacle']);
  const moneylineRows=result.events[0].odds.filter(row=>row.market==='match_winner');
  const uniqueMoneyline=new Set(moneylineRows.map(row=>`${row.bookmaker}|${row.selection}`));
  assert.equal(uniqueMoneyline.size,9);
  for(const bookmaker of ['10Bet','Bet365','Pinnacle']){
    assert.deepEqual(new Set(moneylineRows.filter(row=>row.bookmaker===bookmaker).map(row=>row.selection)),new Set(['home','draw','away']));
  }
  assert.equal(calls.filter(call=>call.host==='v3.football.api-sports.io').length,2);
  assert.equal(calls.some(call=>call.method==='PUT'),false);
});