const assert=require('node:assert/strict');
const test=require('node:test');
const adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');
const {fetchSelectedBookmakerConsensus}=require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}
function moneyline(updatedAt,home,draw,away){return[{name:'ML',updatedAt,odds:[{home,draw,away}]}];}
function apiBook(name,home,draw,away){return{name,bets:[{name:'Match Winner',values:[{value:'Home',odd:String(home)},{value:'Draw',odd:String(draw)},{value:'Away',odd:String(away)}]}]};}

test('completes a Bet365-only Odds-API.io event with two named API-Football bookmakers',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',kickoff='2026-07-20T20:00:00.000Z',calls=[];
  const event={id:'67817752',startsAt:kickoff,homeTeam:'Alpha United',awayTeam:'Beta City'};
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers,fixture:parsed.searchParams.get('fixture'),method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')&&bookmakers==='Bet365,Winamax FR')return response({updatedAt:fresh,bookmakers:{Bet365:moneyline(fresh,2.10,3.20,3.40)}});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[{fixture:{id:901,date:kickoff,status:{short:'NS'}},league:{name:'Test League'},teams:{home:{name:'Alpha United'},away:{name:'Beta City'}}}]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[{fixture:{id:901},league:{name:'Test League'},update:fresh,bookmakers:[apiBook('Pinnacle',2.12,3.18,3.45),apiBook('10Bet',2.08,3.25,3.50)]}]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'test'},
    fetchImpl,
    now,
    [event],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.eventsAccepted,1);
  assert.equal(result.discovery.additionalBookmakersRequired,2);
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,1);
  assert.equal(result.discovery.apiFootballThirdBookmaker.requiredBookmakers,2);
  assert.equal(result.discovery.apiFootballThirdBookmaker.bookmakersReturned,2);
  assert.deepEqual([...new Set(result.events[0].odds.map(row=>row.bookmaker))].sort(),['10Bet','Bet365','Pinnacle']);
  assert.equal(result.events[0].odds.length,9);
  assert.equal(result.events[0].apiFootballFixture.fixture.id,901);
  assert.equal(calls.filter(call=>call.host==='v3.football.api-sports.io').length,2);
  assert.equal(calls.some(call=>call.method==='PUT'),false);
});
